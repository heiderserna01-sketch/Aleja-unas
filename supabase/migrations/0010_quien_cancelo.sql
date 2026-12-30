-- Guarda quién canceló cada cita: el nombre del usuario con la sesión iniciada y si es del spa o clienta.
alter table public.appointments add column cancelled_by text;

-- Nombre de la cuenta; si no tiene, el de su ficha de admin o su correo.
create function private.who(p_user uuid) returns text language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(trim(u.raw_user_meta_data->>'name'), ''), u.email)
    || case when exists (select 1 from public.admins a where a.user_id = u.id) then ' (spa)' else ' (clienta)' end
  from auth.users u where u.id = p_user $$;

create function private.set_cancelled_by() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    new.cancelled_by := private.who(auth.uid());
  elsif new.status <> 'cancelled' then
    new.cancelled_by := null;
  end if;
  return new;
end $$;
create trigger set_cancelled_by before update of status on public.appointments for each row execute function private.set_cancelled_by();

-- Nombre de la administradora que no tiene uno guardado.
update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || '{"name":"Aleja"}'::jsonb
where id in (select user_id from public.admins) and nullif(trim(raw_user_meta_data->>'name'), '') is null;

-- Las ya canceladas: se toma del registro de cambios.
update public.appointments a set cancelled_by = private.who(l.user_id)
from (select distinct on (entity_id) entity_id, user_id from public.audit_log
      where entity = 'appointments' and after->>'status' = 'cancelled' and before->>'status' <> 'cancelled' order by entity_id, id desc) l
where a.id = l.entity_id and a.status = 'cancelled' and l.user_id is not null;
