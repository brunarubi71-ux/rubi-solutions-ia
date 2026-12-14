-- Estrutura do banco da Cantina Vila Anchieta (aplicada em 12/12/2026).
create extension if not exists pgcrypto;

-- perfis: admin (pessoa), caixa e balcao (contas compartilhadas por senha)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','caixa','balcao')),
  usuario text unique not null,
  nome text not null,
  criado_em timestamptz not null default now()
);

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create table public.settings (
  id int primary key default 1 check (id = 1),
  pix_chave text not null default '',
  pix_nome text not null default 'IGREJA DO NAZARENO',
  pix_cidade text not null default 'SAO PAULO',
  troco_padrao int not null default 5000,
  atualizado_em timestamptz not null default now()
);
insert into public.settings (id) values (1);

create table public.settings_private (
  id int primary key default 1 check (id = 1),
  setup_code text not null
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  categoria text not null default 'Outros',
  preco int not null check (preco >= 0),
  custo int not null default 0 check (custo >= 0),
  estoque int not null default 0,
  minimo int not null default 0,
  prepara boolean not null default false,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table public.produtos_do_dia (
  dia date not null,
  produto_id uuid not null references public.products(id) on delete cascade,
  primary key (dia, produto_id)
);

create table public.voluntarios (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  whatsapp text not null default '',
  criado_em timestamptz not null default now()
);

create table public.escala (
  id uuid primary key default gen_random_uuid(),
  dia date not null,
  culto text not null,
  funcao text not null check (funcao in ('caixa','balcao')),
  nome text not null,
  voluntario_id uuid references public.voluntarios(id) on delete set null
);
create index on public.escala (dia);

create table public.aniversariantes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  dia int not null check (dia between 1 and 31),
  mes int not null check (mes between 1 and 12),
  whatsapp text not null default '',
  grupo text not null default 'Membro'
);

create table public.caixas (
  id uuid primary key default gen_random_uuid(),
  dia date not null,
  culto text not null,
  operador text not null,
  troco_inicial int not null default 0,
  aberto_em timestamptz not null default now(),
  fechado_em timestamptz,
  status text not null default 'aberto' check (status in ('aberto','fechado','conferido')),
  total_dinheiro int, total_pix int, total_cartao int, total_visitante int, total_desconto int,
  retiradas int not null default 0,
  retiradas_obs text not null default '',
  dinheiro_esperado int, dinheiro_contado int, diferenca int,
  obs text not null default '',
  conferido_por text, conferido_em timestamptz
);
create index on public.caixas (dia);

create table public.pedidos (
  id uuid primary key,
  numero int,
  dia date not null,
  caixa_id uuid not null references public.caixas(id),
  criado_em timestamptz not null,
  sincronizado_em timestamptz not null default now(),
  cliente text not null,
  tipo text not null check (tipo in ('aqui','viagem')),
  mesa int check (mesa between 1 and 99),
  subtotal int not null,
  desconto int not null default 0,
  total int not null,
  pagamento text not null check (pagamento in ('dinheiro','pix','cartao','visitante')),
  status text not null default 'fila' check (status in ('fila','preparando','pronto','entregue')),
  offline boolean not null default false,
  atualizado_em timestamptz not null default now()
);
create index on public.pedidos (dia);
create index on public.pedidos (caixa_id);

create table public.pedido_itens (
  id bigint generated always as identity primary key,
  pedido_id uuid not null references public.pedidos(id) on delete cascade,
  produto_id uuid references public.products(id) on delete set null,
  nome text not null,
  qtd int not null check (qtd > 0),
  preco int not null,
  custo int not null default 0,
  prepara boolean not null default false
);
create index on public.pedido_itens (pedido_id);

create table public.compras (
  id uuid primary key default gen_random_uuid(),
  dia date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  fornecedor text not null,
  descricao text not null default '',
  total int not null default 0,
  registrado_por text not null default '',
  criado_em timestamptz not null default now()
);
create table public.compra_itens (
  id bigint generated always as identity primary key,
  compra_id uuid not null references public.compras(id) on delete cascade,
  produto_id uuid references public.products(id) on delete set null,
  nome text not null,
  qtd int not null
);

create table public.ajustes_estoque (
  id bigint generated always as identity primary key,
  produto_id uuid references public.products(id) on delete cascade,
  qtd int not null,
  motivo text not null,
  por text not null default '',
  criado_em timestamptz not null default now()
);

-- ===== RLS =====
alter table public.profiles enable row level security;
alter table public.settings enable row level security;
alter table public.settings_private enable row level security;
alter table public.products enable row level security;
alter table public.produtos_do_dia enable row level security;
alter table public.voluntarios enable row level security;
alter table public.escala enable row level security;
alter table public.aniversariantes enable row level security;
alter table public.caixas enable row level security;
alter table public.pedidos enable row level security;
alter table public.pedido_itens enable row level security;
alter table public.compras enable row level security;
alter table public.compra_itens enable row level security;
alter table public.ajustes_estoque enable row level security;

create policy "ver proprio perfil" on public.profiles for select to authenticated using (id = auth.uid() or public.my_role() = 'admin');
create policy "ler config" on public.settings for select to authenticated using (public.my_role() is not null);
create policy "admin altera config" on public.settings for update to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy "ler produtos" on public.products for select to authenticated using (public.my_role() is not null);
create policy "admin produtos" on public.products for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy "ler produtos do dia" on public.produtos_do_dia for select to authenticated using (public.my_role() is not null);
create policy "caixa/admin define produtos do dia" on public.produtos_do_dia for insert to authenticated with check (public.my_role() in ('admin','caixa'));
create policy "caixa/admin remove produtos do dia" on public.produtos_do_dia for delete to authenticated using (public.my_role() in ('admin','caixa'));
create policy "admin voluntarios" on public.voluntarios for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy "ler escala" on public.escala for select to authenticated using (public.my_role() is not null);
create policy "admin escala" on public.escala for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy "admin aniversariantes" on public.aniversariantes for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy "caixa/admin le caixas" on public.caixas for select to authenticated using (public.my_role() in ('admin','caixa'));
create policy "admin altera caixas" on public.caixas for update to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy "ler pedidos" on public.pedidos for select to authenticated using (public.my_role() is not null);
create policy "ler itens" on public.pedido_itens for select to authenticated using (public.my_role() is not null);
create policy "admin compras" on public.compras for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy "admin compra itens" on public.compra_itens for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy "admin ajustes" on public.ajustes_estoque for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

-- ===== Funções =====
-- (abrir_caixa, registrar_pedido, mudar_status_pedido, fechar_caixa, conferir_caixa,
--  registrar_compra, ajustar_estoque, revogar_sessoes) — ver o histórico de migrações do projeto
-- no Supabase (supabase_migrations.schema_migrations, versão 20261212212110) para o texto completo,
-- idêntico ao aplicado.

-- tempo real
alter publication supabase_realtime add table public.products, public.produtos_do_dia, public.pedidos, public.pedido_itens, public.caixas;

-- 2026-12-14: my_role só para usuários logados
revoke all on function public.my_role() from public, anon;
grant execute on function public.my_role() to authenticated;
