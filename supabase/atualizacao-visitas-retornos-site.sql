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
