// OPCIONAL y SIN PROBAR: envía recordatorios automáticos con la API oficial de WhatsApp Business (Meta).
// Requiere una plantilla aprobada llamada "recordatorio_cita" con 3 variables: nombre, servicio y fecha/hora.
// Secretos: WHATSAPP_TOKEN, WHATSAPP_PHONE_ID, CRON_SECRET. Se programa con pg_cron (p. ej. cada hora).
import postgres from 'npm:postgres@3'

const env = (k: string) => Deno.env.get(k) ?? ''
const sql = postgres(env('SUPABASE_DB_URL'), { prepare: false })

Deno.serve(async (req) => {
  if (!env('CRON_SECRET') || req.headers.get('x-cron-secret') !== env('CRON_SECRET')) return new Response('No autorizado', { status: 401 })
  const rows = await sql`
    select a.id, a.client_name, a.service_name, to_char(a.starts_at, 'DD/MM HH12:MI AM') as cuando, c.phone
    from public.appointments a join public.clients c on c.id = a.client_id, public.settings s
    where a.status in ('pending','confirmed') and a.reminder_sent_at is null
      and a.starts_at > now() at time zone s.timezone
      and a.starts_at <= (now() at time zone s.timezone) + make_interval(hours => s.reminder_hours)`
  let sent = 0
  for (const r of rows) {
    const to = r.phone.length === 10 ? '57' + r.phone : r.phone
    const res = await fetch(`https://graph.facebook.com/v23.0/${env('WHATSAPP_PHONE_ID')}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env('WHATSAPP_TOKEN')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'template', template: { name: 'recordatorio_cita', language: { code: 'es' },
        components: [{ type: 'body', parameters: [r.client_name, r.service_name, r.cuando].map((text) => ({ type: 'text', text })) }] } }),
    })
    if (res.ok) { await sql`update public.appointments set reminder_sent_at = now() where id = ${r.id}`; sent++ }
    else console.error(r.id, await res.text())
  }
  return Response.json({ pendientes: rows.length, enviados: sent })
})
