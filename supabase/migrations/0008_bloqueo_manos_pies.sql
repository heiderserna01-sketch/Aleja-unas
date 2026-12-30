-- Cada cita reserva la agenda un tiempo mínimo: manos 3 horas, pies 2 horas (ambas: 5 horas).
alter table public.services add column area text not null default 'manos' check (area in ('manos','pies'));
update public.services set area = 'pies' where name ilike '%pedicure%';

alter table public.appointments add column block_min int not null default 0 check (block_min >= 0);

create function private.block_min(p_services bigint[]) returns int language sql stable set search_path = '' as $$
  select coalesce(max(case when area = 'manos' then 180 end), 0) + coalesce(max(case when area = 'pies' then 120 end), 0)
  from public.services where id = any(p_services) $$;

-- Minutos ocupados desde el inicio: el bloqueo, o lo que dure la cita más el descanso si es más.
create function private.busy_len(p_duration int, p_block int) returns int language sql stable set search_path = '' as
$$ select greatest(p_block, p_duration + buffer_min) from public.settings $$;

drop function private.free_slots(int, date, bigint, boolean);
create function private.free_slots(p_duration int, p_block int, p_date date, p_exclude bigint, p_public boolean)
returns setof timestamp language plpgsql stable set search_path = '' as $$
declare s public.settings; h public.business_hours; t timestamp; nowl timestamp := private.local_now();
        busy int := private.busy_len(p_duration, p_block);
begin
  select * into s from public.settings;
  select * into h from public.business_hours where weekday = extract(dow from p_date)::int;
  if not h.is_open then return; end if;
  if p_public and (p_date < nowl::date or p_date > nowl::date + s.max_days_ahead) then return; end if;
  t := p_date + h.open_time;
  while t + make_interval(mins => p_duration) <= p_date + h.close_time loop
    if (not p_public or t >= nowl + make_interval(mins => s.min_notice_min))
       and private.slot_problem(t, t + make_interval(mins => p_duration), t + make_interval(mins => busy), p_exclude) is null
    then return next t; end if;
    t := t + make_interval(mins => s.slot_min);
  end loop;
end $$;

create or replace function public.public_slots(p_service bigint, p_date date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_char(t,'HH24:MI') order by t), '[]')
  from public.services v, lateral private.free_slots(v.duration_min, private.block_min(array[v.id]), p_date, null, true) t
  where v.id = p_service and v.active and not v.archived $$;

create or replace function public.public_slots_many(p_services bigint[], p_date date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_char(t,'HH24:MI') order by t), '[]')
  from (select sum(duration_min)::int d, count(*) n from public.services
        where id = any(p_services) and active and not archived) v,
       lateral private.free_slots(v.d, private.block_min(p_services), p_date, null, true) t
  where v.n = cardinality(p_services) and v.n between 1 and 5
$$;

create or replace function public.public_book(p_service bigint, p_start timestamp, p_name text, p_phone text, p_request uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.services; a public.appointments; cid bigint; blk int;
        ph text := private.phone(p_phone); nm text := trim(regexp_replace(coalesce(p_name,''), '\s+', ' ', 'g'));
begin
  if p_request is null then raise exception 'Solicitud no válida'; end if;
  -- una reserva a la vez: evita dos personas tomando el mismo horario
  perform pg_advisory_xact_lock(77001);
  select * into a from public.appointments where request_id = p_request;
  if not found then
    if length(nm) < 3 or length(nm) > 80 then raise exception 'Escribe tu nombre completo'; end if;
    if ph !~ '^[0-9]{7,15}$' then raise exception 'Escribe un número de teléfono válido'; end if;
    select * into v from public.services where id = p_service and active and not archived;
    if not found then raise exception 'Ese servicio ya no está disponible'; end if;
    blk := private.block_min(array[v.id]);
    if p_start not in (select t from private.free_slots(v.duration_min, blk, p_start::date, null, true) t) then
      raise exception 'Ese horario ya no está disponible. Elige otro.'; end if;
    -- freno contra abusos del formulario público
    if (select count(*) from public.appointments where source = 'web' and created_at > now() - interval '1 hour') >= 30 then
      raise exception 'Hay muchas reservas en este momento. Escríbenos por WhatsApp.'; end if;
    insert into public.clients(full_name, phone) values (nm, ph) on conflict (phone) do nothing;
    select id into cid from public.clients where phone = ph;
    if (select count(*) from public.appointments where client_id = cid and status in ('pending','confirmed')
        and starts_at > private.local_now()) >= 3 then
      raise exception 'Ya tienes 3 citas por venir. Escríbenos por WhatsApp para agendar más.'; end if;
    insert into public.appointments(client_id, service_id, client_name, service_name, starts_at, ends_at, busy_until, block_min, price, source, request_id)
    values (cid, v.id, nm, v.name, p_start, p_start + make_interval(mins => v.duration_min),
            p_start + make_interval(mins => private.busy_len(v.duration_min, blk)), blk, v.price, 'web', p_request)
    returning * into a;
  end if;
  return jsonb_build_object('id', a.id, 'service_name', a.service_name, 'starts_at', a.starts_at,
    'ends_at', a.ends_at, 'price', a.price, 'client_name', a.client_name, 'status', a.status);
end $$;

create or replace function public.client_book_many(p_services bigint[], p_start timestamp, p_name text, p_phone text, p_request uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.appointments; cid bigint; n int; dur int; total int; label text; blk int;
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
    blk := private.block_min(p_services);
    if p_start not in (select t from private.free_slots(dur, blk, p_start::date, null, true) t) then
      raise exception 'Ese horario ya no está disponible. Elige otro.'; end if;
    if (select count(*) from public.appointments where source = 'web' and created_at > now() - interval '1 hour') >= 30 then
      raise exception 'Hay muchas reservas en este momento. Escríbenos por WhatsApp.'; end if;
    insert into public.clients(full_name, phone) values (nm, ph) on conflict (phone) do nothing;
    select id into cid from public.clients where phone = ph;
    if (select count(*) from public.appointments where client_id = cid and status in ('pending','confirmed')
        and starts_at > private.local_now()) >= 3 then
      raise exception 'Ya tienes 3 citas por venir. Escríbenos por WhatsApp para agendar más.'; end if;
    insert into public.appointments(client_id, service_id, client_name, service_name, starts_at, ends_at, busy_until, block_min, price, source, request_id)
    values (cid, p_services[1], nm, label, p_start, p_start + make_interval(mins => dur),
            p_start + make_interval(mins => private.busy_len(dur, blk)), blk, total, 'web', p_request)
    returning * into a;
    insert into public.client_appointments values (a.id, auth.uid()) on conflict do nothing;
  end if;
  return jsonb_build_object('id', a.id, 'service_name', a.service_name, 'starts_at', a.starts_at,
    'ends_at', a.ends_at, 'price', a.price, 'client_name', a.client_name, 'status', a.status);
end $$;

create or replace function public.admin_slots(p_service bigint, p_date date, p_exclude bigint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare dur int; blk int;
begin
  perform private.require_admin();
  select (extract(epoch from ends_at - starts_at)/60)::int, block_min into dur, blk
    from public.appointments where id = p_exclude and service_id = p_service;
  if dur is null then
    select duration_min into dur from public.services where id = p_service;
    blk := private.block_min(array[p_service]);
  end if;
  return (select coalesce(jsonb_agg(to_char(t,'HH24:MI') order by t), '[]')
          from private.free_slots(dur, blk, p_date, p_exclude, false) t);
end $$;

create or replace function public.admin_save_appointment(p jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare old public.appointments; v public.services; cid bigint; aid bigint := (p->>'id')::bigint;
        st timestamp := (p->>'starts_at')::timestamp; dur int; en timestamp; busy timestamp; blk int; pr int; disc int;
        ph text := private.phone(p->>'phone'); nm text := trim(p->>'client_name'); why text; moved boolean;
begin
  perform private.require_admin();
  perform pg_advisory_xact_lock(77001);
  select * into v from public.services where id = (p->>'service_id')::bigint;
  if not found then raise exception 'Elige un servicio'; end if;
  if length(coalesce(nm,'')) < 2 then raise exception 'Escribe el nombre del cliente'; end if;
  if ph !~ '^[0-9]{7,15}$' then raise exception 'Escribe un teléfono válido'; end if;
  if st is null then raise exception 'Elige fecha y hora'; end if;
  if aid is not null then
    select * into old from public.appointments where id = aid for update;
    if not found then raise exception 'La cita no existe'; end if;
  end if;
  -- duración: la indicada, la que ya tenía la cita, o la del servicio
  dur := coalesce((p->>'duration_min')::int,
                  case when old.service_id = v.id then (extract(epoch from old.ends_at - old.starts_at)/60)::int end,
                  v.duration_min);
  blk := case when old.service_id = v.id then old.block_min else private.block_min(array[v.id]) end;
  pr := coalesce((p->>'price')::int, v.price);
  disc := coalesce((p->>'discount')::int, 0);
  en := st + make_interval(mins => dur);
  busy := st + make_interval(mins => private.busy_len(dur, blk));
  moved := aid is null or st <> old.starts_at or en <> old.ends_at or v.id <> old.service_id or old.status = 'cancelled';
  if moved and coalesce(old.status,'') <> 'cancelled' then
    why := private.slot_problem(st, en, busy, aid);
    if why is not null then raise exception '%', why; end if;
  end if;
  if aid is not null and pr - disc < private.paid(aid) then
    raise exception 'El total no puede ser menor que lo ya pagado'; end if;
  insert into public.clients(full_name, phone) values (nm, ph) on conflict (phone) do nothing;
  select id into cid from public.clients where phone = ph;
  if aid is null then
    insert into public.appointments(client_id, service_id, client_name, service_name, starts_at, ends_at, busy_until, block_min, price, discount, notes, status)
    values (cid, v.id, nm, v.name, st, en, busy, blk, pr, disc, coalesce(p->>'notes',''), coalesce(p->>'status','confirmed'))
    returning id into aid;
  else
    update public.appointments set client_id = cid, service_id = v.id, client_name = nm,
      service_name = case when v.id = old.service_id then old.service_name else v.name end,
      starts_at = st, ends_at = en, busy_until = case when moved then busy else old.busy_until end, block_min = blk,
      price = pr, discount = disc, notes = coalesce(p->>'notes',''),
      reminder_sent_at = case when st = old.starts_at then old.reminder_sent_at end
    where id = aid;
  end if;
  return aid;
end $$;

create or replace function public.admin_save_service(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if length(coalesce(p->>'photo','')) > 400000 then raise exception 'La foto es demasiado grande'; end if;
  if p->>'id' is null then
    insert into public.services(name, description, price, duration_min, active, photo, area)
    values (trim(p->>'name'), coalesce(p->>'description',''), (p->>'price')::int, (p->>'duration_min')::int,
            coalesce((p->>'active')::boolean, true), p->>'photo', coalesce(p->>'area', 'manos'));
  else
    update public.services set name = trim(p->>'name'), description = coalesce(p->>'description',''),
      price = (p->>'price')::int, duration_min = (p->>'duration_min')::int,
      active = coalesce((p->>'active')::boolean, true), photo = p->>'photo', area = coalesce(p->>'area', area)
    where id = (p->>'id')::bigint;
  end if;
end $$;

-- Citas ya agendadas: se les aplica el bloqueo si no choca con otra.
update public.appointments a set block_min =
    (case when a.service_name ~* '(^| \+ )(?!pedicure)' then 180 else 0 end)
  + (case when a.service_name ~* 'pedicure' then 120 else 0 end)
where a.status <> 'cancelled' and a.starts_at > private.local_now();

update public.appointments a set busy_until = a.starts_at + make_interval(mins =>
    private.busy_len((extract(epoch from a.ends_at - a.starts_at)/60)::int, a.block_min))
where a.status <> 'cancelled' and a.starts_at > private.local_now()
  and not exists (select 1 from public.appointments b where b.id <> a.id and b.status <> 'cancelled'
    and b.starts_at >= a.starts_at and b.starts_at < a.starts_at + make_interval(mins => a.block_min));
