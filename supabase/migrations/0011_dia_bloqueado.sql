-- Dice si un día está bloqueado por completo (todas sus horas de atención), para avisarlo al reservar.
create function public.public_day_blocked(p_date date) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select bool_and(exists (select 1 from public.blocks b where t < b.ends_at and t + make_interval(mins => s.slot_min) > b.starts_at))
    from public.business_hours h, public.settings s,
      generate_series(p_date + h.open_time, p_date + h.close_time - make_interval(mins => s.slot_min), make_interval(mins => s.slot_min)) t
    where h.weekday = extract(dow from p_date)::int and h.is_open
      and (h.break_start is null or t::time >= h.break_end or t::time < h.break_start)), false) $$;
revoke all on function public.public_day_blocked(date) from public;
grant execute on function public.public_day_blocked(date) to anon, authenticated;
