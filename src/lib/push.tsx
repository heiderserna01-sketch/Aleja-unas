import { useEffect, useState } from 'react'
import { rpc, supabase } from './api'
import { fail, toast, useBusy } from './ui'

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))

async function subscribe() {
  const key = await rpc<string | null>('push_public_key')
  if (!key) throw new Error('Las notificaciones todavía no están disponibles')
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription() ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) })
  const j = sub.toJSON()
  await rpc('save_push', { p_endpoint: sub.endpoint, p_p256dh: j.keys!.p256dh, p_auth: j.keys!.auth })
}

/** Quita los avisos de este equipo antes de salir, para que no le lleguen a quien entre después. */
export async function signOut() {
  try {
    const sub = supported() ? await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() : null
    if (sub) { await rpc('delete_push', { p_endpoint: sub.endpoint }); await sub.unsubscribe() }
  } catch { /* salir aunque falle */ }
  const { error } = await supabase.auth.signOut()
  if (error) fail(error)
}

export function PushButton({ what }: { what: string }) {
  const [permission, setPermission] = useState(() => supported() ? Notification.permission : undefined)
  const [busy, run] = useBusy()
  useEffect(() => { if (permission === 'granted') subscribe().catch(() => {}) }, [permission])
  if (!permission) {
    return /iphone|ipad/i.test(navigator.userAgent)
      ? <p className="push">Para recibir avisos en iPhone, agrega esta página a la pantalla de inicio y ábrela desde el icono.</p> : null
  }
  if (permission === 'granted') return <p className="push">Avisos activados en este equipo.</p>
  if (permission === 'denied') return <p className="push">Las notificaciones están bloqueadas. Actívalas en los ajustes del navegador para {what}.</p>
  return (
    <button type="button" className="btn ghost push" disabled={busy} onClick={() => run(async () => {
      const p = await Notification.requestPermission()
      if (p === 'granted') { await subscribe(); toast('Notificaciones activadas') }
      setPermission(p)
    })}>Activar notificaciones para {what}</button>
  )
}
