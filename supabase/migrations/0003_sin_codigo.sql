-- Sin código: un administrador autoriza un correo y quien se registre con él, antes de 24 horas, entra al panel.
drop function public.claim_admin(text);
drop function public.admin_invite(text);
delete from public.admin_invites;
alter table public.admin_invites drop column code_hash;

create function public.admin_invite(p_email text) returns void language plpgsql security definer set search_path = '' as $$
declare v_email text := lower(trim(p_email));
begin
  perform private.require_admin();
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Escribe un correo válido'; end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then raise exception 'Ese correo ya tiene un usuario'; end if;
  insert into public.admin_invites values (v_email, now() + interval '24 hours')
  on conflict (email) do update set expires_at = excluded.expires_at;
end $$;

create function public.claim_admin() returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from public.admin_invites i using auth.users u
   where u.id = auth.uid() and i.email = lower(u.email) and i.expires_at > now();
  if not found then return false; end if;
  insert into public.admins values (auth.uid()) on conflict do nothing;
  return true;
end $$;

revoke all on function public.admin_invite(text), public.claim_admin() from public, anon;
grant execute on function public.admin_invite(text), public.claim_admin() to authenticated;
