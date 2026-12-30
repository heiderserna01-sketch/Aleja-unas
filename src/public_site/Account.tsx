import { Link } from 'react-router-dom'
import { asDate, fmtDate, fmtTime, price, rpc, STATUS, Status, waLink } from '../lib/api'
import { toast, useBusy, useLoad } from '../lib/ui'
import { PushButton, signOut } from '../lib/push'
import { Config, Page, useConfig, useSession } from './shared'

interface Mine { id: number; service_name: string; starts_at: string; price: number; status: Status }

function MyAppointments({ name, whatsapp }: { name: string; whatsapp: string }) {
  const { data, error, reload } = useLoad<Mine[]>(() => rpc('my_appointments'), [], 30000)
  const [busy, run] = useBusy()
  const now = new Date()
  const upcoming = (data?.filter(a => (a.status === 'pending' || a.status === 'confirmed') && asDate(a.starts_at) > now) ?? []).reverse()
  const past = data?.filter(a => !upcoming.includes(a)) ?? []
  const when = (a: Mine) => `${fmtDate(a.starts_at, { weekday: 'long', day: 'numeric', month: 'long' })}, ${fmtTime(a.starts_at)}`
  const cancel = (a: Mine) => confirm(`¿Cancelar tu cita de ${a.service_name} del ${when(a)}?`) && run(async () => {
    await rpc('client_cancel', { p_id: a.id }); await reload(); toast('Cita cancelada')
  })
  const item = (a: Mine, actions?: boolean) => (
    <li key={a.id} className="appt">
      <span><strong>{a.service_name}</strong><small>{when(a)} · {price(a.price)}</small></span>
      <em className={'tag ' + a.status}>{STATUS[a.status]}</em>
      {actions && <div className="appt-actions">
        {whatsapp && <a className="link" target="_blank" rel="noreferrer" href={waLink(whatsapp, `Hola, quiero cambiar mi cita de ${a.service_name} del ${when(a)} (reserva #${a.id}).`)}>Pedir cambio</a>}
        <button className="ghost danger" disabled={busy} onClick={() => cancel(a)}>Cancelar cita</button>
      </div>}
    </li>)
  return (
    <div className="account wide">
      <h1>Hola{name ? ', ' + name.split(' ')[0] : ''}</h1>
      <Link className="btn" to="/reservar">Reservar cita</Link>
      <PushButton what="saber cuando confirmen tu cita" />
      {error && <p role="alert">{error}</p>}
      <h2>Citas agendadas</h2>
      {!data && !error && <p>Cargando…</p>}
      {data && !upcoming.length && <p>No tienes citas por venir.</p>}
      <ul className="list">{upcoming.map(a => item(a, true))}</ul>
      {past.length > 0 && <>
        <h2>Historial</h2>
        <ul className="list">{past.map(a => item(a))}</ul>
      </>}
      <button className="link" onClick={() => signOut()}>Cerrar sesión</button>
    </div>
  )
}

export default function Account() {
  const { data: cfg, error } = useConfig()
  const session = useSession()
  if (!cfg || session === undefined) return <p className="center">{error || 'Cargando…'}</p>
  return (
    <Page cfg={cfg as Config}>
      <main className="public"><MyAppointments name={session?.user.user_metadata?.name ?? ''} whatsapp={cfg.whatsapp} /></main>
    </Page>
  )
}
