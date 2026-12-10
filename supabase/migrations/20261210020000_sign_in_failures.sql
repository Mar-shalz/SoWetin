-- Admin sign-in with email and authenticator code only (Victor, 10 December 2026). The code is the only secret, so
-- wrong codes are counted here and an email locks after a few in a short window. Server-only: RLS on, no policies,
-- so only the service role (used by the sign-in action) reads or writes it.
create table sign_in_failures (
  id bigint generated always as identity primary key,
  email text not null,
  at timestamptz not null default now()
);
create index sign_in_failures_email_at on sign_in_failures (email, at desc);
alter table sign_in_failures enable row level security;

-- The staff account for an email, or nothing. Checked before the server opens any session, so an unknown email
-- never reaches Supabase Auth (which could create an account for it). Service role only.
create or replace function staff_id_by_email(p_email text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  return (select u.id from auth.users u join public.user_roles r on r.user_id = u.id where lower(u.email) = lower(p_email) limit 1);
end
$$;
revoke all on function staff_id_by_email(text) from public, anon, authenticated;
do $$ begin
  if exists (select from pg_roles where rolname = 'service_role') then grant execute on function staff_id_by_email(text) to service_role; end if;
end $$;
