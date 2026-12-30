import { useRef, useState } from 'react'
import { Appt, cancelledBy, fmtDate, fmtTime, iso, Method, METHOD, money, rpc, Service, Status, STATUS, waLink, waText } from '../lib/api'
import { changed, Modal, toast, useBusy, useLoad } from '../lib/ui'

const ACTION: Record<string, string> = { INSERT: 'Creada', UPDATE: 'Modificada', DELETE: 'Eliminada' }
function diff(c: any) {
  if (c.action !== 'UPDATE') return ''
  const names: Record<string, string> = { starts_at: 'fecha y hora', status: 'estado', price: 'precio', discount: 'descuento', service_name: 'servicio', client_name: 'cliente', notes: 'observaciones', ends_at: 'duración' }
  return Object.keys(names).filter(k => c.before[k] !== c.after[k]).map(k => k === 'status'
    ? `estado: ${STATUS[c.before[k] as Status]} → ${STATUS[c.after[k] as Status]}`
    : k === 'starts_at' ? `hora: ${fmtDate(c.before[k])} ${fmtTime(c.before[k])} → ${fmtDate(c.after[k])} ${fmtTime(c.after[k])}` : names[k]).join(', ')
}

/** Crear, editar, reprogramar, cobrar y consultar una cita. */
export default function ApptModal({ appt, date, onClose }: { appt?: Appt; date?: string; onClose: () => void }) {
  const [id, setId] = useState(appt?.id)
  const services = useLoad<Service[]>(() => rpc('admin_services'), [], 0)
  const live = useLoad<Appt | undefined>(async () => {
    if (!id) return undefined
    const day = (appt?.starts_at ?? date ?? iso(new Date())).slice(0, 10)
    let found = (await rpc<Appt[]>('admin_appointments', { p_from: day, p_to: day })).find(a => a.id === id)
    if (!found) found = (await rpc<Appt[]>('admin_appointments', { p_from: '2000-01-01', p_to: '2100-01-01' })).find(a => a.id === id)
    return found
  }, [id], 0)
  const a = live.data ?? appt
  const history = useLoad<any>(() => id ? rpc('admin_history', { p_id: id }) : Promise.resolve(null), [id], 0)
  const [f, setF] = useState({
    client_name: appt?.client_name ?? '', phone: appt?.phone ?? '', service_id: appt?.service_id ?? 0,
    day: appt?.starts_at.slice(0, 10) ?? date?.slice(0, 10) ?? iso(new Date()), time: appt?.starts_at.slice(11, 16) ?? date?.slice(11, 16) ?? '',
    duration_min: appt?.duration_min ?? 0, price: appt?.price ?? 0, discount: appt?.discount ?? 0, notes: appt?.notes ?? '',
  })
  const set = (k: string, v: string | number) => setF(x => ({ ...x, [k]: v }))
  const slots = useLoad<string[]>(() => f.service_id && f.day ? rpc('admin_slots', { p_service: f.service_id, p_date: f.day, p_exclude: id ?? null }) : Promise.resolve([]), [f.service_id, f.day, id], 0)
  const [pay, setPay] = useState({ amount: '', method: 'cash' as Method })
  const request = useRef(crypto.randomUUID())
  const [busy, run] = useBusy()
  const balance = a && id ? a.price - a.discount - a.paid : 0

  const refresh = () => { live.reload(); history.reload(); slots.reload(); changed() }
  const save = (e: React.FormEvent) => {
    e.preventDefault()
    run(async () => {
      const newId = await rpc<number>('admin_save_appointment', { p: { id, ...f, starts_at: `${f.day}T${f.time}:00` } })
      setId(newId); toast('Cita guardada'); changed()
      if (!id) onClose(); else refresh()
    })
  }
  const status = (s: Status) => run(async () => {
    if (s === 'cancelled' && !confirm('¿Cancelar esta cita?')) return
    await rpc('admin_set_status', { p_id: id, p_status: s }); toast('Cita ' + STATUS[s].toLowerCase()); refresh()
  })

  return (
    <Modal title={id ? `Cita #${id}` : 'Nueva cita'} onClose={onClose}>
      {a && id && <>
        <p><span className={'tag ' + a.status}>{STATUS[a.status]}</span> {a.source === 'web' && 'Reservada por la web'}{a.status === 'cancelled' && ` · ${cancelledBy(a)}`}</p>
        <div className="actions">
          {a.status !== 'confirmed' && a.status !== 'completed' && <button className="btn" disabled={busy} onClick={() => status('confirmed')}>Confirmar</button>}
          {a.status !== 'completed' && a.status !== 'cancelled' && <button className="btn" disabled={busy} onClick={() => status('completed')}>Marcar completada</button>}
          {a.status !== 'cancelled' && <button className="btn ghost" disabled={busy} onClick={() => status('cancelled')}>Cancelar cita</button>}
          <a className="btn ghost" target="_blank" rel="noreferrer" href={waLink(a.phone, waText(a, a.status === 'cancelled' ? 'cancel' : 'confirm'))}>WhatsApp</a>
        </div>
      </>}
      <form onSubmit={save} className="fields">
        <label>Cliente<input required value={f.client_name} onChange={e => set('client_name', e.target.value)} /></label>
        <label>Teléfono<input required type="tel" value={f.phone} onChange={e => set('phone', e.target.value)} /></label>
        <label className="wide">Servicio
          <select required value={f.service_id || ''} onChange={e => {
            const s = services.data!.find(x => x.id === +e.target.value)!
            setF(x => ({ ...x, service_id: s.id, price: s.price, duration_min: s.duration_min }))
          }}>
            <option value="" disabled>Elige un servicio</option>
            {services.data?.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>
        <label>Fecha<input required type="date" value={f.day} onChange={e => set('day', e.target.value)} /></label>
        <label>Hora de inicio<input required type="time" value={f.time} onChange={e => set('time', e.target.value)} /></label>
        {!!slots.data?.length && <div className="wide slots small">{slots.data.map(t => <button type="button" key={t} aria-pressed={t === f.time} onClick={() => set('time', t)}>{fmtTime(t)}</button>)}</div>}
        {f.service_id > 0 && slots.data?.length === 0 && <p className="wide">No quedan horas libres ese día para este servicio.</p>}
        <label>Duración (min)<input required type="number" min={5} max={600} value={f.duration_min || ''} onChange={e => set('duration_min', +e.target.value)} /></label>
        <label>Hora final<input readOnly value={f.time && f.duration_min ? (() => { const [h, m] = f.time.split(':').map(Number); const t = h * 60 + m + f.duration_min; return fmtTime(`${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`) })() : ''} /></label>
        <label>Precio<input required type="number" min={0} step={500} value={f.price} onChange={e => set('price', +e.target.value)} /></label>
        <label>Descuento<input type="number" min={0} max={f.price} step={500} value={f.discount} onChange={e => set('discount', +e.target.value)} /></label>
        <label className="wide">Observaciones<textarea value={f.notes} onChange={e => set('notes', e.target.value)} /></label>
        <button className="btn wide" disabled={busy}>{id ? 'Guardar cambios' : 'Crear cita'}</button>
      </form>

      {a && id && <>
        <h3>Pagos</h3>
        <p>Total {money(a.price - a.discount)}, pagado {money(a.paid)}, <strong>saldo {money(balance)}</strong></p>
        <ul className="list">{history.data?.payments.map((p: any) => (
          <li key={p.id} className={p.voided_at ? 'void' : ''}><span>{money(p.amount)}, {METHOD[p.method as Method]}<small>{new Date(p.paid_at).toLocaleString('es-CO')}{p.voided_at && `. Anulado: ${p.void_reason}`}</small></span>
            {!p.voided_at && <button className="link" onClick={() => run(async () => {
              const why = prompt('Motivo de la anulación'); if (!why) return
              await rpc('admin_void_payment', { p_id: p.id, p_reason: why }); toast('Pago anulado'); refresh()
            })}>Anular</button>}</li>))}</ul>
        {balance > 0 && a.status !== 'cancelled' && (
          <form className="fields" onSubmit={e => { e.preventDefault(); run(async () => {
            await rpc('admin_add_payment', { p_appointment: id, p_amount: +pay.amount, p_method: pay.method, p_note: '', p_request: request.current })
            request.current = crypto.randomUUID(); setPay({ ...pay, amount: '' }); toast('Pago registrado'); refresh()
          }) }}>
            <label>Valor recibido<input required type="number" min={1} max={balance} value={pay.amount} onChange={e => setPay({ ...pay, amount: e.target.value })} /></label>
            <label>Método<select value={pay.method} onChange={e => setPay({ ...pay, method: e.target.value as Method })}>{Object.entries(METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <button type="button" className="btn ghost" onClick={() => setPay({ ...pay, amount: String(balance) })}>Poner saldo completo</button>
            <button className="btn" disabled={busy}>Registrar pago</button>
          </form>)}
        <h3>Historial de cambios</h3>
        <ul className="list">{history.data?.changes.map((c: any, i: number) => <li key={i}><span>{ACTION[c.action]} {diff(c)}<small>{new Date(c.at).toLocaleString('es-CO')}{!c.after?.source || c.action !== 'INSERT' ? '' : c.after.source === 'web' ? ', por el cliente' : ''}</small></span></li>)}</ul>
      </>}
    </Modal>
  )
}
