import { createClient } from '@supabase/supabase-js'
const url = import.meta.env.VITE_SUPABASE_URL, key = import.meta.env.VITE_SUPABASE_KEY
export const configured = Boolean(url && key)
// El panel guarda su sesión aparte: entrar como administrador no cambia la cuenta de clienta, ni al revés.
export const isAdminApp = location.pathname.startsWith(import.meta.env.BASE_URL + 'admin')
export const supabase = createClient(url || 'http://localhost', key || 'x', isAdminApp ? { auth: { storageKey: 'aleja-admin-auth' } } : undefined)

export async function rpc<T = any>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message.includes('Failed to fetch') ? 'Sin conexión. Revisa tu internet e intenta de nuevo.' : error.message)
  return data as T
}

export type Status = 'pending' | 'confirmed' | 'completed' | 'cancelled'
export type Method = 'cash' | 'transfer' | 'card' | 'other'
export const STATUS: Record<Status, string> = { pending: 'Pendiente', confirmed: 'Confirmada', completed: 'Completada', cancelled: 'Cancelada' }
export const METHOD: Record<Method, string> = { cash: 'Efectivo', transfer: 'Transferencia', card: 'Tarjeta', other: 'Otros' }

export interface Service { id: number; name: string; description: string; price: number; duration_min: number; active?: boolean; area?: 'manos' | 'pies'; photo: string | null }
export interface Appt {
  id: number; client_id: number; service_id: number; client_name: string; service_name: string; phone: string
  starts_at: string; ends_at: string; duration_min: number; price: number; discount: number; paid: number; cancelled_by?: string | null
  status: Status; notes: string; source: 'web' | 'admin'
}

export const money = (n: number) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n || 0)
// Las citas se guardan en hora local del spa, sin zona: se interpretan tal cual.
export const asDate = (s: string) => new Date(s.length === 10 ? s + 'T00:00:00' : s.slice(0, 19))
export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
export const monday = (d: Date) => addDays(d, -((d.getDay() + 6) % 7))
export const fmtDate = (s: string | Date, o: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  (typeof s === 'string' ? asDate(s) : s).toLocaleDateString('es-CO', o)
export const fmtTime = (s: string) => {
  const t = s.length > 5 ? s.slice(11, 16) : s
  const [h, m] = t.split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`
}
/** Un servicio sin precio no es gratis: se acuerda con el spa. */
export const price = (n: number) => n ? money(n) : 'Precio a convenir'
export const fmtDuration = (m: number) => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`
export const waLink = (phone: string, text: string) => {
  const d = phone.replace(/\D/g, '')
  return `https://wa.me/${d.length === 10 && d.startsWith('3') ? '57' + d : d}?text=${encodeURIComponent(text)}`
}
export const waText = (a: Appt, kind: 'confirm' | 'remind' | 'cancel' | 'move') => {
  const when = `${fmtDate(a.starts_at, { weekday: 'long', day: 'numeric', month: 'long' })} a las ${fmtTime(a.starts_at)}`
  const hi = `Hola ${a.client_name.split(' ')[0]}, te escribimos de Aleja Uñas. `
  return hi + {
    confirm: `Tu cita de ${a.service_name} quedó confirmada para el ${when}. ¡Te esperamos!`,
    remind: `Te recordamos tu cita de ${a.service_name} el ${when}. ¿Nos confirmas tu asistencia?`,
    cancel: `Tu cita de ${a.service_name} del ${when} fue cancelada. Escríbenos si quieres reagendar.`,
    move: `Tu cita de ${a.service_name} quedó reprogramada para el ${when}.`,
  }[kind]
}

export const cancelledBy = (a: Appt) => a.cancelled_by ? `Cancelada por ${a.cancelled_by}` : 'Cancelada (sin dato de quién)'
