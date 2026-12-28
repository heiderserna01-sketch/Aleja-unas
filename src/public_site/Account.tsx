import { Link } from 'react-router-dom'
import { fmtDate, fmtTime, money, rpc, STATUS, Status } from '../lib/api'
import { useLoad } from '../lib/ui'
import { PushButton, signOut } from '../lib/push'
import { Config, Page, useConfig, useSession } from './shared'

interface Mine { id: number; service_name: string; starts_at: string; price: number; status: Status }

function MyAppointments({ name }: { name: string }) {
  const { data, error } = useLoad<Mine[]>(() => rpc('my_appointments'), [], 30000)
  return (
    <div className="account wide">
      <h1>Hola{name ? ', ' + name.split(' ')[0] : ''}</h1>
      <Link className="btn" to="/reservar">Reservar cita</Link>
      <PushButton what="saber cuando confirmen tu cita" />
      <h2>Mis citas</h2>
      {error && <p role="alert">{error}</p>}
      {data?.length === 0 && <p>Todavía no tienes citas reservadas con esta cuenta.</p>}
      <ul className="list">{data?.map(a => (
        <li key={a.id}>
          <span><strong>{a.service_name}</strong><small>{fmtDate(a.starts_at, { weekday: 'long', day: 'numeric', month: 'long' })}, {fmtTime(a.starts_at)}. {money(a.price)}</small></span>
          <em className={'tag ' + a.status}>{STATUS[a.status]}</em>
        </li>))}</ul>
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
      <main className="public"><MyAppointments name={session?.user.user_metadata?.name ?? ''} /></main>
    </Page>
  )
}
