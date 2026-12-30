-- Eliminar clientes desde el panel. Sin citas se borra; con historial se oculta para no perder los ingresos.
alter table public.clients add column archived boolean not null default false;

create function public.admin_delete_client(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  perform pg_advisory_xact_lock(77001);
  if exists (select 1 from public.appointments where client_id = p_id and status in ('pending','confirmed')
             and starts_at > private.local_now()) then
    raise exception 'Tiene citas por venir. Cancélalas antes de eliminar.'; end if;
  if exists (select 1 from public.appointments where client_id = p_id) then
    update public.clients set archived = true where id = p_id;
  else
    delete from public.clients where id = p_id;
  end if;
end $$;
revoke all on function public.admin_delete_client(bigint) from public, anon;
grant execute on function public.admin_delete_client(bigint) to authenticated;

-- Si vuelve a tener una cita, reaparece en la lista.
create function private.unarchive_client() returns trigger language plpgsql set search_path = '' as $$
begin
  update public.clients set archived = false where id = new.client_id and archived;
  return null;
end $$;
create trigger unarchive_client after insert on public.appointments for each row execute function private.unarchive_client();

create or replace function public.admin_clients(p_search text default '') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q text := '%' || trim(coalesce(p_search,'')) || '%'; nowl timestamp := private.local_now();
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.full_name),'[]') from (
    select c.*,
      (select coalesce(sum(p.amount),0) from public.payments p join public.appointments a on a.id = p.appointment_id
        where a.client_id = c.id and p.voided_at is null) spent,
      (select count(*) from public.appointments a where a.client_id = c.id) visits,
      (select max(starts_at) from public.appointments a where a.client_id = c.id and status = 'completed' and starts_at <= nowl) last_visit
    from public.clients c where not c.archived and (c.full_name ilike q or c.phone ilike q or c.email ilike q)) x);
end $$;

create or replace function public.admin_save_client(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare ph text := private.phone(p->>'phone');
begin
  perform private.require_admin();
  if ph !~ '^[0-9]{7,15}$' then raise exception 'Escribe un teléfono válido'; end if;
  if p->>'id' is null then
    -- si era una persona eliminada, se recupera con su historial
    update public.clients set archived = false, full_name = trim(p->>'full_name'), email = coalesce(p->>'email',''),
      notes = coalesce(p->>'notes','') where phone = ph and archived;
    if found then return; end if;
    insert into public.clients(full_name, phone, email, notes)
    values (trim(p->>'full_name'), ph, coalesce(p->>'email',''), coalesce(p->>'notes',''));
  else
    update public.clients set full_name = trim(p->>'full_name'), phone = ph, email = coalesce(p->>'email',''),
      notes = coalesce(p->>'notes','') where id = (p->>'id')::bigint;
  end if;
exception when unique_violation then raise exception 'Ya existe un cliente con ese teléfono';
end $$;
