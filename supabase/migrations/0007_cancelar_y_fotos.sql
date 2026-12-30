-- La clienta cancela sus propias citas por venir. El spa recibe el aviso.
create function public.client_cancel(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.appointments;
begin
  if auth.uid() is null then raise exception 'Inicia sesión de nuevo'; end if;
  perform pg_advisory_xact_lock(77001);
  select ap.* into a from public.appointments ap
    join public.client_appointments c on c.appointment_id = ap.id
   where ap.id = p_id and c.user_id = auth.uid() for update of ap;
  if not found then raise exception 'La cita no existe'; end if;
  if a.status = 'cancelled' then return; end if;
  if a.status not in ('pending','confirmed') or a.starts_at <= private.local_now() then
    raise exception 'Esta cita ya no se puede cancelar. Escríbenos por WhatsApp.'; end if;
  update public.appointments set status = 'cancelled' where id = p_id;
  insert into public.push_outbox(user_id, title, body, url)
  select user_id, 'Cita cancelada', format('%s, %s, %s', a.client_name, a.service_name, to_char(a.starts_at, 'DD/MM HH12:MI AM')), 'admin'
  from public.admins;
end $$;
revoke all on function public.client_cancel(bigint) from public, anon;
grant execute on function public.client_cancel(bigint) to authenticated;

-- Fotos de servicios en Storage: se leen por dirección pública y solo un administrador las sube.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 1048576, array['image/jpeg'])
on conflict (id) do nothing;
create policy fotos_admin_sube on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and public.is_admin());
