// Envía las notificaciones pendientes. No recibe datos, así que llamarla de más no hace daño.
import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

async function call<T>(fn: string, args?: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn, args)
  if (error) throw error
  return data as T
}

Deno.serve(async () => {
  try {
    type Keys = { public_key: string; private_key: string }
    let keys = await call<Keys | null>('push_set_keys', { p_public: null, p_private: null })
    if (!keys) { // Primera vez: las llaves se crean aquí y nunca salen de la base de datos.
      const k = webpush.generateVAPIDKeys()
      keys = await call<Keys>('push_set_keys', { p_public: k.publicKey, p_private: k.privateKey })
    }
    webpush.setVapidDetails('https://heiderserna01-sketch.github.io/Aleja-unas/', keys!.public_key, keys!.private_key)
    const pending = await call<{ endpoint: string; p256dh: string; auth: string; title: string; body: string; url: string }[]>('push_claim')
    await Promise.all(pending.map(async m => {
      try {
        await webpush.sendNotification({ endpoint: m.endpoint, keys: { p256dh: m.p256dh, auth: m.auth } },
          JSON.stringify({ title: m.title, body: m.body, url: m.url }), { TTL: 86400, urgency: 'high' })
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode
        if (status === 404 || status === 410) await call('push_forget', { p_endpoint: m.endpoint })
        else console.error('No se pudo enviar', status)
      }
    }))
    return Response.json({ ok: true })
  } catch (e) {
    console.error(e)
    return Response.json({ ok: false }, { status: 500 })
  }
})
