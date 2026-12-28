import { useState } from 'react'
import { fmtDate, fmtTime, iso, rpc } from '../lib/api'
import { changed, fail, toast, useBusy, useLoad } from '../lib/ui'

const DAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const NUMBERS: [string, string][] = [['slot_min', 'Mostrar horas cada (min)'], ['buffer_min', 'Tiempo entre citas (min)'], ['min_notice_min', 'Anticipación mínima para reservar (min)'], ['max_days_ahead', 'Reservas hasta (días adelante)'], ['reminder_hours', 'Recordar (horas antes)']]

function Form({ data }: { data: any }) {
  const [s, setS] = useState(data.settings)
  const [hours, setHours] = useState<any[]>(data.hours)
  const [busy, run] = useBusy()
  const hour = (i: number, patch: object) => setHours(h => h.map((x, j) => j === i ? { ...x, ...patch } : x))
  return (
    <form onSubmit={e => { e.preventDefault(); run(async () => { await rpc('admin_save_config', { p_settings: s, p_hours: hours }); toast('Ajustes guardados'); changed() }) }}>
      <section className="panel fields">
        <h2 className="wide">Negocio</h2>
        <label>Nombre<input required value={s.name} onChange={e => setS({ ...s, name: e.target.value })} /></label>
        <label>WhatsApp del spa<input type="tel" value={s.whatsapp} onChange={e => setS({ ...s, whatsapp: e.target.value })} /></label>
        <label className="wide">Dirección<input value={s.address} onChange={e => setS({ ...s, address: e.target.value })} /></label>
        {NUMBERS.map(([k, t]) => <label key={k}>{t}<input required type="number" min={0} value={s[k]} onChange={e => setS({ ...s, [k]: e.target.value })} /></label>)}
      </section>
      <section className="panel">
        <h2>Horario de atención y descansos</h2>
        {[1, 2, 3, 4, 5, 6, 0].map(d => { const i = hours.findIndex(h => h.weekday === d), h = hours[i]; return (
          <fieldset key={d} className="day">
            <label className="check"><input type="checkbox" checked={h.is_open} onChange={e => hour(i, { is_open: e.target.checked })} />{DAYS[d]}</label>
            {h.is_open ? <>
              <label>Abre<input type="time" required value={h.open_time.slice(0, 5)} onChange={e => hour(i, { open_time: e.target.value })} /></label>
              <label>Cierra<input type="time" required value={h.close_time.slice(0, 5)} onChange={e => hour(i, { close_time: e.target.value })} /></label>
              <label>Descanso desde<input type="time" required={!!h.break_end} value={h.break_start?.slice(0, 5) ?? ''} onChange={e => hour(i, { break_start: e.target.value || null })} /></label>
              <label>hasta<input type="time" required={!!h.break_start} value={h.break_end?.slice(0, 5) ?? ''} onChange={e => hour(i, { break_end: e.target.value || null })} /></label>
            </> : <span>Cerrado</span>}
          </fieldset>) })}
      </section>
      <button className="btn" disabled={busy}>Guardar ajustes</button>
    </form>
  )
}

function Users() {
  const [email, setEmail] = useState('')
  const [invite, setInvite] = useState<{ email: string; code: string }>()
  return (
    <section className="panel">
      <h2>Usuarios del panel</h2>
      <p>Invita a otra persona. Ella entra a Administración, toca "Crear usuario" y escribe su correo, su contraseña y este código.</p>
      <form className="fields" onSubmit={e => { e.preventDefault(); rpc<string>('admin_invite', { p_email: email }).then(code => { setInvite({ email, code }); setEmail('') }).catch(fail) }}>
        <label className="wide">Correo de la persona<input type="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
        <button className="btn wide">Crear invitación</button>
      </form>
      {invite && <p className="summary" role="status">Código para {invite.email}: <strong>{invite.code}</strong>. Sirve una sola vez y vence en 7 días.</p>}
    </section>
  )
}

export default function Settings() {
  const cfg = useLoad<any>(() => rpc('admin_config'), [], 0)
  const [b, setB] = useState({ from: iso(new Date()), to: iso(new Date()), start: '', end: '', reason: '' })
  const [busy, run] = useBusy()
  if (cfg.error) return <p role="alert">{cfg.error}</p>
  if (!cfg.data) return <p>Cargando…</p>
  return (
    <>
      <h1>Ajustes</h1>
      <Form data={cfg.data} />
      <Users />
      <section className="panel">
        <h2>Bloquear horarios o días</h2>
        <p>Para vacaciones, festivos o diligencias. Deja las horas vacías para bloquear días completos.</p>
        <form className="fields" onSubmit={e => { e.preventDefault(); run(async () => {
          await rpc('admin_add_block', { p_start: `${b.from}T${b.start || '00:00'}:00`, p_end: `${b.to}T${b.end || '23:59'}:00`, p_reason: b.reason })
          toast('Horario bloqueado'); changed() }) }}>
          <label>Desde el día<input type="date" required value={b.from} onChange={e => setB({ ...b, from: e.target.value, to: b.to < e.target.value ? e.target.value : b.to })} /></label>
          <label>Hasta el día<input type="date" required min={b.from} value={b.to} onChange={e => setB({ ...b, to: e.target.value })} /></label>
          <label>Hora inicial<input type="time" value={b.start} onChange={e => setB({ ...b, start: e.target.value })} /></label>
          <label>Hora final<input type="time" value={b.end} onChange={e => setB({ ...b, end: e.target.value })} /></label>
          <label className="wide">Motivo<input value={b.reason} onChange={e => setB({ ...b, reason: e.target.value })} /></label>
          <button className="btn wide" disabled={busy}>Bloquear</button>
        </form>
        <ul className="list">{cfg.data.blocks.map((x: any) => <li key={x.id}><span>{x.reason || 'Bloqueo'}<small>{fmtDate(x.starts_at)} {fmtTime(x.starts_at)} a {fmtDate(x.ends_at)} {fmtTime(x.ends_at)}</small></span>
          <button className="link" onClick={() => rpc('admin_delete_block', { p_id: x.id }).then(() => { toast('Bloqueo quitado'); changed() }).catch(fail)}>Quitar</button></li>)}</ul>
      </section>
    </>
  )
}
