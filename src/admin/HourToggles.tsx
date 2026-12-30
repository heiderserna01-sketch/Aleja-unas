import { Appt, fmtDate, fmtTime, rpc } from '../lib/api'
import { changed, toast, useBusy } from '../lib/ui'

// Activa o desactiva horas sueltas de un día. Una hora desactivada es un bloqueo en la base de datos.
export default function HourToggles({ day, cfg, appts }: { day: string; cfg: any; appts: Appt[] }) {
  const [busy, run] = useBusy()
  const h = cfg.hours[new Date(day + 'T00:00:00').getDay()]
  if (!h?.is_open) return null

  const min = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5)
  const at = (m: number) => `${day}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00`
  const step = cfg.settings.slot_min
  const slots: { from: string; to: string }[] = []
  for (let m = min(h.open_time); m < min(h.close_time); m += step) {
    if (h.break_start && m >= min(h.break_start) && m < min(h.break_end)) continue
    slots.push({ from: at(m), to: at(Math.min(m + step, min(h.close_time))) })
  }
  const d = new Date(), now = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19)

  return (
    <section className="panel">
      <h3>Horas de este día</h3>
      <p>Toca una hora para desactivarla; tócala otra vez para activarla.</p>
      <div className="hourtoggles">
        {slots.map(s => {
          const hit = (a: { starts_at: string }, end: string) => a.starts_at < s.to && end > s.from
          const blocks = cfg.blocks.filter((b: any) => hit(b, b.ends_at))
          const taken = appts.find(a => a.status !== 'cancelled' && hit(a, (a as any).busy_until ?? a.ends_at))
          const off = blocks.length > 0
          const toggle = () => run(async () => {
            if (!off) {
              await rpc('admin_add_block', { p_start: s.from, p_end: s.to, p_reason: 'Hora desactivada' })
              toast('Hora desactivada')
            } else {
              const exact = blocks.length === 1 && blocks[0].starts_at.slice(0, 19) === s.from && blocks[0].ends_at.slice(0, 19) === s.to
              if (!exact && !confirm('Esta hora hace parte de un bloqueo más grande:\n' +
                blocks.map((b: any) => `${fmtDate(b.starts_at)} ${fmtTime(b.starts_at)} a ${fmtDate(b.ends_at)} ${fmtTime(b.ends_at)}`).join('\n') +
                '\n¿Activar todo ese bloqueo?')) return
              for (const b of blocks) await rpc('admin_delete_block', { p_id: b.id })
              toast('Hora activada')
            }
            changed()
          })
          return (
            <button key={s.from} className={off ? 'off' : taken ? 'taken' : ''} aria-pressed={off} disabled={busy || s.from < now || (!off && !!taken)} onClick={toggle}>
              {fmtTime(s.from)}<small>{off ? 'Desactivada' : taken ? 'Con cita' : 'Activa'}</small>
            </button>)
        })}
      </div>
    </section>
  )
}
