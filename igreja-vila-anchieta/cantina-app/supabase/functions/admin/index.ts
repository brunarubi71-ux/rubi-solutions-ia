// Função de administração da Cantina Vila Anchieta.
// Cria contas de Adm, troca senhas do caixa/balcão e faz a configuração inicial.
// Roda com a chave de serviço, então toda ação confere antes se quem chamou é Adm.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const DOMINIO = "cantina-vila-anchieta.app";
const emailAdm = (u: string) => `${u}@${DOMINIO}`;
const emailEstacao = (e: string) => `${e}@estacao.${DOMINIO}`;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const erro = (msg: string, status = 400) => json({ erro: msg }, status);

const usuarioValido = (u: string) => /^[a-z0-9][a-z0-9._-]{1,29}$/.test(u);
const pinValido = (p: string) => /^\d{6}$/.test(p);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return erro("método não permitido", 405);

  const svc = createClient(URL, SERVICE, { auth: { persistSession: false } });
  let body: Record<string, string>;
  try { body = await req.json(); } catch { return erro("pedido inválido"); }
  const acao = body.acao;

  // ---------- configuração inicial (só funciona uma vez, com o código de instalação) ----------
  if (acao === "configurar") {
    const { count } = await svc.from("profiles").select("id", { count: "exact", head: true }).eq("role", "admin");
    if ((count ?? 0) > 0) return erro("o sistema já foi configurado");
    const { data: priv } = await svc.from("settings_private").select("setup_code").eq("id", 1).maybeSingle();
    if (!priv || !body.codigo || body.codigo.trim() !== priv.setup_code) return erro("código de instalação incorreto", 403);
    const usuario = (body.usuario || "").trim().toLowerCase();
    if (!usuarioValido(usuario)) return erro("usuário inválido: use letras minúsculas e números, sem espaço");
    if ((body.senha || "").length < 6) return erro("a senha precisa ter pelo menos 6 caracteres");
    if (!pinValido(body.pin_caixa || "") || !pinValido(body.pin_balcao || "")) return erro("as senhas do caixa e do balcão precisam ter 6 números");

    const contas: [string, string, string, string, string][] = [
      [emailAdm(usuario), body.senha, "admin", usuario, (body.nome || usuario).trim()],
      [emailEstacao("caixa"), body.pin_caixa, "caixa", "caixa", "Caixa"],
      [emailEstacao("balcao"), body.pin_balcao, "balcao", "balcao", "Balcão"],
    ];
    for (const [email, password, role, u, nome] of contas) {
      const { data, error } = await svc.auth.admin.createUser({ email, password, email_confirm: true });
      if (error || !data.user) return erro("não foi possível criar a conta " + u + ": " + (error?.message ?? ""), 500);
      const { error: e2 } = await svc.from("profiles").insert({ id: data.user.id, role, usuario: u, nome });
      if (e2) return erro("erro ao salvar perfil: " + e2.message, 500);
    }
    await svc.from("settings_private").delete().eq("id", 1);
    return json({ ok: true });
  }

  // ---------- daqui para baixo, só Adm ----------
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: quem } = await svc.auth.getUser(token);
  if (!quem?.user) return erro("faça login como Adm", 401);
  const { data: perfil } = await svc.from("profiles").select("role, nome").eq("id", quem.user.id).maybeSingle();
  if (perfil?.role !== "admin") return erro("somente Adm pode fazer isso", 403);

  const idDe = async (usuario: string) => {
    const { data } = await svc.from("profiles").select("id, role").eq("usuario", usuario).maybeSingle();
    return data;
  };

  if (acao === "listar_admins") {
    const { data } = await svc.from("profiles").select("usuario, nome, criado_em").eq("role", "admin").order("criado_em");
    return json({ admins: data ?? [] });
  }

  if (acao === "criar_admin") {
    const usuario = (body.usuario || "").trim().toLowerCase();
    if (!usuarioValido(usuario)) return erro("usuário inválido: use letras minúsculas e números, sem espaço");
    if (usuario === "caixa" || usuario === "balcao") return erro("esse nome de usuário é reservado");
    if ((body.senha || "").length < 6) return erro("a senha precisa ter pelo menos 6 caracteres");
    if (await idDe(usuario)) return erro("já existe uma Adm com esse usuário");
    const { data, error } = await svc.auth.admin.createUser({ email: emailAdm(usuario), password: body.senha, email_confirm: true });
    if (error || !data.user) return erro("não foi possível criar: " + (error?.message ?? ""), 500);
    const { error: e2 } = await svc.from("profiles").insert({ id: data.user.id, role: "admin", usuario, nome: (body.nome || usuario).trim() });
    if (e2) return erro("erro ao salvar perfil: " + e2.message, 500);
    return json({ ok: true });
  }

  if (acao === "senha_admin") {
    const alvo = await idDe((body.usuario || "").trim().toLowerCase());
    if (!alvo || alvo.role !== "admin") return erro("Adm não encontrada");
    if ((body.senha || "").length < 6) return erro("a senha precisa ter pelo menos 6 caracteres");
    const { error } = await svc.auth.admin.updateUserById(alvo.id, { password: body.senha });
    if (error) return erro(error.message, 500);
    if (alvo.id !== quem.user.id) await svc.rpc("revogar_sessoes", { p_user: alvo.id });
    return json({ ok: true });
  }

  if (acao === "remover_admin") {
    const alvo = await idDe((body.usuario || "").trim().toLowerCase());
    if (!alvo || alvo.role !== "admin") return erro("Adm não encontrada");
    if (alvo.id === quem.user.id) return erro("você não pode remover a si mesma");
    const { error } = await svc.auth.admin.deleteUser(alvo.id);
    if (error) return erro(error.message, 500);
    return json({ ok: true });
  }

  if (acao === "senha_estacao") {
    const estacao = body.estacao;
    if (estacao !== "caixa" && estacao !== "balcao") return erro("escolha caixa ou balcão");
    if (!pinValido(body.pin || "")) return erro("a senha precisa ter exatamente 6 números");
    const alvo = await idDe(estacao);
    if (!alvo) return erro("conta não encontrada", 500);
    const { error } = await svc.auth.admin.updateUserById(alvo.id, { password: body.pin });
    if (error) return erro(error.message, 500);
    await svc.rpc("revogar_sessoes", { p_user: alvo.id });
    return json({ ok: true });
  }

  return erro("ação desconhecida");
});
