-- Notificaciones push: al spa cuando entra una reserva web y a la clienta cuando se confirma.
create table public.push_keys (id boolean primary key default true check (id), public_key text not null, private_key text not null);
create table public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null, auth text not null,
  created_at timestamptz not null default now()
);
create index on public.push_subscriptions (user_id);
create table public.push_outbox (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null, body text not null, url text not null,
  created_at timestamptz not null default now(), sent_at timestamptz
);
create index on public.push_outbox (user_id);
alter table public.push_keys enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.push_outbox enable row level security;
revoke all on public.push_keys, public.push_subscriptions, public.push_outbox from anon, authenticated;

do $$ begin create extension if not exists pg_net; exception when others then raise notice 'pg_net no disponible'; end $$;

create function public.push_public_key() returns text language sql stable security definer set search_path = '' as
$$ select public_key from public.push_keys $$;

create function public.save_push(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Inicia sesión de nuevo'; end if;
  -- Solo servicios de notificaciones conocidos: la función hace peticiones a esta dirección.
  if p_endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/'
     or length(p_endpoint) > 1000 or length(p_p256dh) > 200 or length(p_auth) > 100 then
    raise exception 'Este navegador no es compatible con las notificaciones'; end if;
  insert into public.push_subscriptions(endpoint, user_id, p256dh, auth) values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
  delete from public.push_subscriptions where user_id = auth.uid() and endpoint not in (
    select endpoint from public.push_subscriptions where user_id = auth.uid() order by created_at desc limit 10);
end $$;

create function public.delete_push(p_endpoint text) returns void language sql security definer set search_path = '' as
$$ delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid() $$;

-- Solo para la función de envío (service_role).
create function public.push_set_keys(p_public text, p_private text) returns jsonb language sql security definer set search_path = '' as $$
  insert into public.push_keys(public_key, private_key) select p_public, p_private where p_public is not null on conflict do nothing;
  select to_jsonb(k) from public.push_keys k;
$$;
create function public.push_claim() returns jsonb language sql security definer set search_path = '' as $$
  delete from public.push_outbox where created_at < now() - interval '7 days';
  with o as (update public.push_outbox set sent_at = now()
             where sent_at is null and created_at > now() - interval '1 day' returning *)
  select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
           'title', o.title, 'body', o.body, 'url', o.url)), '[]'::jsonb)
  from o join public.push_subscriptions s on s.user_id = o.user_id;
$$;
create function public.push_forget(p_endpoint text) returns void language sql security definer set search_path = '' as
$$ delete from public.push_subscriptions where endpoint = p_endpoint $$;

create function private.push_admins() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.push_outbox(user_id, title, body, url) select user_id, 'Nueva reserva', new.message, 'admin' from public.admins;
  return null;
end $$;
create trigger push_admins after insert on public.notifications for each row when (new.kind = 'nueva')
  execute function private.push_admins();

create function private.push_client() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.push_outbox(user_id, title, body, url)
  select c.user_id, 'Tu cita fue confirmada',
         format('%s, %s. Te esperamos.', new.service_name, to_char(new.starts_at, 'DD/MM HH12:MI AM')), 'cuenta'
  from public.client_appointments c where c.appointment_id = new.id;
  return null;
end $$;
create trigger push_client after update of status on public.appointments for each row
  when (new.status = 'confirmed' and old.status <> 'confirmed') execute function private.push_client();

-- Despierta la función de envío. No lleva datos: la función solo envía lo que está pendiente.
create function private.push_send() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(url := 'https://cirkslenhyurwjdbbhak.supabase.co/functions/v1/push', body := '{}'::jsonb,
    headers := jsonb_build_object('Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNpcmtzbGVuaHl1cndqZGJiaGFrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg0NTg0NDUsImV4cCI6MjExNDAzNDQ0NX0.KmyHombU7rc7OMEUUw0uVjQ6eGWBDlRgNhKMIqoWxSU')); -- llave pública (anon)
  return null;
exception when others then return null; -- un fallo al avisar nunca debe impedir la reserva
end $$;
create trigger push_send after insert on public.push_outbox for each statement execute function private.push_send();

revoke all on function public.push_public_key(), public.save_push(text,text,text), public.delete_push(text),
  public.push_set_keys(text,text), public.push_claim(), public.push_forget(text) from public, anon, authenticated;
grant execute on function public.push_public_key() to anon, authenticated;
grant execute on function public.save_push(text,text,text), public.delete_push(text) to authenticated;
grant execute on function public.push_set_keys(text,text), public.push_claim(), public.push_forget(text) to service_role;
