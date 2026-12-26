-- =====================================================================
-- CRM MCMV — Schema completo do Supabase (PostgreSQL + RLS)
--
-- Como usar:
--   1. Supabase > SQL Editor > New query
--   2. Cole este arquivo inteiro e clique em Run
--   3. Crie os usuários em Authentication > Users (gestor + 4 corretores)
--   4. Rode o bloco "PÓS-INSTALAÇÃO" no final deste arquivo para definir
--      quem é admin e a ordem da roleta
--
-- O script pode ser rodado de novo sem apagar dados (usa IF NOT EXISTS /
-- CREATE OR REPLACE onde possível).
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------
-- 1. TIPOS (ENUMS)
-- ---------------------------------------------------------------------
do $$ begin
  create type public.user_role as enum ('admin', 'corretor');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.etapa_funil as enum (
    'novo_lead',
    'triagem_ia',
    'em_atendimento',
    'simulacao_caixa',
    'visita_agendada',
    'aprovado',
    'perdido'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.status_aceite as enum (
    'sem_corretor',  -- nenhum corretor ativo no momento da entrada
    'pendente',      -- aguardando o corretor clicar em "Assumir"
    'aceito'         -- corretor assumiu o atendimento
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.mensagem_direcao as enum ('entrada', 'saida');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.mensagem_autor as enum ('lead', 'ia', 'corretor', 'sistema');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.historico_tipo as enum (
    'criacao',
    'atribuicao',
    'repasse',
    'aceite',
    'mudanca_etapa',
    'triagem_atualizada',
    'ia_desativada',
    'reatribuicao_manual'
  );
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- 2. TABELAS
-- ---------------------------------------------------------------------

-- 2.1 Perfis (1:1 com auth.users)
create table if not exists public.profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  nome               text not null default '',
  email              text,
  telefone_whatsapp  text,                          -- só dígitos, com 55. Ex.: 5551999999999
  role               public.user_role not null default 'corretor',
  ativo              boolean not null default true, -- false = desligado do CRM
  pausado_roleta     boolean not null default false,-- true = não recebe leads novos
  ordem_roleta       integer not null default 0,
  avatar_url         text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- 2.2 Configurações globais (linha única, id = 1)
create table if not exists public.configuracoes (
  id                        smallint primary key default 1 check (id = 1),
  ia_ativa_global           boolean not null default true,
  tempo_limite_aceite_min   integer not null default 10 check (tempo_limite_aceite_min between 1 and 240),
  max_repasses              integer not null default 8  check (max_repasses between 0 and 50),
  ultimo_corretor_id        uuid references public.profiles (id) on delete set null,
  mensagem_inicial_ia       text not null default
    'Olá, {nome}! Tudo bem? Aqui é da imobiliária. Vi que você se interessou pelos imóveis do Minha Casa Minha Vida. Posso te fazer algumas perguntas rápidas para ver as melhores opções para você?',
  updated_at                timestamptz not null default now()
);

insert into public.configuracoes (id) values (1) on conflict (id) do nothing;

-- 2.3 Empreendimentos
create table if not exists public.empreendimentos (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null,
  cidade        text not null,                 -- Porto Alegre, Canoas, Gravataí...
  bairro        text,
  construtora   text,
  valor_min     numeric(12,2),
  valor_max     numeric(12,2),
  faixas_mcmv   smallint[] not null default '{}', -- ex.: {1,2}
  meta_form_ids text[] not null default '{}',     -- formulários da Meta ligados a este empreendimento
  ativo         boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- 2.4 Leads
create table if not exists public.leads (
  id                    uuid primary key default gen_random_uuid(),

  -- contato
  nome                  text not null default 'Sem nome',
  telefone              text not null,          -- normalizado: só dígitos com 55
  email                 text,
  cidade                text,

  -- origem
  origem                text not null default 'meta_ads', -- meta_ads | manual | indicacao | site...
  meta_leadgen_id       text unique,
  meta_form_id          text,
  meta_page_id          text,
  meta_ad_id            text,
  meta_ad_name          text,
  meta_campaign_name    text,
  meta_dados_brutos     jsonb,

  -- distribuição / roleta
  corretor_id           uuid references public.profiles (id) on delete set null,
  empreendimento_id     uuid references public.empreendimentos (id) on delete set null,
  etapa                 public.etapa_funil   not null default 'novo_lead',
  status_aceite         public.status_aceite not null default 'sem_corretor',
  atribuido_em          timestamptz,
  prazo_aceite          timestamptz,
  aceito_em             timestamptz,
  aceito_no_prazo       boolean,
  tentativas_repasse    integer not null default 0,

  -- IA
  ia_ativa              boolean not null default false,
  ia_primeira_msg_em    timestamptz,
  ultima_msg_lead_em    timestamptz,

  -- triagem MCMV
  renda_familiar        numeric(12,2),
  faixa_mcmv            smallint check (faixa_mcmv between 1 and 4),
  fgts_saldo            numeric(12,2),
  valor_entrada         numeric(12,2),
  possui_restricao_cpf  boolean,
  possui_imovel         boolean,
  triagem_concluida     boolean not null default false,
  triagem_resumo        text,

  -- fechamento
  motivo_perda          text,
  visita_agendada_em    timestamptz,

  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),

  constraint leads_telefone_formato check (telefone ~ '^[0-9]{10,15}$')
);

-- 1 lead por telefone (evita duplicidade vinda da Meta e do WhatsApp)
create unique index if not exists leads_telefone_unico on public.leads (telefone);

-- 2.5 Mensagens (WhatsApp: lead, IA, corretor, sistema)
create table if not exists public.lead_mensagens (
  id                   uuid primary key default gen_random_uuid(),
  lead_id              uuid not null references public.leads (id) on delete cascade,
  direcao              public.mensagem_direcao not null,
  autor                public.mensagem_autor   not null,
  autor_id             uuid references public.profiles (id) on delete set null,
  conteudo             text not null,
  whatsapp_message_id  text unique,  -- evita processar o mesmo webhook duas vezes
  metadados            jsonb,
  created_at           timestamptz not null default now()
);

-- 2.6 Notas internas dos corretores
create table if not exists public.lead_notas (
  id          uuid primary key default gen_random_uuid(),
  lead_id     uuid not null references public.leads (id) on delete cascade,
  autor_id    uuid references public.profiles (id) on delete set null default auth.uid(),
  conteudo    text not null check (length(trim(conteudo)) > 0),
  created_at  timestamptz not null default now()
);

-- 2.7 Histórico / auditoria (roleta, aceites, etapas)
create table if not exists public.lead_historico (
  id                uuid primary key default gen_random_uuid(),
  lead_id           uuid not null references public.leads (id) on delete cascade,
  tipo              public.historico_tipo not null,
  de_corretor_id    uuid references public.profiles (id) on delete set null,
  para_corretor_id  uuid references public.profiles (id) on delete set null,
  etapa_anterior    public.etapa_funil,
  etapa_nova        public.etapa_funil,
  detalhes          jsonb,
  created_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3. ÍNDICES (pensados para 1.000+ leads/mês)
-- ---------------------------------------------------------------------
create index if not exists leads_corretor_idx        on public.leads (corretor_id);
create index if not exists leads_etapa_idx           on public.leads (etapa);
create index if not exists leads_created_idx         on public.leads (created_at desc);
create index if not exists leads_empreendimento_idx  on public.leads (empreendimento_id);
create index if not exists leads_faixa_idx           on public.leads (faixa_mcmv);
create index if not exists leads_pendentes_idx       on public.leads (prazo_aceite) where status_aceite = 'pendente';
create index if not exists leads_sem_corretor_idx    on public.leads (created_at) where status_aceite = 'sem_corretor';
create index if not exists mensagens_lead_idx        on public.lead_mensagens (lead_id, created_at);
create index if not exists notas_lead_idx            on public.lead_notas (lead_id, created_at desc);
create index if not exists historico_lead_idx        on public.lead_historico (lead_id, created_at desc);
create index if not exists profiles_roleta_idx       on public.profiles (ordem_roleta, id) where role = 'corretor';

-- ---------------------------------------------------------------------
-- 4. FUNÇÕES AUXILIARES
-- ---------------------------------------------------------------------

-- 4.1 É admin?
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and ativo
  );
$$;

-- 4.2 Pode ver este lead? (admin ou corretor dono)
create or replace function public.pode_ver_lead(p_lead_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin() or exists (
    select 1 from public.leads
    where id = p_lead_id and corretor_id = auth.uid()
  );
$$;

-- 4.3 updated_at automático
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated on public.profiles;
create trigger trg_profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_leads_updated on public.leads;
create trigger trg_leads_updated before update on public.leads
  for each row execute function public.set_updated_at();

drop trigger if exists trg_empreendimentos_updated on public.empreendimentos;
create trigger trg_empreendimentos_updated before update on public.empreendimentos
  for each row execute function public.set_updated_at();

drop trigger if exists trg_configuracoes_updated on public.configuracoes;
create trigger trg_configuracoes_updated before update on public.configuracoes
  for each row execute function public.set_updated_at();

-- 4.4 Cria o perfil automaticamente quando um usuário é criado no Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, nome, email, ordem_roleta)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'nome', split_part(new.email, '@', 1)),
    new.email,
    coalesce((select max(ordem_roleta) + 1 from public.profiles), 1)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 4.5 Proteção: corretor não pode mudar dono, aceite, prazo nem roleta
--     direto pela API. Essas mudanças só passam pelas funções abaixo
--     (que ligam a variável app.bypass_protecao) ou pelo service role.
create or replace function public.proteger_campos_lead()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- service role (webhooks/cron) não tem auth.uid(): liberado
  if auth.uid() is null then
    return new;
  end if;

  if coalesce(current_setting('app.bypass_protecao', true), '') = 'on' then
    return new;
  end if;

  if public.is_admin() then
    return new;
  end if;

  if new.corretor_id        is distinct from old.corretor_id
  or new.status_aceite      is distinct from old.status_aceite
  or new.prazo_aceite       is distinct from old.prazo_aceite
  or new.atribuido_em       is distinct from old.atribuido_em
  or new.aceito_em          is distinct from old.aceito_em
  or new.aceito_no_prazo    is distinct from old.aceito_no_prazo
  or new.tentativas_repasse is distinct from old.tentativas_repasse
  or new.telefone           is distinct from old.telefone
  or new.meta_leadgen_id    is distinct from old.meta_leadgen_id then
    raise exception 'Corretor não pode alterar dados de distribuição do lead. Use "Assumir Lead".'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_proteger_campos_lead on public.leads;
create trigger trg_proteger_campos_lead before update on public.leads
  for each row execute function public.proteger_campos_lead();

-- 4.6 Registra mudança de etapa no histórico
create or replace function public.registrar_mudanca_etapa()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.etapa is distinct from old.etapa then
    insert into public.lead_historico (lead_id, tipo, etapa_anterior, etapa_nova, created_by)
    values (new.id, 'mudanca_etapa', old.etapa, new.etapa, auth.uid());
  end if;
  return new;
end;
$$;

drop trigger if exists trg_registrar_mudanca_etapa on public.leads;
create trigger trg_registrar_mudanca_etapa after update of etapa on public.leads
  for each row execute function public.registrar_mudanca_etapa();

-- ---------------------------------------------------------------------
-- 5. ROLETA ROUND-ROBIN (atômica, sem condição de corrida)
-- ---------------------------------------------------------------------
-- Escolhe o próximo corretor ativo e não pausado depois do último sorteado,
-- grava no lead com prazo de aceite e registra no histórico.
--   p_lead_id          lead a distribuir
--   p_excluir_corretor corretor que não deve receber (usado no repasse)
--   p_tipo             'atribuicao' (lead novo) ou 'repasse' (estourou o prazo)
-- Retorna o id do corretor escolhido, ou NULL se não houver corretor disponível.
create or replace function public.atribuir_lead_roleta(
  p_lead_id          uuid,
  p_excluir_corretor uuid default null,
  p_tipo             public.historico_tipo default 'atribuicao'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_config     public.configuracoes%rowtype;
  v_ult_ordem  integer;
  v_ult_id     uuid;
  v_anterior   uuid;
  v_proximo    uuid;
begin
  -- só service role (auth.uid() nulo) ou admin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Apenas o gestor pode redistribuir leads.' using errcode = '42501';
  end if;

  -- trava a configuração para que dois leads simultâneos não caiam no mesmo corretor
  select * into v_config from public.configuracoes where id = 1 for update;

  select corretor_id into v_anterior from public.leads where id = p_lead_id for update;
  if not found then
    raise exception 'Lead % não encontrado', p_lead_id;
  end if;

  v_ult_id := v_config.ultimo_corretor_id;
  select ordem_roleta into v_ult_ordem from public.profiles where id = v_ult_id;

  -- 1) próximo na fila depois do último sorteado
  select p.id into v_proximo
  from public.profiles p
  where p.role = 'corretor' and p.ativo and not p.pausado_roleta
    and (p_excluir_corretor is null or p.id <> p_excluir_corretor)
    and (v_ult_ordem is null or (p.ordem_roleta, p.id) > (v_ult_ordem, v_ult_id))
  order by p.ordem_roleta, p.id
  limit 1;

  -- 2) fim da fila: volta para o começo
  if v_proximo is null then
    select p.id into v_proximo
    from public.profiles p
    where p.role = 'corretor' and p.ativo and not p.pausado_roleta
      and (p_excluir_corretor is null or p.id <> p_excluir_corretor)
    order by p.ordem_roleta, p.id
    limit 1;
  end if;

  -- 3) nenhum corretor disponível
  if v_proximo is null then
    if p_tipo = 'atribuicao' then
      update public.leads
         set status_aceite = 'sem_corretor', corretor_id = null, prazo_aceite = null
       where id = p_lead_id;
    else
      -- repasse sem alternativa: mantém com o atual e renova o prazo
      update public.leads
         set prazo_aceite = now() + make_interval(mins => v_config.tempo_limite_aceite_min),
             tentativas_repasse = tentativas_repasse + 1
       where id = p_lead_id;
    end if;
    return null;
  end if;

  perform set_config('app.bypass_protecao', 'on', true);

  update public.leads
     set corretor_id        = v_proximo,
         status_aceite      = 'pendente',
         atribuido_em       = now(),
         prazo_aceite       = now() + make_interval(mins => v_config.tempo_limite_aceite_min),
         aceito_em          = null,
         aceito_no_prazo    = null,
         tentativas_repasse = case when p_tipo = 'repasse' then tentativas_repasse + 1 else tentativas_repasse end
   where id = p_lead_id;

  update public.configuracoes set ultimo_corretor_id = v_proximo where id = 1;

  insert into public.lead_historico (lead_id, tipo, de_corretor_id, para_corretor_id, detalhes, created_by)
  values (
    p_lead_id, p_tipo, v_anterior, v_proximo,
    jsonb_build_object('tempo_limite_min', v_config.tempo_limite_aceite_min),
    auth.uid()
  );

  return v_proximo;
end;
$$;

-- 5.1 Busca leads com prazo de aceite vencido (usado pelo cron)
create or replace function public.leads_aceite_vencido(p_limite integer default 50)
returns setof public.leads
language sql
stable
security definer
set search_path = public
as $$
  select l.*
  from public.leads l, public.configuracoes c
  where c.id = 1
    and l.status_aceite = 'pendente'
    and l.prazo_aceite < now()
    and l.tentativas_repasse < c.max_repasses
    and l.etapa not in ('aprovado', 'perdido')
  order by l.prazo_aceite
  limit p_limite;
$$;

-- ---------------------------------------------------------------------
-- 6. ASSUMIR ATENDIMENTO (botão "Assumir Lead")
-- ---------------------------------------------------------------------
-- Desliga a IA, marca como aceito, registra se foi dentro do prazo e
-- move de 'novo_lead'/'triagem_ia' para 'em_atendimento'.
create or replace function public.assumir_lead(p_lead_id uuid)
returns public.leads
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lead public.leads;
begin
  select * into v_lead from public.leads where id = p_lead_id for update;
  if not found then
    raise exception 'Lead não encontrado.';
  end if;

  if not (public.is_admin() or v_lead.corretor_id = auth.uid()) then
    raise exception 'Este lead não está com você.' using errcode = '42501';
  end if;

  perform set_config('app.bypass_protecao', 'on', true);

  update public.leads
     set ia_ativa        = false,
         status_aceite   = 'aceito',
         aceito_em       = coalesce(aceito_em, now()),
         aceito_no_prazo = coalesce(aceito_no_prazo, prazo_aceite is null or now() <= prazo_aceite),
         etapa           = case when etapa in ('novo_lead', 'triagem_ia') then 'em_atendimento'::public.etapa_funil else etapa end
   where id = p_lead_id
  returning * into v_lead;

  insert into public.lead_historico (lead_id, tipo, para_corretor_id, detalhes, created_by)
  values (
    p_lead_id, 'aceite', v_lead.corretor_id,
    jsonb_build_object('no_prazo', v_lead.aceito_no_prazo),
    auth.uid()
  );

  return v_lead;
end;
$$;

-- ---------------------------------------------------------------------
-- 7. MÉTRICAS DO DASHBOARD
-- ---------------------------------------------------------------------
-- Ranking dos corretores no período (números agregados, sem dados pessoais
-- dos leads, por isso todos os usuários logados podem ver).
create or replace function public.ranking_corretores(
  p_desde timestamptz default date_trunc('month', now()),
  p_ate   timestamptz default now()
)
returns table (
  corretor_id       uuid,
  nome              text,
  pausado_roleta    boolean,
  total_leads       bigint,
  aceitos           bigint,
  aceitos_no_prazo  bigint,
  em_atendimento    bigint,
  visitas           bigint,
  aprovados         bigint,
  perdidos          bigint,
  taxa_aceite_prazo numeric,
  taxa_conversao    numeric
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id,
    p.nome,
    p.pausado_roleta,
    count(l.id)                                                        as total_leads,
    count(l.id) filter (where l.status_aceite = 'aceito')              as aceitos,
    count(l.id) filter (where l.aceito_no_prazo)                       as aceitos_no_prazo,
    count(l.id) filter (where l.etapa in ('em_atendimento','simulacao_caixa')) as em_atendimento,
    count(l.id) filter (where l.etapa = 'visita_agendada')             as visitas,
    count(l.id) filter (where l.etapa = 'aprovado')                    as aprovados,
    count(l.id) filter (where l.etapa = 'perdido')                     as perdidos,
    round(100.0 * count(l.id) filter (where l.aceito_no_prazo)
          / nullif(count(l.id) filter (where l.status_aceite = 'aceito'), 0), 1) as taxa_aceite_prazo,
    round(100.0 * count(l.id) filter (where l.etapa = 'aprovado')
          / nullif(count(l.id), 0), 1)                                 as taxa_conversao
  from public.profiles p
  left join public.leads l
    on l.corretor_id = p.id
   and l.created_at >= p_desde
   and l.created_at <  p_ate
  where p.role = 'corretor' and p.ativo
    and auth.uid() is not null
  group by p.id, p.nome, p.pausado_roleta, p.ordem_roleta
  order by aprovados desc, aceitos_no_prazo desc, p.ordem_roleta;
$$;

-- Totais gerais do período. Admin vê tudo; corretor vê só os dele.
create or replace function public.metricas_gerais(
  p_desde timestamptz default date_trunc('month', now()),
  p_ate   timestamptz default now()
)
returns table (
  total_leads         bigint,
  leads_hoje          bigint,
  pendentes_aceite    bigint,
  sem_corretor        bigint,
  em_triagem_ia       bigint,
  triagem_concluida   bigint,
  aprovados           bigint,
  perdidos            bigint,
  taxa_aceite_prazo   numeric,
  tempo_medio_aceite_min numeric
)
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select * from public.leads l
    where l.created_at >= p_desde and l.created_at < p_ate
      and auth.uid() is not null
      and (public.is_admin() or l.corretor_id = auth.uid())
  )
  select
    count(*),
    count(*) filter (where created_at >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'),
    count(*) filter (where status_aceite = 'pendente'),
    count(*) filter (where status_aceite = 'sem_corretor'),
    count(*) filter (where etapa = 'triagem_ia'),
    count(*) filter (where triagem_concluida),
    count(*) filter (where etapa = 'aprovado'),
    count(*) filter (where etapa = 'perdido'),
    round(100.0 * count(*) filter (where aceito_no_prazo)
          / nullif(count(*) filter (where status_aceite = 'aceito'), 0), 1),
    round(avg(extract(epoch from (aceito_em - atribuido_em)) / 60.0)
          filter (where aceito_em is not null and atribuido_em is not null)::numeric, 1)
  from base;
$$;

-- ---------------------------------------------------------------------
-- 8. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
alter table public.profiles        enable row level security;
alter table public.configuracoes   enable row level security;
alter table public.empreendimentos enable row level security;
alter table public.leads           enable row level security;
alter table public.lead_mensagens  enable row level security;
alter table public.lead_notas      enable row level security;
alter table public.lead_historico  enable row level security;

-- 8.1 profiles: equipe pequena, todos logados veem os nomes; só admin edita
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated using (true);

drop policy if exists profiles_admin_update on public.profiles;
create policy profiles_admin_update on public.profiles
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists profiles_admin_delete on public.profiles;
create policy profiles_admin_delete on public.profiles
  for delete to authenticated using (public.is_admin());

-- 8.2 configuracoes: todos leem; só admin altera
drop policy if exists config_select on public.configuracoes;
create policy config_select on public.configuracoes
  for select to authenticated using (true);

drop policy if exists config_admin_update on public.configuracoes;
create policy config_admin_update on public.configuracoes
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- 8.3 empreendimentos: todos leem; admin gerencia
drop policy if exists emp_select on public.empreendimentos;
create policy emp_select on public.empreendimentos
  for select to authenticated using (true);

drop policy if exists emp_admin_all on public.empreendimentos;
create policy emp_admin_all on public.empreendimentos
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- 8.4 leads: admin vê tudo; corretor só os dele
drop policy if exists leads_select on public.leads;
create policy leads_select on public.leads
  for select to authenticated
  using (public.is_admin() or corretor_id = auth.uid());

drop policy if exists leads_update on public.leads;
create policy leads_update on public.leads
  for update to authenticated
  using (public.is_admin() or corretor_id = auth.uid())
  with check (public.is_admin() or corretor_id = auth.uid());

drop policy if exists leads_admin_insert on public.leads;
create policy leads_admin_insert on public.leads
  for insert to authenticated with check (public.is_admin());

drop policy if exists leads_admin_delete on public.leads;
create policy leads_admin_delete on public.leads
  for delete to authenticated using (public.is_admin());

-- 8.5 mensagens: quem vê o lead vê as mensagens; corretor pode registrar as dele
drop policy if exists msg_select on public.lead_mensagens;
create policy msg_select on public.lead_mensagens
  for select to authenticated using (public.pode_ver_lead(lead_id));

drop policy if exists msg_insert on public.lead_mensagens;
create policy msg_insert on public.lead_mensagens
  for insert to authenticated
  with check (
    public.pode_ver_lead(lead_id)
    and autor = 'corretor'
    and direcao = 'saida'
    and autor_id = auth.uid()
  );

-- 8.6 notas
drop policy if exists notas_select on public.lead_notas;
create policy notas_select on public.lead_notas
  for select to authenticated using (public.pode_ver_lead(lead_id));

drop policy if exists notas_insert on public.lead_notas;
create policy notas_insert on public.lead_notas
  for insert to authenticated
  with check (public.pode_ver_lead(lead_id) and autor_id = auth.uid());

drop policy if exists notas_delete on public.lead_notas;
create policy notas_delete on public.lead_notas
  for delete to authenticated
  using (autor_id = auth.uid() or public.is_admin());

-- 8.7 histórico: só leitura (gravação pelas funções e triggers)
drop policy if exists hist_select on public.lead_historico;
create policy hist_select on public.lead_historico
  for select to authenticated using (public.pode_ver_lead(lead_id));

-- ---------------------------------------------------------------------
-- 9.0 ACESSO DA API ÀS TABELAS
-- Projetos novos do Supabase podem não liberar tabelas novas para a API
-- automaticamente. A segurança continua garantida pelo RLS acima.
-- ---------------------------------------------------------------------
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on function public.is_admin() to authenticated, service_role;
grant execute on function public.pode_ver_lead(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 9. PERMISSÕES DAS FUNÇÕES
-- ---------------------------------------------------------------------
revoke all on function public.atribuir_lead_roleta(uuid, uuid, public.historico_tipo) from public, anon;
grant execute on function public.atribuir_lead_roleta(uuid, uuid, public.historico_tipo) to authenticated, service_role;

revoke all on function public.leads_aceite_vencido(integer) from public, anon, authenticated;
grant execute on function public.leads_aceite_vencido(integer) to service_role;

revoke all on function public.assumir_lead(uuid) from public, anon;
grant execute on function public.assumir_lead(uuid) to authenticated;

revoke all on function public.ranking_corretores(timestamptz, timestamptz) from public, anon;
grant execute on function public.ranking_corretores(timestamptz, timestamptz) to authenticated;

revoke all on function public.metricas_gerais(timestamptz, timestamptz) from public, anon;
grant execute on function public.metricas_gerais(timestamptz, timestamptz) to authenticated;

-- ---------------------------------------------------------------------
-- 9.1 NOTIFICAÇÕES PUSH
-- ---------------------------------------------------------------------
create table if not exists public.push_inscricoes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz not null default now(),
  ultimo_uso  timestamptz
);

create index if not exists push_inscricoes_user_idx on public.push_inscricoes (user_id);

alter table public.push_inscricoes enable row level security;

-- cada usuário vê e remove só os próprios aparelhos
-- (a gravação é feita pelo servidor do CRM)
drop policy if exists push_select_proprio on public.push_inscricoes;
create policy push_select_proprio on public.push_inscricoes
  for select to authenticated using (user_id = auth.uid());

drop policy if exists push_delete_proprio on public.push_inscricoes;
create policy push_delete_proprio on public.push_inscricoes
  for delete to authenticated using (user_id = auth.uid());

grant select, delete on public.push_inscricoes to authenticated;
grant select, insert, update, delete on public.push_inscricoes to service_role;

-- ---------------------------------------------------------------------
-- 10. REALTIME (funil e conversa atualizam sozinhos na tela)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'leads') then
      alter publication supabase_realtime add table public.leads;
    end if;
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'lead_mensagens') then
      alter publication supabase_realtime add table public.lead_mensagens;
    end if;
  end if;
end $$;

-- =====================================================================
-- PÓS-INSTALAÇÃO (rode depois de criar os 5 usuários em Authentication)
-- Troque os e-mails e telefones pelos reais e rode só este trecho.
-- =====================================================================
-- update public.profiles set role = 'admin', nome = 'Gestor', telefone_whatsapp = '5551900000000'
--  where email = 'gestor@suaimobiliaria.com.br';
--
-- update public.profiles set role = 'corretor', nome = 'Corretor 1', ordem_roleta = 1, telefone_whatsapp = '5551911111111'
--  where email = 'corretor1@suaimobiliaria.com.br';
-- update public.profiles set role = 'corretor', nome = 'Corretor 2', ordem_roleta = 2, telefone_whatsapp = '5551922222222'
--  where email = 'corretor2@suaimobiliaria.com.br';
-- update public.profiles set role = 'corretor', nome = 'Corretor 3', ordem_roleta = 3, telefone_whatsapp = '5551933333333'
--  where email = 'corretor3@suaimobiliaria.com.br';
-- update public.profiles set role = 'corretor', nome = 'Corretor 4', ordem_roleta = 4, telefone_whatsapp = '5551944444444'
--  where email = 'corretor4@suaimobiliaria.com.br';
--
-- Exemplo de empreendimento:
-- insert into public.empreendimentos (nome, cidade, bairro, valor_min, valor_max, faixas_mcmv)
-- values ('Residencial Exemplo', 'Gravataí', 'Centro', 180000, 260000, '{1,2}');


-- =====================================================================
-- Atualização: IA desligada por padrão, visitas, retornos e site
-- (já incluída no schema.sql; pode rodar mais de uma vez sem problema)
-- =====================================================================

-- 1) Lead novo entra com a IA desligada (o sistema liga só se a IA estiver funcionando)
alter table public.leads alter column ia_ativa set default false;

-- 4) Local da visita agendada
alter table public.leads add column if not exists visita_local text;

-- 5) Lembrete de retorno (um por lead)
alter table public.leads add column if not exists retorno_em timestamptz;
alter table public.leads add column if not exists retorno_nota text;
alter table public.leads add column if not exists retorno_avisado_em timestamptz;
create index if not exists leads_retorno_pendente_idx
  on public.leads (retorno_em) where retorno_em is not null and retorno_avisado_em is null;

-- Agenda de visitas: todos os usuários logados veem só cliente, horário, local e corretor
create or replace function public.agenda_visitas(p_de timestamptz, p_ate timestamptz)
returns table (lead_id uuid, cliente text, visita_em timestamptz, local text, corretor text, corretor_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select l.id, l.nome, l.visita_agendada_em, coalesce(nullif(l.visita_local, ''), 'Sala da Prospera'),
         p.nome, l.corretor_id
    from public.leads l
    left join public.profiles p on p.id = l.corretor_id
   where auth.uid() is not null
     and l.visita_agendada_em >= p_de
     and l.visita_agendada_em <  p_ate
     and l.etapa <> 'perdido'
   order by l.visita_agendada_em;
$$;
revoke all on function public.agenda_visitas(timestamptz, timestamptz) from public, anon;
grant execute on function public.agenda_visitas(timestamptz, timestamptz) to authenticated;

-- 7) Empreendimentos no site
alter table public.empreendimentos add column if not exists descricao text;
alter table public.empreendimentos add column if not exists quartos text;
alter table public.empreendimentos add column if not exists destaques text[] not null default '{}';
alter table public.empreendimentos add column if not exists fotos text[] not null default '{}';
alter table public.empreendimentos add column if not exists mostrar_no_site boolean not null default false;

-- Pasta pública para as fotos dos empreendimentos (envio é feito pelo servidor do CRM)
insert into storage.buckets (id, name, public)
values ('empreendimentos', 'empreendimentos', true)
on conflict (id) do nothing;
