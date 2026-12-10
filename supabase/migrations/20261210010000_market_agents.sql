-- Market agents (Victor, 10 December 2026): people at the market who send in prices. They sign in with email and
-- password only, and they are NOT staff: they live outside user_roles, so private.is_staff() and is_admin() never
-- let them near the catalogue. What they send waits in price_submissions until an admin approves it; only then does
-- it become a price observation. Admins create, deactivate and delete agents from the server with the service role
-- key (the auth user itself); this table holds the access flag the database checks.

create table market_agents (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  name text check (char_length(name) <= 80),
  active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table market_agents enable row level security;
create policy own_agent on market_agents for select using (user_id = (select auth.uid()));
create policy admin_select on market_agents for select using ((select private.is_admin()));
create policy admin_insert on market_agents for insert with check ((select private.is_admin()));
create policy admin_update on market_agents for update using ((select private.is_admin())) with check ((select private.is_admin()));
create policy admin_delete on market_agents for delete using ((select private.is_admin()));

-- True only for an agent whose access is switched on.
create function private.is_agent() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.market_agents where user_id = auth.uid() and active)
$$;
revoke all on function private.is_agent() from public;
grant execute on function private.is_agent() to anon, authenticated;

create table price_submissions (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid references auth.users(id) on delete set null,
  agent_email text not null,
  ingredient_id text not null references ingredients(id),
  area_id text not null references areas(id),
  unit_label text not null,
  price_ngn integer not null check (price_ngn > 0 and price_ngn < 10000000),
  description text check (char_length(description) <= 300),
  market text check (char_length(market) <= 80),
  observed_on date not null default current_date,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  observation_id uuid references price_observations(id),
  created_at timestamptz not null default now()
);
create index price_submissions_status on price_submissions (status, created_at desc);
alter table price_submissions enable row level security;
-- An agent only adds pending rows as themselves, and only for a unit the market list already has.
create policy agent_insert on price_submissions for insert with check (
  (select private.is_agent()) and agent_id = (select auth.uid()) and status = 'pending' and reviewed_by is null
  and exists (select 1 from market_units u where u.ingredient_id = price_submissions.ingredient_id
              and u.area_id = price_submissions.area_id and u.label = price_submissions.unit_label));
create policy agent_select on price_submissions for select using (agent_id = (select auth.uid()));
create policy admin_select on price_submissions for select using ((select private.is_admin()));
create policy admin_update on price_submissions for update using ((select private.is_admin())) with check ((select private.is_admin()));

-- Agents read the lists they pick from. Ingredients and areas are already public; market units are too.

do $$
declare t text;
begin
  foreach t in array array['market_agents', 'price_submissions'] loop
    execute format('create trigger audit after insert or update or delete on %I for each row execute function private.audit()', t);
  end loop;
end $$;
