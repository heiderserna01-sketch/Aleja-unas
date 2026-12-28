-- Usuarios del panel: se crean desde la página con un código de invitación de un solo uso.
create table public.admin_invites (
  email text primary key,
  code_hash bytea not null,
  expires_at timestamptz not null
);
alter table public.admin_invites enable row level security;
revoke all on public.admin_invites from anon, authenticated;

create function public.admin_invite(p_email text) returns text language plpgsql security definer set search_path = '' as $$
declare v_email text := lower(trim(p_email)); v_code text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
begin
  perform private.require_admin();
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Escribe un correo válido'; end if;
  insert into public.admin_invites values (v_email, sha256(convert_to(v_code, 'UTF8')), now() + interval '7 days')
  on conflict (email) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at;
  return v_code;
end $$;

create function public.claim_admin(p_code text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from public.admin_invites i using auth.users u
   where u.id = auth.uid() and i.email = lower(u.email) and i.expires_at > now()
     and i.code_hash = sha256(convert_to(upper(trim(p_code)), 'UTF8'));
  if not found then return false; end if;
  insert into public.admins values (auth.uid()) on conflict do nothing;
  return true;
end $$;

revoke all on function public.admin_invite(text), public.claim_admin(text) from public, anon;
grant execute on function public.admin_invite(text), public.claim_admin(text) to authenticated;
