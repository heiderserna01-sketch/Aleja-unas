-- Cuentas de clientas: cada una ve solo las citas que reservó con su sesión iniciada.
-- No se enlaza por correo ni teléfono porque no se verifican.
create table public.client_appointments (
  appointment_id bigint primary key references public.appointments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade
);
create index on public.client_appointments (user_id);
alter table public.client_appointments enable row level security;
revoke all on public.client_appointments from anon, authenticated;

create function public.client_book(p_service bigint, p_start timestamp, p_name text, p_phone text, p_request uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  if auth.uid() is null then raise exception 'Inicia sesión de nuevo'; end if;
  r := public.public_book(p_service, p_start, p_name, p_phone, p_request);
  insert into public.client_appointments values ((r->>'id')::bigint, auth.uid()) on conflict do nothing;
  return r;
end $$;

create function public.my_appointments() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'service_name', a.service_name, 'starts_at', a.starts_at,
    'price', a.price, 'status', a.status) order by a.starts_at desc), '[]'::jsonb)
  from public.client_appointments c join public.appointments a on a.id = c.appointment_id
  where c.user_id = auth.uid();
$$;

revoke all on function public.client_book(bigint, timestamp, text, text, uuid), public.my_appointments() from public, anon;
grant execute on function public.client_book(bigint, timestamp, text, text, uuid), public.my_appointments() to authenticated;
