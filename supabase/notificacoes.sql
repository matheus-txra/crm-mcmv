-- =====================================================================
-- CRM Prospera — Notificações push (celular e computador)
-- Rode no Supabase: SQL Editor > New query > cole tudo > Run
-- Pode rodar mais de uma vez sem problema.
-- =====================================================================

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
