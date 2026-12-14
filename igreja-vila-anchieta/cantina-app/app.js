/* Cantina Vila Anchieta — sistema de vendas, balcão e administração.
   Dados no Supabase; funciona sem internet no caixa (fila local enviada quando a conexão volta). */
'use strict';

const SUPA_URL = 'https://mbkkycdixynxzedwvdgc.supabase.co';
const SUPA_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1ia2t5Y2RpeHlueHplZHd2ZGdjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcxMDU3NDksImV4cCI6MjExMjY4MTc0OX0.SLsP2tQL9Z49M-gFbFOUkDUvn6wmRURc_GeJg3LEnWw';
const DOMINIO = 'cantina-vila-anchieta.app';
const CULTOS = ['Quarta · 20h', 'Domingo · manhã', 'Domingo · noite', 'Evento'];
const MESAS = 15;

const sb = supabase.createClient(SUPA_URL, SUPA_KEY, { auth: { persistSession: true, storageKey: 'cv-auth', autoRefreshToken: true } });

/* ---------- utilidades ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = c => ((c || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const parseMoney = s => { s = String(s ?? '').trim().replace(/\s|R\$/g, ''); if (!s) return 0; if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); const v = parseFloat(s); return isFinite(v) ? Math.round(v * 100) : NaN; };
const money = c => ((c || 0) / 100).toFixed(2).replace('.', ',');
const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const fdata = d => { const [y, m, dd] = d.split('-'); return `${dd}/${m}`; };
const fdataLonga = d => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
const fhora = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
const ago = t => { const m = Math.max(0, Math.round((Date.now() - new Date(t)) / 60000)); return m < 1 ? 'agora' : m + ' min'; };
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const store = {
  get(k, d) { try { const v = localStorage.getItem('cv.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('cv.' + k, JSON.stringify(v)); } catch { } },
  del(k) { try { localStorage.removeItem('cv.' + k); } catch { } },
};
function cultoAgora() {
  const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  if (d.getDay() === 3) return CULTOS[0];
  if (d.getDay() === 0) return d.getHours() < 15 ? CULTOS[1] : CULTOS[2];
  return CULTOS[3];
}
const waLink = (num, txt) => { let n = String(num || '').replace(/\D/g, ''); if (!n) return ''; if (n.length <= 11) n = '55' + n; return `https://wa.me/${n}?text=${encodeURIComponent(txt)}`; };
const csv = (rows) => rows.map(r => r.map(v => { const s = String(v ?? ''); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(';')).join('\n');
function baixar(nome, conteudo) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + conteudo], { type: 'text/csv;charset=utf-8' })); a.download = nome; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

function toast(msg, ms = 3200) { const t = $('toast'); t.innerHTML = msg; t.classList.add('show'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), ms); }
function openModal(html, opts = {}) { $('modal').innerHTML = (opts.noClose ? '' : '<button class="x" data-act="closeModal" aria-label="Fechar">×</button>') + html; $('ov').classList.add('show'); const f = $('modal').querySelector('[autofocus]'); if (f) setTimeout(() => f.focus(), 50); }
function closeModal() { $('ov').classList.remove('show'); $('modal').innerHTML = ''; }
const modalOpen = () => $('ov').classList.contains('show');

const ERROS = {
  sem_permissao: 'Este acesso não pode fazer isso.', nome_obrigatorio: 'Escreva o nome da pessoa.', caixa_fechado: 'Este caixa já foi fechado.',
  caixa_inexistente: 'Caixa não encontrado. Abra o caixa de novo.', pedido_vazio: 'O pedido está vazio.', caixa_ja_fechado: 'Este caixa já foi fechado.',
  'Invalid login credentials': 'Senha incorreta.',
};
function msgErro(e) { const m = (e && (e.message || e.erro || e.error_description)) || String(e); if (m.startsWith('sem_estoque:')) return 'Acabou: ' + m.slice(12) + '. Tire do pedido.'; return ERROS[m] || m; }
const ehErroDeRede = e => { const m = String(e && (e.message || e)); return !navigator.onLine || /fetch|network|Failed|Load failed|timeout/i.test(m); };

async function chamarAdmin(acao, dados = {}) {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(`${SUPA_URL}/functions/v1/admin`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPA_KEY, Authorization: 'Bearer ' + (session ? session.access_token : SUPA_KEY) }, body: JSON.stringify({ acao, ...dados }) });
  const j = await r.json().catch(() => ({ erro: 'resposta inválida' }));
  if (!r.ok || j.erro) throw new Error(j.erro || 'erro ' + r.status);
  return j;
}

/* ---------- Pix (QR Code estático com valor) ---------- */
function crc16(s) { let c = 0xFFFF; for (let i = 0; i < s.length; i++) { c ^= s.charCodeAt(i) << 8; for (let j = 0; j < 8; j++) { c = (c & 0x8000) ? ((c << 1) ^ 0x1021) : (c << 1); c &= 0xFFFF; } } return c.toString(16).toUpperCase().padStart(4, '0'); }
const tlv = (id, v) => id + String(v.length).padStart(2, '0') + v;
const semAcento = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
function chavePix(k) { k = String(k || '').trim(); const dig = k.replace(/\D/g, ''); if (/^[\d.\-\/\s]+$/.test(k) && (dig.length === 11 || dig.length === 14)) return dig; return k.replace(/\s/g, ''); }
function pixPayload(chave, nome, cidade, valorCent) {
  const mai = tlv('00', 'br.gov.bcb.pix') + tlv('01', chavePix(chave));
  let p = tlv('00', '01') + tlv('26', mai) + tlv('52', '0000') + tlv('53', '986');
  if (valorCent > 0) p += tlv('54', (valorCent / 100).toFixed(2));
  p += tlv('58', 'BR') + tlv('59', semAcento(nome).slice(0, 25) || 'IGREJA') + tlv('60', semAcento(cidade).slice(0, 15) || 'SAO PAULO') + tlv('62', tlv('05', '***')) + '6304';
  return p + crc16(p);
}
function qrSvg(texto) { const q = qrcode(0, 'M'); q.addData(texto); q.make(); return q.createSvgTag({ cellSize: 5, margin: 2, scalable: true }); }

const IC = {
  caixa: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 4h2l2 11h11l2-8H6"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/></svg>',
  balcao: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 17h16M6 17v-5a6 6 0 0 1 12 0v5M12 4v2M10 20h4"/></svg>',
  adm: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/></svg>',
  cash: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/></svg>',
  pix: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="4" y="4" width="6" height="6"/><rect x="14" y="4" width="6" height="6"/><rect x="4" y="14" width="6" height="6"/><path d="M14 14h2v2h-2zM18 18h2v2h-2zM18 14h2"/></svg>',
  card: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/></svg>',
  gift: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="9" width="18" height="12" rx="1.5"/><path d="M12 9v12M3 13h18M12 9c-2-4-6-4-6-1.5S10 9 12 9zm0 0c2-4 6-4 6-1.5S14 9 12 9z"/></svg>',
};

/* ---------- estado ---------- */
const S = {
  view: 'loading', role: null, perfil: null,
  settings: store.get('settings', { pix_chave: '', pix_nome: 'IGREJA DO NAZARENO', pix_cidade: 'SAO PAULO', troco_padrao: 5000 }),
  products: store.get('products', []), doDia: store.get('doDia', { dia: null, ids: [] }),
  caixa: store.get('caixa', null), balcao: store.get('balcao', null),
  fila: store.get('fila', []), // pedidos feitos sem internet
  cart: {}, cat: 'Todos', venda: null, pinBuf: '', pinFor: null,
  orders: [], seen: new Set(), admTab: 'relatorio', adm: {}, chans: [],
};
const prod = id => S.products.find(p => p.id === id);
const saveCaixa = () => S.caixa ? store.set('caixa', S.caixa) : store.del('caixa');

/* ---------- rede e sincronização ---------- */
function setNet() { const on = navigator.onLine; const n = $('net'); const pend = S.fila.length; n.className = 'net ' + (on ? 'on' : 'off'); n.textContent = on ? (pend ? `Enviando ${pend}…` : 'Online') : (pend ? `Sem internet · ${pend} a enviar` : 'Sem internet'); }
addEventListener('online', () => { setNet(); sincronizar(); });
addEventListener('offline', setNet);
let sincronizando = false;
async function sincronizar() {
  if (sincronizando || !S.fila.length || !navigator.onLine) { setNet(); return; }
  sincronizando = true;
  try {
    while (S.fila.length) {
      const p = S.fila[0];
      const { data, error } = await sb.rpc('registrar_pedido', { p: { ...p, offline: true } });
      if (error) { if (ehErroDeRede(error)) break; console.error(error); toast('Um pedido feito sem internet não pôde ser enviado: ' + esc(msgErro(error)), 6000); S.fila.shift(); store.set('fila', S.fila); continue; }
      S.fila.shift(); store.set('fila', S.fila);
      if (S.caixa) { S.caixa.vendas = S.caixa.vendas || []; const v = S.caixa.vendas.find(x => x.id === p.id); if (v) { v.numero = data.numero; v.pendente = false; saveCaixa(); } }
    }
    if (!S.fila.length) await carregarProdutos();
  } finally { sincronizando = false; setNet(); if (S.view === 'venda' && !modalOpen()) render(); }
}
setInterval(sincronizar, 15000);

/* ---------- dados ---------- */
async function carregarSettings() { const { data } = await sb.from('settings').select('*').eq('id', 1).maybeSingle(); if (data) { S.settings = data; store.set('settings', data); } }
async function carregarProdutos() {
  const { data, error } = await sb.from('products').select('*').order('categoria').order('nome');
  if (!error && data) {
    // com pedidos ainda não enviados, desconta do estoque mostrado
    const pend = {}; S.fila.forEach(p => p.itens.forEach(i => pend[i.produto_id] = (pend[i.produto_id] || 0) + i.qtd));
    S.products = data.map(p => ({ ...p, estoque: p.estoque - (pend[p.id] || 0) })); store.set('products', S.products);
  }
}
async function carregarDoDia() {
  const dia = hoje(); const { data, error } = await sb.from('produtos_do_dia').select('produto_id').eq('dia', dia);
  if (!error) { S.doDia = { dia, ids: (data || []).map(r => r.produto_id) }; store.set('doDia', S.doDia); }
}
function limparCanais() { S.chans.forEach(c => sb.removeChannel(c)); S.chans = []; }
function ouvir(nome, tabelas, fn) {
  let ch = sb.channel(nome);
  tabelas.forEach(t => { ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, fn); });
  ch.subscribe(); S.chans.push(ch);
}

/* ---------- sessão ---------- */
async function iniciar() {
  setNet();
  const { data: { session } } = await sb.auth.getSession();
  if (session) {
    let perfil = store.get('perfil', null);
    if (navigator.onLine) { const { data } = await sb.from('profiles').select('role, nome, usuario').eq('id', session.user.id).maybeSingle(); if (data) { perfil = data; store.set('perfil', data); } }
    if (perfil) { S.perfil = perfil; S.role = perfil.role; return entrarComo(perfil.role); }
  }
  S.view = 'home'; render();
}
async function entrarComo(role) {
  limparCanais();
  if (navigator.onLine) { await Promise.all([carregarSettings(), carregarProdutos(), carregarDoDia()]); }
  if (role === 'caixa') {
    if (S.caixa && navigator.onLine) { const { data } = await sb.from('caixas').select('status').eq('id', S.caixa.id).maybeSingle(); if (!data || data.status !== 'aberto') { S.caixa = null; saveCaixa(); } }
    S.view = S.caixa ? (S.doDia.dia === hoje() && S.doDia.ids.length ? 'venda' : 'doDia') : 'caixaNome';
    ouvir('estoque', ['products', 'produtos_do_dia'], debounce(async () => { await carregarProdutos(); await carregarDoDia(); if (!modalOpen() && (S.view === 'venda')) render(); }, 400));
    sincronizar();
  } else if (role === 'balcao') {
    S.view = S.balcao && S.balcao.dia === hoje() ? 'balcao' : 'balcaoNomes';
    if (S.view === 'balcao') iniciarBalcao();
  } else if (role === 'admin') {
    S.view = 'adm'; S.admTab = S.admTab || 'relatorio';
  }
  render();
}
async function sair() {
  if (S.role === 'caixa' && S.caixa) { if (!confirmarSaida()) return; }
  limparCanais(); await sb.auth.signOut().catch(() => { }); store.del('perfil'); S.role = null; S.perfil = null; S.view = 'home'; closeModal(); render();
}
function confirmarSaida() { openModal(`<h3>Seu caixa ainda está aberto</h3><p class="lead">Feche o caixa antes de sair, para a tesouraria receber o fechamento.</p><div class="row"><button class="btn pri" data-act="fechar">Fechar caixa</button><button class="btn" data-act="closeModal">Voltar</button></div>`); return false; }
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

/* ---------- render ---------- */
function render() {
  const who = $('who'), tabs = $('tabs');
  const nomeRole = { caixa: 'Caixa', balcao: 'Balcão', admin: 'Adm' }[S.role];
  $('sub').textContent = S.role === 'caixa' && S.caixa ? S.caixa.operador + ' · ' + S.caixa.culto : S.role === 'admin' && S.perfil ? 'Adm · ' + S.perfil.nome : nomeRole ? nomeRole : 'Vila Anchieta';
  who.innerHTML = S.role ? `<button class="btn sm" data-act="sair">Sair</button>` : '';
  if (S.view === 'adm') {
    tabs.innerHTML = [['relatorio', 'Vendas'], ['caixas', 'Caixas'], ['produtos', 'Produtos'], ['compras', 'Compras'], ['escala', 'Escala'], ['aniversarios', 'Aniversários'], ['config', 'Configurações']]
      .map(([k, l]) => `<button data-act="admTab" data-v="${k}" class="${S.admTab === k ? 'on' : ''}">${l}</button>`).join('');
    tabs.style.display = '';
  } else tabs.style.display = 'none';
  const V = { home: vHome, pin: vPin, admLogin: vAdmLogin, setup: vSetup, caixaNome: vCaixaNome, doDia: vDoDia, venda: vVenda, balcaoNomes: vBalcaoNomes, balcao: vBalcao, adm: vAdm, loading: () => '<div class="loading">Carregando…</div>' };
  const out = V[S.view]();
  if (out !== null) $('main').innerHTML = out;
  renderCart(); setNet();
}

function vHome() {
  return `<div class="home"><img src="icone.png" alt=""><h1>Cantina da igreja</h1><p class="muted">Toque onde você vai trabalhar hoje</p>
    <button class="tile" data-act="goPin" data-v="caixa"><span class="ic">${IC.caixa}</span><span><b>Caixa</b><small>Vender e receber</small></span></button>
    <button class="tile" data-act="goPin" data-v="balcao"><span class="ic">${IC.balcao}</span><span><b>Balcão</b><small>Preparar e entregar os pedidos</small></span></button>
    <button class="tile" data-act="goAdm"><span class="ic">${IC.adm}</span><span><b>Adm</b><small>Produtos, escala, relatórios e senhas</small></span></button>
    <button class="link" data-act="goSetup">Primeira instalação</button></div>`;
}
function vPin() {
  const n = S.pinBuf.length;
  return `<div class="pin"><div class="eyebrow">${S.pinFor === 'caixa' ? 'Caixa' : 'Balcão'}</div><h1>Digite a senha ${S.pinFor === 'caixa' ? 'do caixa' : 'do balcão'}</h1>
    <p class="muted">São 6 números. Peça para uma Adm se não souber.</p>
    <div class="dots">${[0, 1, 2, 3, 4, 5].map(i => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div>
    <div id="pinErr"></div>
    <div class="keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<button data-act="pinKey" data-v="${d}">${d}</button>`).join('')}<button class="ghost" data-act="home">Voltar</button><button data-act="pinKey" data-v="0">0</button><button class="ghost" data-act="pinDel" aria-label="Apagar">⌫</button></div></div>`;
}
function vAdmLogin() {
  return `<div class="home" style="text-align:left"><div class="eyebrow">Adm</div><h1 style="margin-bottom:14px">Entrar como Adm</h1>
    <form class="f card" data-form="admLogin"><label>Usuário<input type="text" name="usuario" autocomplete="username" autocapitalize="none" required autofocus></label>
    <label>Senha<input type="password" name="senha" autocomplete="current-password" required></label><div id="loginErr"></div>
    <button class="btn pri big">Entrar</button></form><button class="link" data-act="home">‹ Voltar</button></div>`;
}
function vSetup() {
  return `<div class="home" style="text-align:left"><div class="eyebrow">Primeira instalação</div><h1 style="margin-bottom:6px">Configurar a cantina</h1>
    <p class="muted" style="margin-bottom:14px">Feito uma única vez. Você cria a sua conta de Adm e as senhas do caixa e do balcão.</p>
    <form class="f card" data-form="setup">
      <label>Código de instalação<input type="text" name="codigo" required autocapitalize="characters" autofocus></label>
      <label>Seu nome<input type="text" name="nome" required></label>
      <label>Usuário para entrar (sem espaço)<input type="text" name="usuario" required autocapitalize="none" placeholder="ex.: bruna"></label>
      <label>Sua senha (mínimo 6 caracteres)<input type="password" name="senha" required minlength="6" autocomplete="new-password"></label>
      <div class="two"><label>Senha do caixa (6 números)<input type="tel" name="pin_caixa" required pattern="\\d{6}" maxlength="6" inputmode="numeric"></label>
      <label>Senha do balcão (6 números)<input type="tel" name="pin_balcao" required pattern="\\d{6}" maxlength="6" inputmode="numeric"></label></div>
      <div id="setupErr"></div><button class="btn pri big">Configurar</button></form><button class="link" data-act="home">‹ Voltar</button></div>`;
}

/* ----- caixa: escolher nome e abrir ----- */
function escalaHoje(funcao, view) {
  S.esc = S.esc || {};
  if (S.esc[funcao] === undefined) { S.esc[funcao] = null; carregarEscala(funcao).then(n => { S.esc[funcao] = n; if (S.view === view) render(); }).catch(() => { S.esc[funcao] = []; }); }
  return S.esc[funcao] || [];
}
function vCaixaNome() {
  const nomes = escalaHoje('caixa', 'caixaNome');
  const sel = S._nomeSel || '';
  return `<div class="home" style="text-align:left"><div class="eyebrow">Abrir caixa</div><h1>Quem está no caixa?</h1>
    <p class="muted">Toque no seu nome. Se não estiver na lista, escreva abaixo.</p>
    <div class="names">${nomes.map(n => `<button class="namebtn ${sel === n ? 'on' : ''}" data-act="pickNome" data-v="${esc(n)}"><span class="av">${esc(n[0] || '?')}</span>${esc(n)}</button>`).join('') || `<p class="info">Ninguém na escala do caixa hoje. Escreva seu nome abaixo.</p>`}</div>
    <form class="f card" data-form="abrirCaixa">
      <label>${nomes.length ? 'Mudou a escala? Escreva seu nome' : 'Seu nome'}<input type="text" name="nome" value="${nomes.includes(sel) ? '' : esc(sel)}" placeholder="Nome de quem está no caixa"></label>
      <div class="two"><label>Culto<select name="culto">${CULTOS.map(c => `<option ${c === cultoAgora() ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <label>Troco inicial (R$)<input type="text" name="troco" inputmode="decimal" value="${money(S.settings.troco_padrao)}"></label></div>
      <div id="abrirErr"></div><button class="btn pri big">Abrir caixa</button></form></div>`;
}
async function carregarEscala(funcao) {
  const { data } = await sb.from('escala').select('nome, culto').eq('dia', hoje()).eq('funcao', funcao).order('nome');
  return [...new Set((data || []).map(r => r.nome))];
}
function vDoDia() {
  const marcados = new Set(S._doDiaSel || (S.doDia.dia === hoje() && S.doDia.ids.length ? S.doDia.ids : S.products.filter(p => p.ativo).map(p => p.id)));
  S._doDiaSel = [...marcados];
  const ativos = S.products.filter(p => p.ativo);
  return `<div class="home" style="text-align:left;max-width:600px"><div class="eyebrow">Produtos do dia</div><h1>O que tem na cantina hoje?</h1>
    <p class="muted">Desmarque o que não vai ser vendido neste culto. Os outros caixas recebem a mesma lista.</p>
    <div class="card" style="margin-top:14px">${ativos.length ? ativos.map(p => `<label class="check" style="padding:9px 0;border-bottom:1px solid var(--line)"><input type="checkbox" data-dodia="${p.id}" ${marcados.has(p.id) ? 'checked' : ''}> <span style="flex:1">${esc(p.nome)}</span><span class="muted num">${p.estoque} em estoque</span></label>`).join('')
      : '<p class="warnbox">Nenhum produto cadastrado ainda. Uma Adm precisa cadastrar os produtos primeiro.</p>'}</div>
    <div style="margin-top:14px"><button class="btn pri big" data-act="salvarDoDia" ${ativos.length ? '' : 'disabled'}>Começar a vender</button></div></div>`;
}

/* ----- caixa: venda ----- */
const produtosDoDia = () => { const ids = new Set(S.doDia.dia === hoje() ? S.doDia.ids : []); return S.products.filter(p => p.ativo && ids.has(p.id)); };
const cartLines = () => Object.entries(S.cart).filter(([, q]) => q > 0).map(([id, q]) => ({ p: prod(id), q })).filter(l => l.p);
const cartSub = () => cartLines().reduce((a, l) => a + l.q * l.p.preco, 0);
const cartCount = () => cartLines().reduce((a, l) => a + l.q, 0);
function vVenda() {
  const lista = produtosDoDia(); const cats = ['Todos', ...new Set(lista.map(p => p.categoria))];
  if (!cats.includes(S.cat)) S.cat = 'Todos';
  const vis = lista.filter(p => S.cat === 'Todos' || p.categoria === S.cat);
  const vendas = (S.caixa.vendas || []);
  const tot = vendas.reduce((a, v) => a + v.total, 0);
  return `<div class="shift"><div><b>${esc(S.caixa.operador)}</b><small>${vendas.length} pedido${vendas.length === 1 ? '' : 's'} · ${brl(tot)}</small></div>
    <div class="row"><button class="btn sm" data-act="editDoDia">Produtos do dia</button><button class="btn sm" data-act="ultimos">Pedidos</button><button class="btn sm" data-act="fechar">Fechar caixa</button></div></div>
    ${cats.length > 2 ? `<div class="cats">${cats.map(c => `<button data-act="cat" data-v="${esc(c)}" class="${S.cat === c ? 'on' : ''}">${esc(c)}</button>`).join('')}</div>` : ''}
    <div class="prods">${vis.map(p => { const q = S.cart[p.id] || 0, left = p.estoque - q; return `<button class="pbtn ${p.estoque <= p.minimo ? 'low' : ''}" data-act="add" data-v="${p.id}" ${left <= 0 ? 'disabled' : ''}>
      ${q ? `<span class="q num">${q}</span>` : ''}<span class="nm">${esc(p.nome)}</span><span><span class="pr num">${brl(p.preco)}</span><span class="st">${p.estoque <= 0 ? 'Acabou' : left + ' disponíve' + (left === 1 ? 'l' : 'is')}</span></span></button>`; }).join('') || '<p class="empty" style="grid-column:1/-1">Nenhum produto marcado para hoje. Toque em "Produtos do dia".</p>'}</div>`;
}
function renderCart() {
  const c = $('cart');
  if (S.view !== 'venda') { c.innerHTML = ''; return; }
  const n = cartCount();
  c.innerHTML = `<div class="cartbar"><div class="in"><button class="btn" data-act="cobrar" ${n ? '' : 'disabled'} aria-label="Ver pedido">🧾 <span class="num">${n}</span></button>
    <div class="tot"><b class="num">${brl(cartSub())}</b><small>${n ? n + (n > 1 ? ' itens' : ' item') : 'Toque nos produtos'}</small></div>
    <button class="btn pri" style="padding:12px 24px;font-size:17px" data-act="cobrar" ${n ? '' : 'disabled'}>Cobrar</button></div></div>`;
}
function vendaAtual() { if (!S.venda) S.venda = { tipo: 'aqui', mesa: null, cliente: '', desconto: 0, comDesconto: false }; return S.venda; }
function modalCobrar() {
  const v = vendaAtual(), L = cartLines(), sub = cartSub(), total = Math.max(0, sub - (v.comDesconto ? v.desconto : 0));
  openModal(`<h3>Pedido</h3>
    <div class="lines" style="margin:12px 0">${L.map(l => `<div class="line"><div class="n">${esc(l.p.nome)}<small class="num">${brl(l.p.preco)} cada</small></div>
      <div class="stp"><button data-act="dec" data-v="${l.p.id}" aria-label="Menos">−</button><span class="num">${l.q}</span><button data-act="inc" data-v="${l.p.id}" aria-label="Mais">+</button></div><b class="num" style="font-weight:500;min-width:76px;text-align:right">${brl(l.q * l.p.preco)}</b></div>`).join('')}</div>
    <div class="seg" style="margin-bottom:12px"><button data-act="tipo" data-v="aqui" class="${v.tipo === 'aqui' ? 'on' : ''}">Comer aqui</button><button data-act="tipo" data-v="viagem" class="${v.tipo === 'viagem' ? 'on' : ''}">Para viagem</button></div>
    ${v.tipo === 'aqui' ? `<p class="muted" style="font-size:13.5px;margin-bottom:6px">Mesa (opcional)</p><div class="mesas" style="margin-bottom:12px">${Array.from({ length: MESAS }, (_, i) => i + 1).map(m => `<button class="num ${v.mesa === m ? 'on' : ''}" data-act="mesa" data-v="${m}">${m}</button>`).join('')}</div>` : ''}
    <div class="f"><label>Nome da pessoa (obrigatório)<input type="text" id="cliente" value="${esc(v.cliente)}" placeholder="Ex.: Pedro" autocomplete="off"></label>
    ${v.comDesconto ? `<label>Desconto (R$)<input type="text" id="desconto" inputmode="decimal" value="${v.desconto ? money(v.desconto) : ''}" placeholder="0,00"></label>` : `<button class="btn sm" style="justify-self:start" data-act="comDesconto">+ Dar desconto</button>`}</div>
    <div class="totrow" style="margin:10px 0"><span class="muted">Total${v.comDesconto && v.desconto ? ` <s class="num">${brl(sub)}</s>` : ''}</span><b class="num" id="totalCobrar">${brl(total)}</b></div>
    <div id="cobrarErr"></div>
    <div class="pays"><button class="pay" data-act="pagar" data-v="dinheiro">${IC.cash}Dinheiro</button><button class="pay" data-act="pagar" data-v="pix">${IC.pix}Pix</button><button class="pay" data-act="pagar" data-v="cartao">${IC.card}Cartão</button><button class="pay vis" data-act="pagar" data-v="visitante">${IC.gift}Visitante</button></div>`);
}
function lerCobrar() { const v = vendaAtual(); const c = $('cliente'); if (c) v.cliente = c.value; const d = $('desconto'); if (d) { const m = parseMoney(d.value); v.desconto = isNaN(m) ? 0 : Math.max(0, m); } }
function totalVenda() { const v = vendaAtual(); return v.pagamento === 'visitante' ? 0 : Math.max(0, cartSub() - (v.comDesconto ? Math.min(v.desconto, cartSub()) : 0)); }
function modalPagamento() {
  const v = vendaAtual(), t = totalVenda();
  if (v.pagamento === 'dinheiro') {
    const r = v.recebido, ch = r == null ? null : r - t;
    const opts = ['exato', ...[500, 1000, 2000, 5000, 10000].filter(x => x > t)].slice(0, 4);
    openModal(`<h3>Dinheiro · ${brl(t)}</h3><p class="lead">Quanto a pessoa entregou?</p>
      <div class="quick">${opts.map(o => `<button data-act="recebido" data-v="${o}" class="num">${o === 'exato' ? 'Exato' : brl(o).replace(',00', '')}</button>`).join('')}</div>
      <div class="f" style="margin:12px 0"><label>Outro valor (R$)<input type="text" id="recebidoOutro" inputmode="decimal" placeholder="Ex.: 30" value="${r != null ? money(r) : ''}"></label></div>
      ${ch == null ? '' : ch < 0 ? `<div class="change neg"><span>Falta</span><b class="num">${brl(-ch)}</b></div>` : `<div class="change"><span>Troco</span><b class="num">${brl(ch)}</b></div>`}
      <div class="row" style="margin-top:14px"><button class="btn" data-act="cobrar">‹ Voltar</button><button class="btn ok" style="flex:1" data-act="finalizar" ${ch == null || ch < 0 ? 'disabled' : ''}>Confirmar venda</button></div>`);
  } else if (v.pagamento === 'pix') {
    const s = S.settings;
    if (!s.pix_chave) { openModal(`<h3>Pix</h3><p class="warnbox" style="margin:12px 0">A chave Pix da igreja ainda não foi cadastrada. Uma Adm cadastra em Configurações.</p><button class="btn" data-act="cobrar">‹ Voltar</button>`); return; }
    const payload = pixPayload(s.pix_chave, s.pix_nome, s.pix_cidade, t);
    openModal(`<h3>Pix · ${brl(t)}</h3><p class="lead">Mostre a tela para a pessoa escanear com o app do banco.</p>
      <div class="qr">${qrSvg(payload)}<span class="muted" style="font-size:13px;text-align:center">${esc(s.pix_nome)}<br>Chave: ${esc(s.pix_chave)}</span></div>
      <p class="info" style="margin:12px 0">Confira no celular da pessoa o comprovante com o valor de <b style="font-weight:500">${brl(t)}</b> antes de confirmar.</p>
      <div class="row"><button class="btn" data-act="cobrar">‹ Voltar</button><button class="btn ok" style="flex:1" data-act="finalizar">Pix recebido</button></div>`);
  } else if (v.pagamento === 'cartao') {
    openModal(`<h3>Cartão · ${brl(t)}</h3><p class="lead">Passe na maquininha PagBank</p>
      <p class="info" style="margin-bottom:14px">Digite <b style="font-weight:500">${brl(t)}</b> na maquininha. Quando aparecer "aprovado", confirme aqui.</p>
      <div class="row"><button class="btn" data-act="cobrar">‹ Voltar</button><button class="btn ok" style="flex:1" data-act="finalizar">Pagamento aprovado</button></div>`);
  } else {
    openModal(`<h3>Visitante</h3><p class="lead">Este pedido sai de graça. O estoque baixa normalmente e o relatório mostra o valor dado aos visitantes.</p>
      <div class="totrow"><span class="muted">Valor dos produtos</span><b class="num">${brl(cartSub())}</b></div>
      <div class="row" style="margin-top:14px"><button class="btn" data-act="cobrar">‹ Voltar</button><button class="btn ok" style="flex:1" data-act="finalizar">Confirmar pedido de visitante</button></div>`);
  }
}
let finalizando = false;
async function finalizar() {
  if (finalizando) return; finalizando = true;
  const v = vendaAtual(), itens = cartLines().map(l => ({ produto_id: l.p.id, qtd: l.q }));
  const p = { id: uuid(), caixa_id: S.caixa.id, criado_em: new Date().toISOString(), cliente: v.cliente.trim(), tipo: v.tipo, mesa: v.tipo === 'aqui' && v.mesa ? v.mesa : '',
    desconto: v.pagamento === 'visitante' ? 0 : (v.comDesconto ? Math.min(v.desconto, cartSub()) : 0), pagamento: v.pagamento, itens };
  const total = totalVenda(); let numero = null, pendente = false;
  try {
    if (!navigator.onLine) throw new Error('offline');
    const { data, error } = await sb.rpc('registrar_pedido', { p });
    if (error) throw error;
    numero = data.numero;
  } catch (e) {
    if (!ehErroDeRede(e) && e.message !== 'offline') { finalizando = false; closeModal(); toast(esc(msgErro(e)), 5000); await carregarProdutos(); render(); return; }
    pendente = true; S.fila.push(p); store.set('fila', S.fila);
    itens.forEach(i => { const pr = prod(i.produto_id); if (pr) pr.estoque -= i.qtd; }); store.set('products', S.products);
  }
  S.caixa.vendas = S.caixa.vendas || []; S.caixa.vendas.unshift({ id: p.id, numero, cliente: p.cliente, tipo: p.tipo, mesa: p.mesa, total, pagamento: p.pagamento, hora: p.criado_em, pendente }); saveCaixa();
  S.cart = {}; S.venda = null; finalizando = false; render();
  openModal(`<div class="done"><p class="muted">${{ dinheiro: 'Dinheiro', pix: 'Pix', cartao: 'Cartão', visitante: 'Visitante' }[p.pagamento]} · ${brl(total)}</p>
    ${numero ? `<p style="margin-top:10px">Pedido</p><div class="big-num num">${numero}</div>` : `<p class="warnbox" style="margin:12px 0">Sem internet: o pedido foi guardado e vai para o balcão assim que a conexão voltar. Avise o balcão pelo nome.</p>`}
    <p style="font-size:20px;font-weight:500">${esc(p.cliente)}</p><p class="lead">${p.tipo === 'aqui' ? (p.mesa ? 'Comer aqui · Mesa ' + p.mesa + '. O balcão leva até a mesa.' : 'Comer aqui. O balcão chama pelo nome.') : 'Para viagem. O balcão chama pelo nome' + (numero ? ' e número' : '') + '.'}</p>
    <button class="btn pri big" data-act="closeModal">Próxima venda</button></div>`, { noClose: true });
  if (!pendente) carregarProdutos();
}

/* ----- caixa: fechamento ----- */
async function modalFechar() {
  if (S.fila.length) { await sincronizar(); if (S.fila.length) { openModal(`<h3>Fechar caixa</h3><p class="warnbox" style="margin:12px 0">Ainda há ${S.fila.length} pedido(s) feito(s) sem internet esperando para ser enviado(s). Conecte o celular à internet para fechar o caixa.</p><button class="btn" data-act="closeModal">Ok</button>`); return; } }
  openModal('<div class="loading">Calculando…</div>');
  const { data, error } = await sb.from('pedidos').select('total, subtotal, desconto, pagamento, status').eq('caixa_id', S.caixa.id);
  if (error) { openModal(`<h3>Fechar caixa</h3><p class="err" style="margin:12px 0">Não foi possível buscar as vendas: ${esc(msgErro(error))}</p>`); return; }
  const soma = m => data.filter(p => p.pagamento === m).reduce((a, p) => a + p.total, 0);
  const t = { dinheiro: soma('dinheiro'), pix: soma('pix'), cartao: soma('cartao'), visitante: data.filter(p => p.pagamento === 'visitante').reduce((a, p) => a + p.subtotal, 0), desconto: data.filter(p => p.pagamento !== 'visitante').reduce((a, p) => a + p.desconto, 0) };
  const abertos = data.filter(p => p.status !== 'entregue').length;
  S._fech = t;
  openModal(`<h3>Fechar caixa</h3><p class="lead">${esc(S.caixa.operador)} · ${esc(S.caixa.culto)} · ${data.length} pedidos</p>
    ${abertos ? `<p class="warnbox" style="margin-bottom:10px">${abertos} pedido(s) ainda não foram entregues pelo balcão.</p>` : ''}
    <table class="num" style="margin-bottom:10px"><tbody>
      <tr><td>Pix</td><td class="r">${brl(t.pix)}</td></tr><tr><td>Cartão (maquininha)</td><td class="r">${brl(t.cartao)}</td></tr>
      <tr><td>Dinheiro das vendas</td><td class="r">${brl(t.dinheiro)}</td></tr><tr><td>Troco inicial</td><td class="r">${brl(S.caixa.troco)}</td></tr>
      <tr><td class="muted">Visitantes (de graça)</td><td class="r muted">${brl(t.visitante)}</td></tr><tr><td class="muted">Descontos dados</td><td class="r muted">${brl(t.desconto)}</td></tr></tbody></table>
    <form class="f" data-form="fechar">
      <div class="two"><label>Dinheiro retirado do caixa (R$)<input type="text" name="retiradas" inputmode="decimal" placeholder="0,00"></label><label>Para quê?<input type="text" name="retiradas_obs" placeholder="Ex.: comprei gelo"></label></div>
      <div class="totrow"><span>Deve ter na gaveta</span><b class="num" id="esperado">${brl(S.caixa.troco + t.dinheiro)}</b></div>
      <label>Quanto dinheiro você contou? (R$)<input type="text" name="contado" inputmode="decimal" required placeholder="0,00"></label>
      <div id="dif"></div><label>Observação (opcional)<input type="text" name="obs"></label>
      <button class="btn pri big">Fechar e enviar para a tesouraria</button></form>`);
}
function atualizarFechamento() {
  const f = $('modal').querySelector('[data-form=fechar]'); if (!f) return;
  const ret = Math.max(0, parseMoney(f.retiradas.value) || 0), esp = S.caixa.troco + S._fech.dinheiro - ret;
  $('esperado').textContent = brl(esp);
  const cont = parseMoney(f.contado.value); const box = $('dif');
  if (f.contado.value.trim() === '' || isNaN(cont)) { box.innerHTML = ''; return; }
  const d = cont - esp; box.innerHTML = d === 0 ? '<p class="info" style="background:var(--ok-soft);color:var(--ok)">O dinheiro bateu.</p>' : d < 0 ? `<p class="err">Faltam ${brl(-d)}. Fica registrado no fechamento.</p>` : `<p class="warnbox">Sobram ${brl(d)}. Fica registrado no fechamento.</p>`;
}

/* ----- balcão ----- */
function vBalcaoNomes() {
  const nomes = escalaHoje('balcao', 'balcaoNomes'), sel = new Set(S._balcSel || []);
  return `<div class="home" style="text-align:left"><div class="eyebrow">Balcão</div><h1>Quem está no balcão hoje?</h1>
    <p class="muted">Toque em todos os nomes de quem está no balcão.</p>
    <div class="names">${nomes.map(n => `<button class="namebtn ${sel.has(n) ? 'on' : ''}" data-act="pickBalc" data-v="${esc(n)}"><span class="av">${esc(n[0] || '?')}</span>${esc(n)}</button>`).join('') || '<p class="info">Ninguém na escala do balcão hoje. Escreva os nomes abaixo.</p>'}
    ${[...sel].filter(n => !nomes.includes(n)).map(n => `<button class="namebtn on" data-act="pickBalc" data-v="${esc(n)}"><span class="av">${esc(n[0])}</span>${esc(n)}</button>`).join('')}</div>
    <form class="f card" data-form="addBalc"><label>Mudou a escala? Escreva o nome<div class="row" style="flex-wrap:nowrap"><input type="text" name="nome" placeholder="Nome"><button class="btn">Adicionar</button></div></label></form>
    <div style="margin-top:14px"><button class="btn pri big" data-act="comecarBalcao" ${sel.size ? '' : 'disabled'}>Ver os pedidos</button></div></div>`;
}
let somCtx = null;
function bip() { try { somCtx = somCtx || new (window.AudioContext || window.webkitAudioContext)(); const o = somCtx.createOscillator(), g = somCtx.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(.15, somCtx.currentTime); g.gain.exponentialRampToValueAtTime(.001, somCtx.currentTime + .5); o.connect(g); g.connect(somCtx.destination); o.start(); o.stop(somCtx.currentTime + .5); } catch { } }
async function carregarPedidosBalcao() {
  const { data, error } = await sb.from('pedidos').select('id, numero, cliente, tipo, mesa, status, criado_em, pagamento, pedido_itens(nome, qtd, prepara)').eq('dia', hoje()).neq('status', 'entregue').order('numero');
  if (error) return;
  const primeira = !S._jaCarregou; S._jaCarregou = true;
  const novos = data.filter(o => !S.seen.has(o.id));
  data.forEach(o => S.seen.add(o.id));
  S._novos = new Set(primeira ? [] : novos.map(o => o.id));
  if (!primeira && novos.length) bip();
  S.orders = data; if (S.view === 'balcao' && !modalOpen()) render();
}
function iniciarBalcao() {
  carregarPedidosBalcao();
  ouvir('balcao', ['pedidos'], debounce(carregarPedidosBalcao, 300));
  clearInterval(S._poll); S._poll = setInterval(() => { if (S.view === 'balcao') { carregarPedidosBalcao(); if (!modalOpen()) render(); } }, 20000);
}
function vBalcao() {
  const col = (st, titulo) => { const l = S.orders.filter(o => o.status === st);
    return `<div class="col"><h2>${titulo}<span class="c num">${l.length}</span></h2>${l.map(ordCard).join('') || '<div class="empty">Nenhum pedido</div>'}</div>`; };
  return `<div class="head"><div><div class="eyebrow">Balcão · ${esc((S.balcao.nomes || []).join(', '))}</div><h1>Pedidos de hoje</h1></div><button class="btn sm" data-act="trocarBalc">Trocar nomes</button></div>
    ${navigator.onLine ? '' : '<p class="warnbox" style="margin-bottom:12px">Sem internet: pedidos novos aparecem quando a conexão voltar.</p>'}
    <div class="board">${col('fila', 'Na fila')}${col('preparando', 'Preparando')}${col('pronto', 'Pronto para entregar')}</div>`;
}
function ordCard(o) {
  const onde = o.tipo === 'aqui' ? (o.mesa ? 'Mesa ' + o.mesa : 'Comer aqui') : 'Para viagem';
  const next = { fila: ['preparando', 'Começar preparo', 'btn pri'], preparando: ['pronto', o.tipo === 'aqui' && o.mesa ? 'Pronto · levar à mesa ' + o.mesa : 'Pronto · chamar ' + o.cliente, 'btn ok'], pronto: ['entregue', 'Entregue', 'btn'] }[o.status];
  return `<div class="ord ${o.status} ${S._novos && S._novos.has(o.id) ? 'new' : ''}"><div class="top"><span class="n num">${o.numero ?? '—'}</span><span class="tm">${ago(o.criado_em)}</span></div>
    <div class="cli">${esc(o.cliente)}</div><div style="margin-top:4px"><span class="badge ${o.tipo === 'aqui' ? 'b-ok' : 'b-muted'}">${onde}</span>${o.pagamento === 'visitante' ? ' <span class="badge b-brand">Visitante</span>' : ''}</div>
    <ul>${(o.pedido_itens || []).map(i => `<li><b class="num">${i.qtd}×</b>${esc(i.nome)}${i.prepara ? '<span class="pp">preparar</span>' : ''}</li>`).join('')}</ul>
    <button class="${next[2]}" style="width:100%" data-act="statusPedido" data-v="${o.id}" data-s="${next[0]}">${esc(next[1])}</button>${o.status !== 'fila' ? `<button class="btn sm" style="width:100%;margin-top:6px;border:0;color:var(--muted)" data-act="statusPedido" data-v="${o.id}" data-s="${o.status === 'pronto' ? 'preparando' : 'fila'}">Voltar etapa</button>` : ''}</div>`;
}

/* ----- Adm ----- */
function vAdm() {
  const f = { relatorio: admRelatorio, caixas: admCaixas, produtos: admProdutos, compras: admCompras, escala: admEscala, aniversarios: admAniversarios, config: admConfig }[S.admTab];
  return f();
}
const A_ = S.adm;
function carregar(chave, fn) { if (A_[chave] === undefined) { A_[chave] = null; fn().then(v => { A_[chave] = v; if (S.view === 'adm') render(); }).catch(e => { A_[chave] = { erro: msgErro(e) }; if (S.view === 'adm') render(); }); } return A_[chave]; }
const recarregar = (...ks) => { ks.forEach(k => delete A_[k]); render(); };
// dados da Adm são buscados de novo a cada troca de aba, para não mostrar números antigos
function limparCacheAdm() { Object.keys(A_).forEach(k => { if (/^(rel:|cx:|esc:|compras$|produtos$|aniv$|adms$)/.test(k)) delete A_[k]; }); }
const loading = '<div class="loading">Carregando…</div>';

function periodo() { const p = A_.per || { de: hoje(), ate: hoje(), tipo: 'hoje' }; A_.per = p; return p; }
function admRelatorio() {
  const p = periodo(); const key = 'rel:' + p.de + ':' + p.ate;
  const d = carregar(key, async () => {
    const [{ data: ped, error }, { data: comp }] = await Promise.all([
      sb.from('pedidos').select('dia, total, subtotal, desconto, pagamento, pedido_itens(nome, qtd, preco, custo)').gte('dia', p.de).lte('dia', p.ate).limit(10000),
      sb.from('compras').select('dia, total').gte('dia', p.de).lte('dia', p.ate)]);
    if (error) throw error; return { ped, comp: comp || [] };
  });
  const sel = `<div class="row" style="margin-bottom:12px">${[['hoje', 'Hoje'], ['7', 'Últimos 7 dias'], ['mes', 'Este mês']].map(([k, l]) => `<button class="btn sm ${p.tipo === k ? 'pri' : ''}" data-act="per" data-v="${k}">${l}</button>`).join('')}
    <label class="row" style="gap:6px;font-size:14px">De <input type="date" id="perDe" value="${p.de}" style="width:auto;padding:6px 8px"></label><label class="row" style="gap:6px;font-size:14px">até <input type="date" id="perAte" value="${p.ate}" style="width:auto;padding:6px 8px"></label></div>`;
  const head = `<div class="head"><div><div class="eyebrow">Relatório de vendas</div><h1>${p.de === p.ate ? fdataLonga(p.de) : fdata(p.de) + ' a ' + fdata(p.ate)}</h1></div><div class="row"><button class="btn sm" data-act="atualizar">Atualizar</button>${d && !d.erro ? '<button class="btn sm" data-act="csvRel">Baixar planilha</button>' : ''}</div></div>${sel}`;
  if (!d) return head + loading; if (d.erro) return head + `<p class="err">${esc(d.erro)}</p>`;
  const vendas = d.ped.filter(o => o.pagamento !== 'visitante');
  const soma = (arr, f) => arr.reduce((a, x) => a + f(x), 0);
  const total = soma(d.ped, o => o.total), custo = soma(d.ped, o => soma(o.pedido_itens, i => i.qtd * i.custo));
  const vis = d.ped.filter(o => o.pagamento === 'visitante');
  const porDia = {}; d.ped.forEach(o => { const x = porDia[o.dia] = porDia[o.dia] || { n: 0, dinheiro: 0, pix: 0, cartao: 0, total: 0, vis: 0, desc: 0, custo: 0 }; x.n++; if (o.pagamento !== 'visitante') x[o.pagamento] += o.total; x.total += o.total; if (o.pagamento === 'visitante') x.vis += o.subtotal; else x.desc += o.desconto; x.custo += soma(o.pedido_itens, i => i.qtd * i.custo); });
  const porProd = {}; d.ped.forEach(o => o.pedido_itens.forEach(i => { const x = porProd[i.nome] = porProd[i.nome] || { q: 0, v: 0 }; x.q += i.qtd; x.v += i.qtd * i.preco; }));
  A_._csv = { porDia, porProd };
  const compras = soma(d.comp, c => c.total);
  return head + `<div class="kpis">
      <div class="kpi"><div class="l">Vendido</div><div class="v num">${brl(total)}</div><div class="s">${vendas.length} pedidos pagos</div></div>
      <div class="kpi"><div class="l">Lucro dos produtos</div><div class="v num" style="color:var(--ok)">${brl(total - custo)}</div><div class="s">venda menos custo</div></div>
      <div class="kpi"><div class="l">Dinheiro · Pix · Cartão</div><div class="v num" style="font-size:16px;line-height:1.5">${brl(soma(vendas.filter(o => o.pagamento === 'dinheiro'), o => o.total))}<br>${brl(soma(vendas.filter(o => o.pagamento === 'pix'), o => o.total))}<br>${brl(soma(vendas.filter(o => o.pagamento === 'cartao'), o => o.total))}</div></div>
      <div class="kpi"><div class="l">Visitantes e descontos</div><div class="v num" style="font-size:16px;line-height:1.5">${vis.length} visitante(s) · ${brl(soma(vis, o => o.subtotal))}<br>Descontos ${brl(soma(vendas, o => o.desconto))}</div></div>
      <div class="kpi"><div class="l">Compras no período</div><div class="v num">${brl(compras)}</div><div class="s">${d.comp.length} compra(s)</div></div></div>
    <div class="grid2"><div class="card"><h2>Dia a dia</h2><div class="tscroll"><table class="num"><thead><tr><th>Dia</th><th class="r">Pedidos</th><th class="r">Dinheiro</th><th class="r">Pix</th><th class="r">Cartão</th><th class="r">Total</th><th class="r">Lucro</th></tr></thead><tbody>
      ${Object.keys(porDia).sort().reverse().map(k => { const x = porDia[k]; return `<tr><td>${fdataLonga(k)}</td><td class="r">${x.n}</td><td class="r">${brl(x.dinheiro)}</td><td class="r">${brl(x.pix)}</td><td class="r">${brl(x.cartao)}</td><td class="r"><b style="font-weight:500">${brl(x.total)}</b></td><td class="r">${brl(x.total - x.custo)}</td></tr>`; }).join('') || '<tr><td colspan="7" class="muted">Nenhuma venda no período.</td></tr>'}</tbody></table></div></div>
    <div class="card"><h2>Produtos vendidos</h2><div class="tscroll"><table class="num"><thead><tr><th>Produto</th><th class="r">Qtd.</th><th class="r">Valor</th></tr></thead><tbody>
      ${Object.entries(porProd).sort((a, b) => b[1].q - a[1].q).map(([n, x]) => `<tr><td>${esc(n)}</td><td class="r">${x.q}</td><td class="r">${brl(x.v)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Nada vendido.</td></tr>'}</tbody></table></div></div></div>`;
}
function admCaixas() {
  const dia = A_.diaCx || hoje(); const key = 'cx:' + dia;
  const d = carregar(key, async () => { const { data, error } = await sb.from('caixas').select('*').eq('dia', dia).order('aberto_em'); if (error) throw error; return data; });
  const head = `<div class="head"><div><div class="eyebrow">Fechamentos</div><h1>Caixas de ${fdataLonga(dia)}</h1></div><div class="row"><input type="date" id="diaCx" value="${dia}" style="width:auto"><button class="btn sm" data-act="recarregarCx">Atualizar</button></div></div>`;
  if (!d) return head + loading; if (d.erro) return head + `<p class="err">${esc(d.erro)}</p>`;
  if (!d.length) return head + '<p class="empty">Nenhum caixa aberto neste dia.</p>';
  return head + `<div class="stack">${d.map(c => `<div class="card"><div class="head" style="margin-bottom:8px"><div><b style="font-weight:500;font-size:17px">${esc(c.operador)}</b><div class="muted" style="font-size:14px">${esc(c.culto)} · aberto ${fhora(c.aberto_em)}${c.fechado_em ? ' · fechado ' + fhora(c.fechado_em) : ''}</div></div>
      ${c.status === 'aberto' ? '<span class="badge b-warn">Aberto</span>' : c.status === 'fechado' ? `<button class="btn sm ok" data-act="conferir" data-v="${c.id}">Confirmar recebimento</button>` : `<span class="badge b-ok">Conferido${c.conferido_por ? ' por ' + esc(c.conferido_por) : ''}</span>`}</div>
      ${c.status === 'aberto' ? '<p class="muted">Ainda vendendo.</p>' : `<div class="tscroll"><table class="num"><tbody>
        <tr><td>Pix</td><td class="r">${brl(c.total_pix)}</td><td>Cartão</td><td class="r">${brl(c.total_cartao)}</td></tr>
        <tr><td>Dinheiro das vendas</td><td class="r">${brl(c.total_dinheiro)}</td><td>Troco inicial</td><td class="r">${brl(c.troco_inicial)}</td></tr>
        <tr><td>Retirado do caixa</td><td class="r">${brl(c.retiradas)}</td><td colspan="2" class="muted">${esc(c.retiradas_obs)}</td></tr>
        <tr><td>Esperado na gaveta</td><td class="r">${brl(c.dinheiro_esperado)}</td><td>Contado</td><td class="r">${brl(c.dinheiro_contado)}</td></tr>
        <tr><td>Visitantes</td><td class="r">${brl(c.total_visitante)}</td><td>Descontos</td><td class="r">${brl(c.total_desconto)}</td></tr></tbody></table></div>
        <p style="margin-top:8px">${c.diferenca === 0 ? '<span class="badge b-ok">Dinheiro bateu</span>' : c.diferenca < 0 ? `<span class="badge b-danger">Faltou ${brl(-c.diferenca)}</span>` : `<span class="badge b-warn">Sobrou ${brl(c.diferenca)}</span>`} ${c.obs ? '<span class="muted">· ' + esc(c.obs) + '</span>' : ''}</p>`}</div>`).join('')}</div>`;
}
function admProdutos() {
  const d = carregar('produtos', async () => { await carregarProdutos(); return true; });
  const head = `<div class="head"><div><div class="eyebrow">Cadastro</div><h1>Produtos e estoque</h1></div><button class="btn pri" data-act="novoProd">+ Produto</button></div>`;
  if (!d) return head + loading;
  const ps = S.products;
  if (!ps.length) return head + '<p class="empty">Nenhum produto ainda. Toque em "+ Produto".</p>';
  return head + `<div class="card"><div class="tscroll"><table class="num"><thead><tr><th>Produto</th><th>Categoria</th><th class="r">Preço</th><th class="r">Custo</th><th class="r">Estoque</th><th>Balcão</th><th></th></tr></thead><tbody>
    ${ps.map(p => `<tr style="${p.ativo ? '' : 'opacity:.5'}"><td>${esc(p.nome)}${p.ativo ? '' : ' <span class="badge b-muted">inativo</span>'}</td><td>${esc(p.categoria)}</td><td class="r">${brl(p.preco)}</td><td class="r">${brl(p.custo)}</td>
      <td class="r">${p.estoque <= 0 ? `<span class="badge b-danger">${p.estoque}</span>` : p.estoque <= p.minimo ? `<span class="badge b-warn">${p.estoque}</span>` : p.estoque}</td><td>${p.prepara ? '<span class="pp" style="margin:0">prepara</span>' : ''}</td>
      <td class="r" style="white-space:nowrap"><button class="btn sm" data-act="ajuste" data-v="${p.id}">Estoque</button> <button class="btn sm" data-act="editProd" data-v="${p.id}">Editar</button></td></tr>`).join('')}</tbody></table></div></div>`;
}
function formProd(p) {
  const cats = [...new Set(S.products.map(x => x.categoria))];
  openModal(`<h3>${p ? 'Editar produto' : 'Novo produto'}</h3><form class="f" data-form="prod" data-v="${p ? p.id : ''}" style="margin-top:12px">
    <label>Nome<input type="text" name="nome" required value="${esc(p?.nome || '')}" autofocus></label>
    <label>Categoria<input type="text" name="categoria" list="cats" value="${esc(p?.categoria || '')}" placeholder="Ex.: Salgados, Doces, Bebidas"><datalist id="cats">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist></label>
    <div class="two"><label>Preço de venda (R$)<input type="text" name="preco" inputmode="decimal" required value="${p ? money(p.preco) : ''}"></label><label>Preço de custo (R$)<input type="text" name="custo" inputmode="decimal" value="${p ? money(p.custo) : ''}"></label></div>
    <div class="two">${p ? '' : '<label>Estoque inicial<input type="number" name="estoque" min="0" value="0"></label>'}<label>Avisar quando tiver menos de<input type="number" name="minimo" min="0" value="${p?.minimo ?? 5}"></label></div>
    <label class="check"><input type="checkbox" name="prepara" ${p?.prepara ? 'checked' : ''}> O balcão prepara ou esquenta este produto</label>
    <label class="check"><input type="checkbox" name="ativo" ${!p || p.ativo ? 'checked' : ''}> Produto à venda</label>
    <div id="prodErr"></div><button class="btn pri big">Salvar</button></form>`);
}
function admCompras() {
  const d = carregar('compras', async () => { const { data, error } = await sb.from('compras').select('*, compra_itens(nome, qtd)').order('criado_em', { ascending: false }).limit(50); if (error) throw error; return data; });
  const head = `<div class="head"><div><div class="eyebrow">Estoque</div><h1>Compras</h1><p class="muted" style="font-size:14px">Cada compra soma no estoque e entra no relatório.</p></div><button class="btn pri" data-act="novaCompra">+ Registrar compra</button></div>`;
  if (!d) return head + loading; if (d.erro) return head + `<p class="err">${esc(d.erro)}</p>`;
  return head + (d.length ? `<div class="card"><div class="tscroll"><table class="num"><thead><tr><th>Data</th><th>Onde</th><th>Itens</th><th class="r">Total</th><th>Por</th></tr></thead><tbody>
    ${d.map(c => `<tr><td>${fdata(c.dia)}</td><td>${esc(c.fornecedor)}${c.descricao ? `<div class="muted" style="font-size:13px">${esc(c.descricao)}</div>` : ''}</td><td style="font-size:14px">${c.compra_itens.map(i => i.qtd + '× ' + esc(i.nome)).join(', ')}</td><td class="r">${brl(c.total)}</td><td class="muted">${esc(c.registrado_por)}</td></tr>`).join('')}</tbody></table></div></div>` : '<p class="empty">Nenhuma compra registrada.</p>');
}
function formCompra() {
  const linhas = A_.compraLinhas || [{}]; A_.compraLinhas = linhas; const t = A_._compraTopo || {};
  openModal(`<h3>Registrar compra</h3><form class="f" data-form="compra" style="margin-top:12px">
    <div class="two"><label>Onde comprou<input type="text" name="fornecedor" required value="${esc(t.fornecedor || '')}"></label><label>Valor total pago (R$)<input type="text" name="total" inputmode="decimal" value="${esc(t.total || '')}"></label></div>
    <label>Observação<input type="text" name="descricao" placeholder="Opcional" value="${esc(t.descricao || '')}"></label>
    <p class="muted" style="font-size:13.5px">Produtos que entram no estoque</p>
    ${linhas.map((l, i) => `<div class="two" style="grid-template-columns:2fr 1fr"><select name="p${i}"><option value="">Produto…</option>${S.products.map(p => `<option value="${p.id}" ${l.p === p.id ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select><input type="number" name="q${i}" min="0" placeholder="Qtd." value="${l.q || ''}"></div>`).join('')}
    <button type="button" class="btn sm" style="justify-self:start" data-act="maisLinha">+ Outro produto</button>
    <div id="compraErr"></div><button class="btn pri big">Salvar compra</button></form>`);
}
function admEscala() {
  const mes = A_.mesEsc || hoje().slice(0, 7); const key = 'esc:' + mes;
  const d = carregar(key, async () => {
    const ini = mes + '-01', fim = new Date(+mes.slice(0, 4), +mes.slice(5, 7), 0).toISOString().slice(0, 10);
    const [{ data: e, error }, { data: v }] = await Promise.all([sb.from('escala').select('*').gte('dia', ini).lte('dia', fim).order('dia'), sb.from('voluntarios').select('*').order('nome')]);
    if (error) throw error; return { e, v: v || [] };
  });
  const head = `<div class="head"><div><div class="eyebrow">Escala da cantina</div><h1>Escala do mês</h1></div><div class="row"><input type="month" id="mesEsc" value="${mes}" style="width:auto;padding:8px"><button class="btn pri" data-act="novaEscala">+ Escalar</button></div></div>`;
  if (!d) return head + loading; if (d.erro) return head + `<p class="err">${esc(d.erro)}</p>`;
  const porDia = {}; d.e.forEach(x => (porDia[x.dia + '|' + x.culto] = porDia[x.dia + '|' + x.culto] || []).push(x));
  const tel = nome => (d.v.find(v => v.nome === nome) || {}).whatsapp;
  return head + `<div class="grid2"><div class="stack">${Object.keys(porDia).sort().map(k => { const [dia, culto] = k.split('|'); return `<div class="card"><h2>${fdataLonga(dia)} · ${esc(culto)}</h2>
      ${['caixa', 'balcao'].map(f => { const l = porDia[k].filter(x => x.funcao === f); return l.length ? `<p class="muted" style="font-size:13px;margin-top:6px">${f === 'caixa' ? 'Caixa' : 'Balcão'}</p>${l.map(x => `<div class="row" style="justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--line)"><span>${esc(x.nome)}</span><span class="row">${tel(x.nome) ? `<a class="btn sm" target="_blank" rel="noopener" href="${waLink(tel(x.nome), `Oi, ${x.nome}! Lembrete: você está na escala da cantina (${f === 'caixa' ? 'caixa' : 'balcão'}) no culto de ${fdataLonga(dia)} · ${culto}. Deus abençoe!`)}">Lembrar no WhatsApp</a>` : ''}<button class="btn sm danger" data-act="delEscala" data-v="${x.id}">Tirar</button></span></div>`).join('')}` : ''; }).join('')}</div>`; }).join('') || '<p class="empty">Ninguém escalado neste mês ainda.</p>'}</div>
    <div class="card"><h2>Voluntários</h2><p class="muted" style="font-size:14px;margin-bottom:10px">Cadastre o WhatsApp para mandar o lembrete da escala.</p>
      <form class="f" data-form="voluntario"><div class="two"><input type="text" name="nome" placeholder="Nome" required><input type="tel" name="whatsapp" placeholder="WhatsApp com DDD"></div><button class="btn">Adicionar voluntário</button></form>
      <div style="margin-top:10px">${d.v.map(v => `<div class="row" style="justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--line)"><span>${esc(v.nome)} <span class="muted num">${esc(v.whatsapp)}</span></span><button class="btn sm danger" data-act="delVol" data-v="${v.id}">Remover</button></div>`).join('')}</div></div></div>`;
}
function formEscala() {
  const vols = (A_['esc:' + (A_.mesEsc || hoje().slice(0, 7))] || {}).v || [];
  openModal(`<h3>Escalar</h3><form class="f" data-form="escala" style="margin-top:12px">
    <div class="two"><label>Data<input type="date" name="dia" required value="${hoje()}"></label><label>Culto<select name="culto">${CULTOS.map(c => `<option>${c}</option>`).join('')}</select></label></div>
    <label>Função<select name="funcao"><option value="caixa">Caixa</option><option value="balcao">Balcão</option></select></label>
    <label>Nome<input type="text" name="nome" list="vols" required placeholder="Escolha ou escreva"><datalist id="vols">${vols.map(v => `<option value="${esc(v.nome)}">`).join('')}</datalist></label>
    <div id="escErr"></div><button class="btn pri big">Salvar</button></form>`);
}
function admAniversarios() {
  const d = carregar('aniv', async () => { const { data, error } = await sb.from('aniversariantes').select('*').order('mes').order('dia'); if (error) throw error; return data; });
  const head = `<div class="head"><div><div class="eyebrow">Só para Adm</div><h1>Aniversariantes</h1></div><button class="btn pri" data-act="novoAniv">+ Aniversariante</button></div>`;
  if (!d) return head + loading; if (d.erro) return head + `<p class="err">${esc(d.erro)}</p>`;
  const [y, m, dd] = hoje().split('-').map(Number);
  const dist = a => { let t = new Date(y, a.mes - 1, a.dia) - new Date(y, m - 1, dd); if (t < 0) t = new Date(y + 1, a.mes - 1, a.dia) - new Date(y, m - 1, dd); return Math.round(t / 86400000); };
  const hojeL = d.filter(a => dist(a) === 0), prox = d.filter(a => dist(a) > 0 && dist(a) <= 30).sort((a, b) => dist(a) - dist(b));
  const zap = a => a.whatsapp ? `<a class="btn sm ok" target="_blank" rel="noopener" href="${waLink(a.whatsapp, `Feliz aniversário, ${a.nome}! 🎉 Que Deus abençoe sua vida. Com carinho, Igreja do Nazareno Vila Anchieta.`)}">Parabéns no WhatsApp</a>` : '';
  return head + `<div class="grid2"><div class="stack"><div class="card"><h2>Hoje</h2>${hojeL.map(a => `<div class="row" style="justify-content:space-between;padding:7px 0"><b style="font-weight:500">${esc(a.nome)}</b>${zap(a)}</div>`).join('') || '<p class="muted">Ninguém faz aniversário hoje.</p>'}</div>
    <div class="card"><h2>Próximos 30 dias</h2>${prox.map(a => `<div class="row" style="justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line)"><span>${esc(a.nome)} <span class="muted num">${String(a.dia).padStart(2, '0')}/${String(a.mes).padStart(2, '0')}</span></span><span class="muted">em ${dist(a)} dia${dist(a) > 1 ? 's' : ''}</span></div>`).join('') || '<p class="muted">Nenhum.</p>'}</div></div>
    <div class="card"><h2>Todos (${d.length})</h2>${d.map(a => `<div class="row" style="justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line)"><span>${esc(a.nome)} <span class="muted num">${String(a.dia).padStart(2, '0')}/${String(a.mes).padStart(2, '0')} · ${esc(a.grupo)}</span></span><button class="btn sm danger" data-act="delAniv" data-v="${a.id}">Remover</button></div>`).join('') || '<p class="muted">Nenhum cadastrado.</p>'}</div></div>`;
}
function admConfig() {
  const s = S.settings;
  const adms = carregar('adms', async () => (await chamarAdmin('listar_admins')).admins);
  return `<div class="head"><div><div class="eyebrow">Adm</div><h1>Configurações</h1></div></div>
  <div class="grid2"><div class="stack">
    <div class="card"><h2>Pix da igreja</h2><form class="f" data-form="pix">
      <label>Chave Pix<input type="text" name="pix_chave" value="${esc(s.pix_chave)}" placeholder="CNPJ, e-mail, telefone (+55…) ou chave aleatória"></label>
      <div class="two"><label>Nome que aparece no Pix<input type="text" name="pix_nome" value="${esc(s.pix_nome)}" maxlength="25"></label><label>Cidade<input type="text" name="pix_cidade" value="${esc(s.pix_cidade)}" maxlength="15"></label></div>
      <p class="muted" style="font-size:13px">Depois de salvar, faça um Pix de R$ 0,01 pelo QR Code do caixa para conferir se cai na conta certa.</p>
      <button class="btn pri">Salvar Pix</button></form></div>
    <div class="card"><h2>Troco inicial padrão</h2><form class="f" data-form="troco"><label>Valor (R$)<input type="text" name="troco" inputmode="decimal" value="${money(s.troco_padrao)}"></label><button class="btn pri">Salvar</button></form></div>
  </div><div class="stack">
    <div class="card"><h2>Senhas do caixa e do balcão</h2><p class="muted" style="font-size:14px;margin-bottom:10px">6 números. Ao trocar, os celulares que estavam conectados precisam digitar a senha nova.</p>
      <form class="f" data-form="pinEst"><div class="two"><label>Lugar<select name="estacao"><option value="caixa">Caixa</option><option value="balcao">Balcão</option></select></label><label>Nova senha<input type="tel" name="pin" inputmode="numeric" maxlength="6" pattern="\\d{6}" required></label></div><button class="btn pri">Trocar senha</button></form></div>
    <div class="card"><h2>Administradoras</h2>${!adms ? loading : adms.erro ? `<p class="err">${esc(adms.erro)}</p>` : adms.map(a => `<div class="row" style="justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--line)"><span>${esc(a.nome)} <span class="muted">· ${esc(a.usuario)}</span></span><span class="row"><button class="btn sm" data-act="senhaAdm" data-v="${esc(a.usuario)}">Nova senha</button>${S.perfil && a.usuario !== S.perfil.usuario ? `<button class="btn sm danger" data-act="remAdm" data-v="${esc(a.usuario)}">Remover</button>` : ''}</span></div>`).join('')}
      <form class="f" data-form="novaAdm" style="margin-top:12px"><p class="muted" style="font-size:14px">Adicionar administradora</p><div class="two"><input type="text" name="nome" placeholder="Nome" required><input type="text" name="usuario" placeholder="Usuário (sem espaço)" autocapitalize="none" required></div><input type="password" name="senha" placeholder="Senha (mínimo 6)" minlength="6" required autocomplete="new-password"><button class="btn">Adicionar</button></form></div>
  </div></div>`;
}

/* ---------- ações ---------- */
const ACT = {
  closeModal, sair, home() { S.view = 'home'; S.pinBuf = ''; render(); },
  goPin(v) { S.pinFor = v; S.pinBuf = ''; S.view = 'pin'; render(); },
  goAdm() { S.view = 'admLogin'; render(); }, goSetup() { S.view = 'setup'; render(); },
  pinKey(v) { if (S.pinBuf.length >= 6) return; S.pinBuf += v; render(); if (S.pinBuf.length === 6) entrarPin(); },
  pinDel() { S.pinBuf = S.pinBuf.slice(0, -1); render(); },
  pickNome(v) { S._nomeSel = S._nomeSel === v ? null : v; render(); },
  pickBalc(v) { const s = new Set(S._balcSel || []); s.has(v) ? s.delete(v) : s.add(v); S._balcSel = [...s]; render(); },
  comecarBalcao() { S.balcao = { dia: hoje(), nomes: S._balcSel || [] }; store.set('balcao', S.balcao); S.view = 'balcao'; bip(); iniciarBalcao(); render(); },
  trocarBalc() { S._balcSel = (S.balcao && S.balcao.nomes) || []; S.esc = {}; S.view = 'balcaoNomes'; render(); },
  async statusPedido(id, el) { el.disabled = true; const { error } = await sb.rpc('mudar_status_pedido', { p_id: id, p_status: el.dataset.s }); if (error) { toast(esc(msgErro(error))); el.disabled = false; return; } const o = S.orders.find(x => x.id === id); if (o) { o.status = el.dataset.s; if (o.status === 'entregue') S.orders = S.orders.filter(x => x.id !== id); } render(); },
  async salvarDoDia() {
    const ids = S._doDiaSel || []; if (!ids.length) { toast('Marque pelo menos um produto'); return; }
    const dia = hoje();
    const { error: e1 } = await sb.from('produtos_do_dia').delete().eq('dia', dia);
    const { error: e2 } = e1 ? { error: e1 } : await sb.from('produtos_do_dia').insert(ids.map(produto_id => ({ dia, produto_id })));
    if (e2) { toast(ehErroDeRede(e2) ? 'Sem internet para salvar a lista. Tente de novo.' : esc(msgErro(e2))); return; }
    S.doDia = { dia, ids }; store.set('doDia', S.doDia); S._doDiaSel = null; S.view = 'venda'; render();
  },
  editDoDia() { S._doDiaSel = null; S.view = 'doDia'; render(); },
  cat(v) { S.cat = v; render(); },
  add(id) { const p = prod(id); if (!p || (S.cart[id] || 0) >= p.estoque) return; S.cart[id] = (S.cart[id] || 0) + 1; render(); },
  cobrar() { if (modalOpen()) lerCobrar(); if (!cartCount()) { closeModal(); return; } modalCobrar(); },
  inc(id) { lerCobrar(); const p = prod(id); if ((S.cart[id] || 0) < p.estoque) S.cart[id]++; render(); modalCobrar(); },
  dec(id) { lerCobrar(); S.cart[id] = Math.max(0, (S.cart[id] || 0) - 1); render(); if (!cartCount()) { closeModal(); return; } modalCobrar(); },
  tipo(v) { lerCobrar(); const x = vendaAtual(); x.tipo = v; if (v === 'viagem') x.mesa = null; modalCobrar(); },
  mesa(v) { lerCobrar(); const x = vendaAtual(); x.mesa = x.mesa === +v ? null : +v; modalCobrar(); },
  comDesconto() { lerCobrar(); vendaAtual().comDesconto = true; modalCobrar(); setTimeout(() => $('desconto') && $('desconto').focus(), 60); },
  pagar(v) {
    lerCobrar(); const x = vendaAtual();
    if (!x.cliente.trim()) { $('cobrarErr').innerHTML = '<p class="err" style="margin-bottom:10px">Escreva o nome da pessoa.</p>'; $('cliente').focus(); return; }
    if (x.comDesconto && x.desconto > cartSub()) { $('cobrarErr').innerHTML = '<p class="err" style="margin-bottom:10px">O desconto é maior que o valor do pedido.</p>'; return; }
    x.pagamento = v; x.recebido = null;
    if (v !== 'visitante' && totalVenda() === 0) { x.pagamento = 'dinheiro'; x.recebido = 0; }
    modalPagamento();
  },
  recebido(v) { const x = vendaAtual(); x.recebido = v === 'exato' ? totalVenda() : +v; modalPagamento(); },
  finalizar() { const o = $('recebidoOutro'); if (o && o.value.trim() && vendaAtual().pagamento === 'dinheiro') { const m = parseMoney(o.value); if (!isNaN(m)) vendaAtual().recebido = m; } finalizar(); },
  fechar() { closeModal(); modalFechar(); },
  ultimos() {
    const vs = (S.caixa.vendas || []).slice(0, 30);
    openModal(`<h3>Seus pedidos</h3><p class="lead">${esc(S.caixa.operador)} · ${vs.length} últimos</p>${vs.map(v => `<div class="row" style="justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line)"><span><b style="font-weight:500" class="num">${v.numero ?? '—'}</b> ${esc(v.cliente)} <span class="muted" style="font-size:13px">${v.tipo === 'aqui' ? (v.mesa ? 'mesa ' + v.mesa : 'aqui') : 'viagem'} · ${fhora(v.hora)}</span></span><span class="num">${brl(v.total)} ${v.pendente ? '<span class="badge b-warn">a enviar</span>' : ''}</span></div>`).join('') || '<p class="muted">Nenhum pedido ainda.</p>'}`);
  },
  admTab(v) { limparCacheAdm(); S.admTab = v; render(); scrollTo(0, 0); },
  atualizar() { limparCacheAdm(); render(); },
  per(v) { limparCacheAdm(); const p = periodo(); const h = hoje(); p.tipo = v; p.ate = h; if (v === 'hoje') p.de = h; else if (v === '7') { const d = new Date(h + 'T12:00:00'); d.setDate(d.getDate() - 6); p.de = d.toISOString().slice(0, 10); } else p.de = h.slice(0, 8) + '01'; render(); },
  csvRel() {
    const { porDia, porProd } = A_._csv; const p = periodo();
    const rows = [['Dia', 'Pedidos', 'Dinheiro', 'Pix', 'Cartão', 'Total', 'Visitantes (valor)', 'Descontos', 'Custo', 'Lucro']];
    Object.keys(porDia).sort().forEach(k => { const x = porDia[k]; rows.push([k, x.n, money(x.dinheiro), money(x.pix), money(x.cartao), money(x.total), money(x.vis), money(x.desc), money(x.custo), money(x.total - x.custo)]); });
    rows.push([]); rows.push(['Produto', 'Quantidade', 'Valor']); Object.entries(porProd).forEach(([n, x]) => rows.push([n, x.q, money(x.v)]));
    baixar(`cantina-vendas-${p.de}-a-${p.ate}.csv`, csv(rows));
  },
  recarregarCx() { recarregar('cx:' + (A_.diaCx || hoje())); },
  async conferir(id, el) { el.disabled = true; const { error } = await sb.rpc('conferir_caixa', { p_caixa: id }); if (error) { toast(esc(msgErro(error))); el.disabled = false; return; } toast('Recebimento confirmado'); recarregar('cx:' + (A_.diaCx || hoje())); },
  novoProd() { formProd(null); }, editProd(id) { formProd(prod(id)); },
  ajuste(id) { const p = prod(id); openModal(`<h3>Estoque · ${esc(p.nome)}</h3><p class="lead">Agora: ${p.estoque} unidades</p><form class="f" data-form="ajuste" data-v="${id}">
    <label>Quantidade (use número negativo para tirar)<input type="number" name="qtd" required autofocus placeholder="Ex.: 24 ou -3"></label>
    <label>Motivo<select name="motivo"><option>Contagem do estoque</option><option>Venceu</option><option>Estragou / caiu</option><option>Doação recebida</option><option>Outro</option></select></label><button class="btn pri big">Salvar</button></form>`); },
  novaCompra() { A_.compraLinhas = [{}]; A_._compraTopo = {}; formCompra(); },
  maisLinha() { lerLinhasCompra(); A_.compraLinhas.push({}); formCompra(); },
  novaEscala() { formEscala(); },
  async delEscala(id) { const { error } = await sb.from('escala').delete().eq('id', id); if (error) return toast(esc(msgErro(error))); recarregar('esc:' + (A_.mesEsc || hoje().slice(0, 7))); },
  async delVol(id) { const { error } = await sb.from('voluntarios').delete().eq('id', id); if (error) return toast(esc(msgErro(error))); recarregar('esc:' + (A_.mesEsc || hoje().slice(0, 7))); },
  novoAniv() { openModal(`<h3>Aniversariante</h3><form class="f" data-form="aniv" style="margin-top:12px"><label>Nome<input type="text" name="nome" required autofocus></label>
    <div class="two"><label>Dia<input type="number" name="dia" min="1" max="31" required></label><label>Mês<input type="number" name="mes" min="1" max="12" required></label></div>
    <div class="two"><label>WhatsApp com DDD<input type="tel" name="whatsapp"></label><label>Grupo<select name="grupo"><option>Membro</option><option>Voluntário</option></select></label></div><button class="btn pri big">Salvar</button></form>`); },
  async delAniv(id) { const { error } = await sb.from('aniversariantes').delete().eq('id', id); if (error) return toast(esc(msgErro(error))); recarregar('aniv'); },
  senhaAdm(u) { openModal(`<h3>Nova senha</h3><p class="lead">Para ${esc(u)}</p><form class="f" data-form="senhaAdm" data-v="${esc(u)}"><label>Nova senha (mínimo 6)<input type="password" name="senha" minlength="6" required autofocus autocomplete="new-password"></label><button class="btn pri big">Salvar</button></form>`); },
  async remAdm(u) { openModal(`<h3>Remover ${esc(u)}?</h3><p class="lead">Ela não vai mais conseguir entrar como Adm.</p><div class="row"><button class="btn danger" data-act="remAdmOk" data-v="${esc(u)}">Remover</button><button class="btn" data-act="closeModal">Cancelar</button></div>`); },
  async remAdmOk(u) { try { await chamarAdmin('remover_admin', { usuario: u }); closeModal(); toast('Adm removida'); recarregar('adms'); } catch (e) { toast(esc(msgErro(e))); } },
};
function lerLinhasCompra() { const f = $('modal').querySelector('[data-form=compra]'); if (!f) return; A_.compraLinhas = A_.compraLinhas.map((l, i) => ({ p: f['p' + i].value, q: f['q' + i].value })); A_._compraTopo = { fornecedor: f.fornecedor.value, total: f.total.value, descricao: f.descricao.value }; }

async function entrarPin() {
  const email = `${S.pinFor}@estacao.${DOMINIO}`;
  const { error } = await sb.auth.signInWithPassword({ email, password: S.pinBuf });
  if (error) { S.pinBuf = ''; render(); $('pinErr').innerHTML = `<p class="err">${ehErroDeRede(error) ? 'Sem internet. Conecte o celular para entrar.' : 'Senha incorreta. Tente de novo.'}</p>`; return; }
  S.pinBuf = ''; S.esc = {}; S._nomeSel = null;
  const { data: { user } } = await sb.auth.getUser(); const { data } = await sb.from('profiles').select('role, nome, usuario').eq('id', user.id).maybeSingle();
  S.perfil = data; S.role = data.role; store.set('perfil', data); entrarComo(data.role);
}

/* ---------- formulários ---------- */
const FORM = {
  async admLogin(f, d) {
    const { error } = await sb.auth.signInWithPassword({ email: `${d.usuario.trim().toLowerCase()}@${DOMINIO}`, password: d.senha });
    if (error) { $('loginErr').innerHTML = `<p class="err">${ehErroDeRede(error) ? 'Sem internet.' : 'Usuário ou senha incorretos.'}</p>`; return; }
    const { data: { user } } = await sb.auth.getUser(); const { data } = await sb.from('profiles').select('role, nome, usuario').eq('id', user.id).maybeSingle();
    if (!data || data.role !== 'admin') { await sb.auth.signOut(); $('loginErr').innerHTML = '<p class="err">Este usuário não é Adm.</p>'; return; }
    S.perfil = data; S.role = 'admin'; store.set('perfil', data); entrarComo('admin');
  },
  async setup(f, d) {
    try { await chamarAdmin('configurar', d); } catch (e) { $('setupErr').innerHTML = `<p class="err">${esc(msgErro(e))}</p>`; return; }
    toast('Cantina configurada!'); await FORM.admLogin(f, { usuario: d.usuario, senha: d.senha });
  },
  async abrirCaixa(f, d) {
    const nome = (d.nome || '').trim() || S._nomeSel || ''; const troco = parseMoney(d.troco);
    if (!nome) { $('abrirErr').innerHTML = '<p class="err">Toque no seu nome ou escreva abaixo.</p>'; return; }
    if (isNaN(troco)) { $('abrirErr').innerHTML = '<p class="err">Confira o valor do troco.</p>'; return; }
    const { data, error } = await sb.rpc('abrir_caixa', { p_operador: nome, p_culto: d.culto, p_troco: troco });
    if (error) { $('abrirErr').innerHTML = `<p class="err">${ehErroDeRede(error) ? 'Sem internet. Para abrir o caixa é preciso estar conectado.' : esc(msgErro(error))}</p>`; return; }
    S.caixa = { id: data, operador: nome, culto: d.culto, troco, aberto: new Date().toISOString(), vendas: [] }; saveCaixa();
    await carregarDoDia(); S._doDiaSel = null; S.view = S.doDia.ids.length ? 'venda' : 'doDia'; render(); toast('Caixa aberto · ' + esc(nome));
  },
  async fechar(f, d) {
    const ret = parseMoney(d.retiradas) || 0, cont = parseMoney(d.contado);
    if (isNaN(cont)) { toast('Digite quanto dinheiro você contou'); return; }
    if (ret > 0 && !d.retiradas_obs.trim()) { toast('Escreva para que foi o dinheiro retirado'); return; }
    f.querySelector('button').disabled = true;
    const { data, error } = await sb.rpc('fechar_caixa', { p_caixa: S.caixa.id, p_contado: cont, p_retiradas: ret, p_retiradas_obs: d.retiradas_obs, p_obs: d.obs });
    if (error) { f.querySelector('button').disabled = false; toast(ehErroDeRede(error) ? 'Sem internet. Tente fechar quando conectar.' : esc(msgErro(error)), 5000); return; }
    const op = S.caixa.operador; S.caixa = null; saveCaixa(); S._nomeSel = null; S.esc = {}; S.view = 'caixaNome'; render();
    openModal(`<div class="done"><h3 style="padding:0">Caixa fechado</h3><p class="lead">${esc(op)}${data.diferenca ? ' · diferença de ' + brl(data.diferenca) : ' · o dinheiro bateu'}</p>
      <p class="info" style="text-align:left">Entregue <b style="font-weight:500">${brl(cont)}</b> em dinheiro para a tesouraria. O fechamento já aparece para as Adms.</p><button class="btn pri big" style="margin-top:14px" data-act="closeModal">Ok</button></div>`, { noClose: true });
  },
  addBalc(f, d) { const n = (d.nome || '').trim(); if (!n) return; S._balcSel = [...new Set([...(S._balcSel || []), n])]; render(); },
  async prod(f, d) {
    const preco = parseMoney(d.preco), custo = parseMoney(d.custo || '0');
    if (isNaN(preco) || isNaN(custo)) { $('prodErr').innerHTML = '<p class="err">Confira os valores.</p>'; return; }
    const row = { nome: d.nome.trim(), categoria: (d.categoria || '').trim() || 'Outros', preco, custo, minimo: parseInt(d.minimo) || 0, prepara: !!f.prepara.checked, ativo: !!f.ativo.checked };
    const id = f.dataset.v;
    const { error } = id ? await sb.from('products').update(row).eq('id', id) : await sb.from('products').insert({ ...row, estoque: parseInt(d.estoque) || 0 });
    if (error) { $('prodErr').innerHTML = `<p class="err">${esc(msgErro(error))}</p>`; return; }
    closeModal(); toast('Produto salvo'); recarregar('produtos');
  },
  async ajuste(f, d) { const q = parseInt(d.qtd); if (!q) return; const { error } = await sb.rpc('ajustar_estoque', { p_produto: f.dataset.v, p_qtd: q, p_motivo: d.motivo }); if (error) return toast(esc(msgErro(error))); closeModal(); toast('Estoque atualizado'); recarregar('produtos'); },
  async compra(f, d) {
    lerLinhasCompra(); const itens = A_.compraLinhas.filter(l => l.p && +l.q > 0).map(l => ({ produto_id: l.p, qtd: +l.q }));
    const total = parseMoney(d.total || '0'); if (isNaN(total)) { $('compraErr').innerHTML = '<p class="err">Confira o valor total.</p>'; return; }
    const { error } = await sb.rpc('registrar_compra', { p: { fornecedor: d.fornecedor.trim(), descricao: d.descricao, total, itens } });
    if (error) { $('compraErr').innerHTML = `<p class="err">${esc(msgErro(error))}</p>`; return; }
    closeModal(); toast('Compra registrada'); A_.compraLinhas = [{}]; recarregar('compras', 'produtos'); carregarProdutos();
  },
  async escala(f, d) { const { error } = await sb.from('escala').insert({ dia: d.dia, culto: d.culto, funcao: d.funcao, nome: d.nome.trim() }); if (error) { $('escErr').innerHTML = `<p class="err">${esc(msgErro(error))}</p>`; return; } closeModal(); toast('Escala salva'); A_.mesEsc = d.dia.slice(0, 7); recarregar('esc:' + d.dia.slice(0, 7)); },
  async voluntario(f, d) { const { error } = await sb.from('voluntarios').insert({ nome: d.nome.trim(), whatsapp: d.whatsapp.trim() }); if (error) return toast(esc(msgErro(error))); recarregar('esc:' + (A_.mesEsc || hoje().slice(0, 7))); },
  async aniv(f, d) { const { error } = await sb.from('aniversariantes').insert({ nome: d.nome.trim(), dia: +d.dia, mes: +d.mes, whatsapp: d.whatsapp.trim(), grupo: d.grupo }); if (error) return toast(esc(msgErro(error))); closeModal(); toast('Aniversariante salvo'); recarregar('aniv'); },
  async pix(f, d) { const { error } = await sb.from('settings').update({ pix_chave: d.pix_chave.trim(), pix_nome: d.pix_nome.trim(), pix_cidade: d.pix_cidade.trim(), atualizado_em: new Date().toISOString() }).eq('id', 1); if (error) return toast(esc(msgErro(error))); await carregarSettings(); toast('Pix salvo'); render(); },
  async troco(f, d) { const v = parseMoney(d.troco); if (isNaN(v)) return toast('Confira o valor'); const { error } = await sb.from('settings').update({ troco_padrao: v }).eq('id', 1); if (error) return toast(esc(msgErro(error))); await carregarSettings(); toast('Troco padrão salvo'); render(); },
  async pinEst(f, d) { try { await chamarAdmin('senha_estacao', d); f.reset(); toast('Senha ' + (d.estacao === 'caixa' ? 'do caixa' : 'do balcão') + ' trocada'); } catch (e) { toast(esc(msgErro(e)), 5000); } },
  async novaAdm(f, d) { try { await chamarAdmin('criar_admin', d); f.reset(); toast('Adm adicionada'); recarregar('adms'); } catch (e) { toast(esc(msgErro(e)), 5000); } },
  async senhaAdm(f, d) { try { await chamarAdmin('senha_admin', { usuario: f.dataset.v, senha: d.senha }); closeModal(); toast('Senha trocada'); } catch (e) { toast(esc(msgErro(e)), 5000); } },
};

/* ---------- eventos ---------- */
document.addEventListener('click', e => {
  if (e.target.id === 'ov' && !$('modal').querySelector('.done')) { if (S.venda && $('cliente')) lerCobrar(); return closeModal(); }
  const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
  const f = ACT[el.dataset.act]; if (f) { e.preventDefault(); f(el.dataset.v, el); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.dodia) { const s = new Set(S._doDiaSel || []); t.checked ? s.add(t.dataset.dodia) : s.delete(t.dataset.dodia); S._doDiaSel = [...s]; }
  if (t.id === 'perDe' || t.id === 'perAte') { limparCacheAdm(); const p = periodo(); p.tipo = 'outro'; if (t.id === 'perDe') p.de = t.value; else p.ate = t.value; if (p.de > p.ate) p.ate = p.de; render(); }
  if (t.id === 'diaCx') { A_.diaCx = t.value; render(); }
  if (t.id === 'mesEsc') { A_.mesEsc = t.value; render(); }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'desconto') { lerCobrar(); const tt = $('totalCobrar'); if (tt) tt.textContent = brl(Math.max(0, cartSub() - Math.min(vendaAtual().desconto, cartSub()))); }
  if (t.id === 'recebidoOutro') { const m = parseMoney(t.value); vendaAtual().recebido = t.value.trim() === '' || isNaN(m) ? null : m; const pos = t.selectionStart; modalPagamento(); const n = $('recebidoOutro'); n.focus(); try { n.setSelectionRange(pos, pos); } catch { } }
  if (t.closest && t.closest('[data-form=fechar]')) atualizarFechamento();
});
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, fn = FORM[f.dataset.form]; if (!fn) return;
  const d = Object.fromEntries(new FormData(f)); const b = f.querySelector('button:not([type=button])'); if (b) b.disabled = true;
  try { await fn(f, d); } catch (err) { console.error(err); toast(esc(msgErro(err)), 5000); } finally { if (b && document.body.contains(b)) b.disabled = false; }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && modalOpen() && !$('modal').querySelector('.done')) closeModal();
  if (S.view === 'pin' && /^\d$/.test(e.key)) ACT.pinKey(e.key);
  if (S.view === 'pin' && e.key === 'Backspace') ACT.pinDel();
});
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT' && S.role) { S.role = null; S.perfil = null; store.del('perfil'); S.view = 'home'; render(); } });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
iniciar().catch(e => { console.error(e); S.view = 'home'; render(); });
