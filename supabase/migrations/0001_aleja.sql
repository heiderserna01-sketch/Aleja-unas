-- Aleja Uñas: esquema, reglas de negocio y seguridad.
-- Las tablas tienen RLS sin políticas y sin permisos: solo se accede por las funciones de abajo.

create table public.admins (user_id uuid primary key references auth.users(id) on delete cascade);

create table public.settings (
  id int primary key default 1 check (id = 1),
  name text not null default 'Aleja Uñas',
  whatsapp text not null default '',
  address text not null default '',
  timezone text not null default 'America/Bogota',
  slot_min int not null default 15 check (slot_min between 5 and 120),
  buffer_min int not null default 10 check (buffer_min between 0 and 120),
  min_notice_min int not null default 60 check (min_notice_min >= 0),
  max_days_ahead int not null default 60 check (max_days_ahead between 1 and 365),
  reminder_hours int not null default 24 check (reminder_hours between 1 and 168)
);
insert into public.settings default values;

create table public.business_hours (
  weekday int primary key check (weekday between 0 and 6), -- 0 = domingo
  is_open boolean not null,
  open_time time not null,
  close_time time not null,
  break_start time,
  break_end time,
  check (close_time > open_time),
  check ((break_start is null) = (break_end is null)),
  check (break_end > break_start)
);
insert into public.business_hours
select d, d <> 0, time '09:00', time '19:00', time '13:00', time '14:00' from generate_series(0,6) d;

create table public.blocks (
  id bigint generated always as identity primary key,
  starts_at timestamp not null,
  ends_at timestamp not null,
  reason text not null default '',
  check (ends_at > starts_at)
);

create table public.services (
  id bigint generated always as identity primary key,
  name text not null check (length(trim(name)) > 0),
  description text not null default '',
  price int not null check (price >= 0),
  duration_min int not null check (duration_min between 5 and 600),
  active boolean not null default true,
  archived boolean not null default false,
  photo text,
  created_at timestamptz not null default now()
);
insert into public.services (name, description, price, duration_min) values
 ('Manicure tradicional','Limpieza, cutícula, forma y esmaltado tradicional.',20000,45),
 ('Manicure semipermanente','Esmalte semipermanente con brillo de larga duración.',35000,60),
 ('Uñas en acrílico','Extensión o recubrimiento en acrílico con la forma que prefieras.',90000,150),
 ('Uñas en polygel','Extensión ligera y resistente en polygel.',85000,135),
 ('Uñas en gel','Extensión o refuerzo en gel.',80000,120),
 ('Pedicure','Exfoliación, cutícula y esmaltado tradicional.',28000,60),
 ('Pedicure semipermanente','Pedicure con esmalte semipermanente.',42000,75),
 ('Retiro de producto','Retiro cuidadoso de acrílico, gel o semipermanente.',15000,30),
 ('Decoración de uñas','Detalles, piedras o efectos sobre tu esmaltado.',10000,20),
 ('Nail art personalizado','Diseño a tu medida, dibujado a mano.',25000,45),
 ('Mantenimiento de uñas','Relleno y retoque de uñas esculpidas.',60000,105);

create table public.clients (
  id bigint generated always as identity primary key,
  full_name text not null check (length(trim(full_name)) > 1),
  phone text not null unique check (phone ~ '^[0-9]{7,15}$'),
  email text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table public.appointments (
  id bigint generated always as identity primary key,
  client_id bigint not null references public.clients(id),
  service_id bigint not null references public.services(id),
  client_name text not null,
  service_name text not null,
  starts_at timestamp not null,
  ends_at timestamp not null,
  busy_until timestamp not null, -- fin + tiempo entre servicios
  price int not null check (price >= 0),
  discount int not null default 0 check (discount >= 0),
  status text not null default 'pending' check (status in ('pending','confirmed','completed','cancelled')),
  notes text not null default '',
  source text not null default 'admin' check (source in ('web','admin')),
  request_id uuid unique,
  reminder_sent_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at and busy_until >= ends_at),
  check (discount <= price),
  constraint sin_cruces exclude using gist (tsrange(starts_at, busy_until) with &&) where (status <> 'cancelled')
);
create index on public.appointments (starts_at);
create index on public.appointments (client_id);
create index on public.appointments (service_id);

create table public.payments (
  id bigint generated always as identity primary key,
  appointment_id bigint not null references public.appointments(id),
  amount int not null check (amount > 0),
  method text not null check (method in ('cash','transfer','card','other')),
  note text not null default '',
  paid_at timestamptz not null default now(),
  request_id uuid not null unique, -- evita pagos duplicados
  voided_at timestamptz,
  void_reason text
);
create index on public.payments (appointment_id);
create index on public.payments (paid_at);

create table public.notifications (
  id bigint generated always as identity primary key,
  kind text not null,
  appointment_id bigint references public.appointments(id),
  message text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.notifications (appointment_id);

create table public.audit_log (
  id bigint generated always as identity primary key,
  entity text not null,
  entity_id bigint,
  action text not null,
  before jsonb,
  after jsonb,
  user_id uuid,
  at timestamptz not null default now()
);
create index on public.audit_log (entity, entity_id);

do $$ declare t text; begin
  foreach t in array array['admins','settings','business_hours','blocks','services','clients','appointments','payments','notifications','audit_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create function private.audit() returns trigger language plpgsql set search_path = '' as $$
declare o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) - 'photo' end;
        n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) - 'photo' end;
begin
  insert into public.audit_log(entity, entity_id, action, before, after, user_id)
  values (tg_table_name, coalesce(n->>'id', o->>'id')::bigint, tg_op, o, n, auth.uid());
  return null;
end $$;
create trigger audit after insert or update or delete on public.appointments for each row execute function private.audit();
create trigger audit after insert or update or delete on public.payments for each row execute function private.audit();
create trigger audit after insert or update or delete on public.services for each row execute function private.audit();
create trigger audit after insert or update or delete on public.clients for each row execute function private.audit();

create function private.notify() returns trigger language plpgsql set search_path = '' as $$
declare k text; label text;
begin
  if tg_op = 'INSERT' then
    if new.source = 'web' then k := 'nueva'; label := 'Nueva reserva'; end if;
  elsif new.status <> old.status and new.status = 'confirmed' then k := 'confirmada'; label := 'Cita confirmada';
  elsif new.status <> old.status and new.status = 'cancelled' then k := 'cancelada'; label := 'Cita cancelada';
  elsif new.starts_at <> old.starts_at then k := 'cambio'; label := 'Cambio de horario';
  end if;
  if k is not null then
    insert into public.notifications(kind, appointment_id, message)
    values (k, new.id, format('%s: %s, %s, %s', label, new.client_name, new.service_name, to_char(new.starts_at,'DD/MM HH12:MI AM')));
  end if;
  return null;
end $$;
create trigger notify after insert or update on public.appointments for each row execute function private.notify();

create function private.local_now() returns timestamp language sql stable set search_path = '' as
$$ select now() at time zone (select timezone from public.settings) $$;

-- Devuelve el motivo por el que un horario no sirve, o null si está libre.
create function private.slot_problem(p_start timestamp, p_end timestamp, p_busy timestamp, p_exclude bigint)
returns text language plpgsql stable set search_path = '' as $$
declare h public.business_hours;
begin
  select * into h from public.business_hours where weekday = extract(dow from p_start)::int;
  if not h.is_open then return 'Ese día no hay atención'; end if;
  if p_start::date <> p_end::date or p_start::time < h.open_time or p_end::time > h.close_time then
    return 'La cita queda fuera del horario de atención'; end if;
  if h.break_start is not null and p_start::time < h.break_end and p_end::time > h.break_start then
    return 'La cita se cruza con el descanso'; end if;
  if exists (select 1 from public.blocks b where p_start < b.ends_at and p_end > b.starts_at) then
    return 'Ese horario está bloqueado'; end if;
  if exists (select 1 from public.appointments a where a.status <> 'cancelled' and a.id is distinct from p_exclude
             and p_start < a.busy_until and p_busy > a.starts_at) then
    return 'Ese horario ya está ocupado'; end if;
  return null;
end $$;

create function private.free_slots(p_duration int, p_date date, p_exclude bigint, p_public boolean)
returns setof timestamp language plpgsql stable set search_path = '' as $$
declare s public.settings; h public.business_hours; t timestamp; nowl timestamp := private.local_now();
begin
  select * into s from public.settings;
  select * into h from public.business_hours where weekday = extract(dow from p_date)::int;
  if not h.is_open then return; end if;
  if p_public and (p_date < nowl::date or p_date > nowl::date + s.max_days_ahead) then return; end if;
  t := p_date + h.open_time;
  while t + make_interval(mins => p_duration) <= p_date + h.close_time loop
    if (not p_public or t >= nowl + make_interval(mins => s.min_notice_min))
       and private.slot_problem(t, t + make_interval(mins => p_duration), t + make_interval(mins => p_duration + s.buffer_min), p_exclude) is null
    then return next t; end if;
    t := t + make_interval(mins => s.slot_min);
  end loop;
end $$;

create function private.require_admin() returns void language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.admins where user_id = auth.uid()) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
end $$;

create function private.phone(p text) returns text language sql immutable set search_path = '' as $$
  -- solo dígitos; quita el indicativo 57 de un celular colombiano
  select case when d ~ '^573[0-9]{9}$' then substr(d,3) else d end
  from (select regexp_replace(coalesce(p,''), '[^0-9]', '', 'g') d) x $$;

create function private.paid(p_id bigint) returns int language sql stable set search_path = '' as
$$ select coalesce(sum(amount),0)::int from public.payments where appointment_id = p_id and voided_at is null $$;

create function private.appt_json(a public.appointments) returns jsonb language sql stable set search_path = '' as $$
  select to_jsonb(a) - 'request_id' || jsonb_build_object(
    'phone', c.phone, 'paid', private.paid(a.id),
    'duration_min', (extract(epoch from a.ends_at - a.starts_at)/60)::int)
  from public.clients c where c.id = a.client_id $$;

------------------------------------------------------------------ PÚBLICO
create function public.public_config() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', s.name, 'whatsapp', s.whatsapp, 'address', s.address,
    'today', private.local_now()::date, 'max_days_ahead', s.max_days_ahead,
    'open_days', (select jsonb_agg(weekday) from public.business_hours where is_open),
    'services', (select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,'description',v.description,
                  'price',v.price,'duration_min',v.duration_min,'photo',v.photo) order by v.id),'[]')
                 from public.services v where v.active and not v.archived))
  from public.settings s $$;

create function public.public_slots(p_service bigint, p_date date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_char(t,'HH24:MI') order by t), '[]')
  from public.services v, lateral private.free_slots(v.duration_min, p_date, null, true) t
  where v.id = p_service and v.active and not v.archived $$;

create function public.public_book(p_service bigint, p_start timestamp, p_name text, p_phone text, p_request uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.services; s public.settings; a public.appointments; cid bigint;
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
    select * into s from public.settings;
    if p_start not in (select t from private.free_slots(v.duration_min, p_start::date, null, true) t) then
      raise exception 'Ese horario ya no está disponible. Elige otro.'; end if;
    -- freno contra abusos del formulario público
    if (select count(*) from public.appointments where source = 'web' and created_at > now() - interval '1 hour') >= 30 then
      raise exception 'Hay muchas reservas en este momento. Escríbenos por WhatsApp.'; end if;
    insert into public.clients(full_name, phone) values (nm, ph) on conflict (phone) do nothing;
    select id into cid from public.clients where phone = ph;
    if (select count(*) from public.appointments where client_id = cid and status in ('pending','confirmed')
        and starts_at > private.local_now()) >= 3 then
      raise exception 'Ya tienes 3 citas por venir. Escríbenos por WhatsApp para agendar más.'; end if;
    insert into public.appointments(client_id, service_id, client_name, service_name, starts_at, ends_at, busy_until, price, source, request_id)
    values (cid, v.id, nm, v.name, p_start, p_start + make_interval(mins => v.duration_min),
            p_start + make_interval(mins => v.duration_min + s.buffer_min), v.price, 'web', p_request)
    returning * into a;
  end if;
  return jsonb_build_object('id', a.id, 'service_name', a.service_name, 'starts_at', a.starts_at,
    'ends_at', a.ends_at, 'price', a.price, 'client_name', a.client_name, 'status', a.status);
end $$;

------------------------------------------------------------------ ADMINISTRACIÓN
create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.admins where user_id = auth.uid()) $$;

create function public.admin_appointments(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(private.appt_json(a) order by a.starts_at), '[]')
          from public.appointments a where a.starts_at >= p_from and a.starts_at < p_to + 1);
end $$;

create function public.admin_slots(p_service bigint, p_date date, p_exclude bigint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(to_char(t,'HH24:MI') order by t), '[]')
          from public.services v, lateral private.free_slots(v.duration_min, p_date, p_exclude, false) t where v.id = p_service);
end $$;

create function public.admin_save_appointment(p jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare old public.appointments; v public.services; s public.settings; cid bigint; aid bigint := (p->>'id')::bigint;
        st timestamp := (p->>'starts_at')::timestamp; dur int; en timestamp; busy timestamp; pr int; disc int;
        ph text := private.phone(p->>'phone'); nm text := trim(p->>'client_name'); why text; moved boolean;
begin
  perform private.require_admin();
  perform pg_advisory_xact_lock(77001);
  select * into s from public.settings;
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
  pr := coalesce((p->>'price')::int, v.price);
  disc := coalesce((p->>'discount')::int, 0);
  en := st + make_interval(mins => dur);
  busy := en + make_interval(mins => s.buffer_min);
  moved := aid is null or st <> old.starts_at or en <> old.ends_at or old.status = 'cancelled';
  if moved and coalesce(old.status,'') <> 'cancelled' then
    why := private.slot_problem(st, en, busy, aid);
    if why is not null then raise exception '%', why; end if;
  end if;
  if aid is not null and pr - disc < private.paid(aid) then
    raise exception 'El total no puede ser menor que lo ya pagado'; end if;
  insert into public.clients(full_name, phone) values (nm, ph) on conflict (phone) do nothing;
  select id into cid from public.clients where phone = ph;
  if aid is null then
    insert into public.appointments(client_id, service_id, client_name, service_name, starts_at, ends_at, busy_until, price, discount, notes, status)
    values (cid, v.id, nm, v.name, st, en, busy, pr, disc, coalesce(p->>'notes',''), coalesce(p->>'status','confirmed'))
    returning id into aid;
  else
    update public.appointments set client_id = cid, service_id = v.id, client_name = nm,
      service_name = case when v.id = old.service_id then old.service_name else v.name end,
      starts_at = st, ends_at = en, busy_until = case when moved then busy else old.busy_until end,
      price = pr, discount = disc, notes = coalesce(p->>'notes',''),
      reminder_sent_at = case when st = old.starts_at then old.reminder_sent_at end
    where id = aid;
  end if;
  return aid;
end $$;

create function public.admin_set_status(p_id bigint, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.appointments; why text;
begin
  perform private.require_admin();
  perform pg_advisory_xact_lock(77001);
  select * into a from public.appointments where id = p_id for update;
  if not found then raise exception 'La cita no existe'; end if;
  if a.status = 'cancelled' and p_status <> 'cancelled' then
    why := private.slot_problem(a.starts_at, a.ends_at, a.busy_until, a.id);
    if why is not null then raise exception 'No se puede reactivar: %', why; end if;
  end if;
  update public.appointments set status = p_status where id = p_id;
end $$;

create function public.admin_history(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'changes', (select coalesce(jsonb_agg(jsonb_build_object('at',at,'action',action,'before',before,'after',after) order by id desc),'[]')
                from public.audit_log where entity = 'appointments' and entity_id = p_id),
    'payments', (select coalesce(jsonb_agg(to_jsonb(p) - 'request_id' order by p.id),'[]') from public.payments p where appointment_id = p_id));
end $$;

create function public.admin_add_payment(p_appointment bigint, p_amount int, p_method text, p_note text, p_request uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.appointments;
begin
  perform private.require_admin();
  select * into a from public.appointments where id = p_appointment for update;
  if not found then raise exception 'La cita no existe'; end if;
  if exists (select 1 from public.payments where request_id = p_request) then return; end if;
  if a.status = 'cancelled' then raise exception 'No se registran pagos en citas canceladas'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'El valor debe ser mayor que cero'; end if;
  if p_amount > a.price - a.discount - private.paid(a.id) then raise exception 'El pago supera el saldo pendiente'; end if;
  insert into public.payments(appointment_id, amount, method, note, request_id)
  values (p_appointment, p_amount, p_method, coalesce(p_note,''), p_request);
end $$;

create function public.admin_void_payment(p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if length(trim(coalesce(p_reason,''))) < 3 then raise exception 'Escribe el motivo de la anulación'; end if;
  update public.payments set voided_at = now(), void_reason = trim(p_reason) where id = p_id and voided_at is null;
end $$;

-- Todas las cifras de un periodo. Los ingresos salen SOLO de pagos recibidos y no anulados.
create function public.admin_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare tz text; r jsonb;
begin
  perform private.require_admin();
  if p_to < p_from or p_to - p_from > 3660 then raise exception 'Rango de fechas no válido'; end if;
  select timezone into tz from public.settings;
  with pay as (
    select p.*, (p.paid_at at time zone tz)::date d, a.service_name, a.client_name
    from public.payments p join public.appointments a on a.id = p.appointment_id
    where p.voided_at is null and (p.paid_at at time zone tz)::date between p_from and p_to),
  ap as (select * from public.appointments where starts_at >= p_from and starts_at < p_to + 1),
  who as (select client_id, (select min(x.starts_at) from public.appointments x
            where x.client_id = ap.client_id and x.status <> 'cancelled') first_at
          from ap where status <> 'cancelled' group by client_id)
  select jsonb_build_object(
    'income', (select coalesce(sum(amount),0) from pay),
    'discounts', (select coalesce(sum(discount),0) from ap where status <> 'cancelled'),
    'pending', (select coalesce(sum(price - discount - private.paid(id)),0) from ap where status <> 'cancelled'),
    'total', (select count(*) from ap),
    'status', (select coalesce(jsonb_object_agg(status, n),'{}') from (select status, count(*) n from ap group by status) x),
    'avg_ticket', (select coalesce(round(sum(amount)::numeric / nullif(count(distinct appointment_id),0)),0) from pay),
    'new_clients', (select count(*) from who where first_at >= p_from),
    'returning_clients', (select count(*) from who where first_at < p_from),
    'by_day', (select jsonb_agg(jsonb_build_object('date', d::date,
                 'income', (select coalesce(sum(amount),0) from pay where pay.d = g.d::date),
                 'count', (select count(*) from ap where starts_at::date = g.d::date and status <> 'cancelled')) order by d)
               from generate_series(p_from, p_to, interval '1 day') g(d)),
    'by_service', (select coalesce(jsonb_agg(to_jsonb(x) order by x.count desc, x.income desc),'[]') from (
        select n.name, (select count(*) from ap where ap.service_name = n.name and status <> 'cancelled') count,
               (select coalesce(sum(amount),0) from pay where pay.service_name = n.name) income
        from (select service_name name from ap where status <> 'cancelled' union select service_name from pay) n) x),
    'by_method', (select coalesce(jsonb_object_agg(method, n),'{}') from (select method, sum(amount) n from pay group by method) x),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'paid_at',paid_at,'date',d,'client_name',client_name,
                   'service_name',service_name,'method',method,'amount',amount) order by paid_at desc),'[]') from pay)
  ) into r;
  return r;
end $$;

create function public.admin_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare tz text; td date;
begin
  perform private.require_admin();
  select timezone into tz from public.settings;
  td := private.local_now()::date;
  return (select jsonb_build_object('date', td,
    'today', coalesce(sum(amount) filter (where d = td),0),
    'week', coalesce(sum(amount) filter (where d >= date_trunc('week', td)::date and d <= td),0),
    'month', coalesce(sum(amount) filter (where d >= date_trunc('month', td)::date and d <= td),0),
    'all_time', coalesce(sum(amount),0),
    'free_today', (select count(*) from private.free_slots(60, td, null, true)),
    'upcoming', (select coalesce(jsonb_agg(private.appt_json(a) order by a.starts_at),'[]') from (
        select * from public.appointments where status in ('pending','confirmed') and starts_at >= private.local_now()
        order by starts_at limit 8) a))
    from (select amount, (paid_at at time zone tz)::date d from public.payments where voided_at is null) p);
end $$;

create function public.admin_pending() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(private.appt_json(a) order by a.starts_at),'[]') from public.appointments a
          where a.status <> 'cancelled' and a.price - a.discount > private.paid(a.id));
end $$;

create function public.admin_clients(p_search text default '') returns jsonb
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
    from public.clients c where c.full_name ilike q or c.phone ilike q or c.email ilike q) x);
end $$;

create function public.admin_client_history(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(private.appt_json(a) order by a.starts_at desc),'[]') from public.appointments a where client_id = p_id);
end $$;

create function public.admin_save_client(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare ph text := private.phone(p->>'phone');
begin
  perform private.require_admin();
  if ph !~ '^[0-9]{7,15}$' then raise exception 'Escribe un teléfono válido'; end if;
  if p->>'id' is null then
    insert into public.clients(full_name, phone, email, notes)
    values (trim(p->>'full_name'), ph, coalesce(p->>'email',''), coalesce(p->>'notes',''));
  else
    update public.clients set full_name = trim(p->>'full_name'), phone = ph, email = coalesce(p->>'email',''),
      notes = coalesce(p->>'notes','') where id = (p->>'id')::bigint;
  end if;
exception when unique_violation then raise exception 'Ya existe un cliente con ese teléfono';
end $$;

create function public.admin_services() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(to_jsonb(s) order by s.id),'[]') from public.services s where not archived);
end $$;

create function public.admin_save_service(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if length(coalesce(p->>'photo','')) > 400000 then raise exception 'La foto es demasiado grande'; end if;
  if p->>'id' is null then
    insert into public.services(name, description, price, duration_min, active, photo)
    values (trim(p->>'name'), coalesce(p->>'description',''), (p->>'price')::int, (p->>'duration_min')::int,
            coalesce((p->>'active')::boolean, true), p->>'photo');
  else
    update public.services set name = trim(p->>'name'), description = coalesce(p->>'description',''),
      price = (p->>'price')::int, duration_min = (p->>'duration_min')::int,
      active = coalesce((p->>'active')::boolean, true), photo = p->>'photo' where id = (p->>'id')::bigint;
  end if;
end $$;

-- Si el servicio tiene citas, se archiva para no perder el historial.
create function public.admin_delete_service(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if exists (select 1 from public.appointments where service_id = p_id) then
    update public.services set archived = true, active = false where id = p_id;
  else
    delete from public.services where id = p_id;
  end if;
end $$;

create function public.admin_config() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'settings', (select to_jsonb(s) from public.settings s),
    'hours', (select jsonb_agg(to_jsonb(h) order by weekday) from public.business_hours h),
    'blocks', (select coalesce(jsonb_agg(to_jsonb(b) order by starts_at),'[]') from public.blocks b where ends_at >= private.local_now()));
end $$;

create function public.admin_save_config(p_settings jsonb, p_hours jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.settings set name = trim(p_settings->>'name'), whatsapp = private.phone(p_settings->>'whatsapp'),
    address = coalesce(p_settings->>'address',''), slot_min = (p_settings->>'slot_min')::int,
    buffer_min = (p_settings->>'buffer_min')::int, min_notice_min = (p_settings->>'min_notice_min')::int,
    max_days_ahead = (p_settings->>'max_days_ahead')::int, reminder_hours = (p_settings->>'reminder_hours')::int
  where id = 1;
  update public.business_hours h set is_open = x.is_open, open_time = x.open_time, close_time = x.close_time,
    break_start = x.break_start, break_end = x.break_end
  from jsonb_populate_recordset(null::public.business_hours, p_hours) x where x.weekday = h.weekday;
end $$;

create function public.admin_add_block(p_start timestamp, p_end timestamp, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  perform pg_advisory_xact_lock(77001);
  if exists (select 1 from public.appointments where status in ('pending','confirmed') and starts_at < p_end and ends_at > p_start) then
    raise exception 'Hay citas en ese rango. Reprográmalas o cancélalas antes de bloquear.'; end if;
  insert into public.blocks(starts_at, ends_at, reason) values (p_start, p_end, coalesce(p_reason,''));
end $$;

create function public.admin_delete_block(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin perform private.require_admin(); delete from public.blocks where id = p_id; end $$;

create function public.admin_notifications() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare nowl timestamp := private.local_now(); hrs int;
begin
  perform private.require_admin();
  select reminder_hours into hrs from public.settings;
  return jsonb_build_object(
    'items', (select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc),'[]') from (
        select n.*, private.appt_json(a) appointment from public.notifications n
        join public.appointments a on a.id = n.appointment_id order by n.id desc limit 40) x),
    'unread', (select count(*) from public.notifications where not read),
    'reminders', (select coalesce(jsonb_agg(private.appt_json(a) order by a.starts_at),'[]') from public.appointments a
        where status in ('pending','confirmed') and reminder_sent_at is null
          and starts_at > nowl and starts_at <= nowl + make_interval(hours => hrs)));
end $$;

create function public.admin_mark_read() returns void language plpgsql security definer set search_path = '' as $$
begin perform private.require_admin(); update public.notifications set read = true where not read; end $$;

create function public.admin_mark_reminded(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
begin perform private.require_admin(); update public.appointments set reminder_sent_at = now() where id = p_id; end $$;

-- Permisos: nada por defecto; público solo reserva, usuarios con sesión usan el panel (que exige ser admin).
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace
           and (p.proname like 'admin\_%' or p.proname like 'public\_%' or p.proname = 'is_admin') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
    if f::text like 'public\_%' or f::text like 'public.public\_%' then execute format('grant execute on function %s to anon', f); end if;
  end loop;
end $$;
