-- Varios servicios en una misma cita: se suman tiempo y valor. service_id guarda el primero.
create function public.public_slots_many(p_services bigint[], p_date date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_char(t,'HH24:MI') order by t), '[]')
  from (select sum(duration_min)::int d, count(*) n from public.services
        where id = any(p_services) and active and not archived) v,
       lateral private.free_slots(v.d, p_date, null, true) t
  where v.n = cardinality(p_services) and v.n between 1 and 5
$$;

create function public.client_book_many(p_services bigint[], p_start timestamp, p_name text, p_phone text, p_request uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.settings; a public.appointments; cid bigint; n int; dur int; total int; label text;
        ph text := private.phone(p_phone); nm text := trim(regexp_replace(coalesce(p_name,''), '\s+', ' ', 'g'));
begin
  if auth.uid() is null then raise exception 'Inicia sesión de nuevo'; end if;
  if p_request is null then raise exception 'Solicitud no válida'; end if;
  perform pg_advisory_xact_lock(77001);
  select * into a from public.appointments where request_id = p_request;
  if not found then
    if length(nm) < 3 or length(nm) > 80 then raise exception 'Escribe tu nombre completo'; end if;
    if ph !~ '^[0-9]{7,15}$' then raise exception 'Escribe un número de teléfono válido'; end if;
    select count(*), sum(v.duration_min), sum(v.price), string_agg(v.name, ' + ' order by x.pos)
      into n, dur, total, label
      from unnest(p_services) with ordinality x(id, pos)
      join public.services v on v.id = x.id and v.active and not v.archived;
    if n < 1 or n > 5 then raise exception 'Elige entre 1 y 5 servicios'; end if;
    if n <> cardinality(p_services) or n <> (select count(distinct i) from unnest(p_services) i) then
      raise exception 'Uno de los servicios ya no está disponible'; end if;
    select * into s from public.settings;
    if p_start not in (select t from private.free_slots(dur, p_start::date, null, true) t) then
      raise exception 'Ese horario ya no está disponible. Elige otro.'; end if;
    if (select count(*) from public.appointments where source = 'web' and created_at > now() - interval '1 hour') >= 30 then
      raise exception 'Hay muchas reservas en este momento. Escríbenos por WhatsApp.'; end if;
    insert into public.clients(full_name, phone) values (nm, ph) on conflict (phone) do nothing;
    select id into cid from public.clients where phone = ph;
    if (select count(*) from public.appointments where client_id = cid and status in ('pending','confirmed')
        and starts_at > private.local_now()) >= 3 then
      raise exception 'Ya tienes 3 citas por venir. Escríbenos por WhatsApp para agendar más.'; end if;
    insert into public.appointments(client_id, service_id, client_name, service_name, starts_at, ends_at, busy_until, price, source, request_id)
    values (cid, p_services[1], nm, label, p_start, p_start + make_interval(mins => dur),
            p_start + make_interval(mins => dur + s.buffer_min), total, 'web', p_request)
    returning * into a;
    insert into public.client_appointments values (a.id, auth.uid()) on conflict do nothing;
  end if;
  return jsonb_build_object('id', a.id, 'service_name', a.service_name, 'starts_at', a.starts_at,
    'ends_at', a.ends_at, 'price', a.price, 'client_name', a.client_name, 'status', a.status);
end $$;

-- Al reprogramar, las horas libres usan la duración real de la cita.
create or replace function public.admin_slots(p_service bigint, p_date date, p_exclude bigint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare dur int;
begin
  perform private.require_admin();
  select (extract(epoch from ends_at - starts_at)/60)::int into dur
    from public.appointments where id = p_exclude and service_id = p_service;
  if dur is null then select duration_min into dur from public.services where id = p_service; end if;
  return (select coalesce(jsonb_agg(to_char(t,'HH24:MI') order by t), '[]')
          from private.free_slots(dur, p_date, p_exclude, false) t);
end $$;

revoke all on function public.client_book_many(bigint[], timestamp, text, text, uuid) from public, anon;
grant execute on function public.client_book_many(bigint[], timestamp, text, text, uuid) to authenticated;
revoke all on function public.public_slots_many(bigint[], date) from public;
grant execute on function public.public_slots_many(bigint[], date) to anon, authenticated;
