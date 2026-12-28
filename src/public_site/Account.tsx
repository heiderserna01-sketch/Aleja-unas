import { useState } from 'react'
import { Link } from 'react-router-dom'
import { fmtDate, fmtTime, money, rpc, STATUS, Status, supabase } from '../lib/api'
import { fail, toast, useBusy, useLoad } from '../lib/ui'
import { Config, Page, useConfig, useSession } from './shared'

interface Mine { id: number; service_name: string; starts_at: string; price: number; status: Status }

function Access() {
  const [register, setRegister] = useState(false)
  const [f, setF] = useState({ name: '', phone: '', email: '', password: '' })
  const [busy, run] = useBusy()
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    run(async () => {
      if (register) {
        const { data, error } = await supabase.auth.signUp({ email: f.email, password: f.password, options: { data: { name: f.name.trim(), phone: f.phone } } })
        if (error?.message.includes('already registered')) throw new Error('Ese correo ya está registrado. Ingresa con tu contraseña.')
        if (error || !data.session) throw new Error('No se pudo crear la cuenta. Revisa los datos e intenta de nuevo.')
        toast('Cuenta creada')
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: f.email, password: f.password })
        if (error) throw new Error('Correo o contraseña incorrectos')
      }
    })
  }
  return (
    <form className="account" onSubmit={submit}>
      <div className="seg" role="group">
        <button type="button" aria-pressed={!register} onClick={() => setRegister(false)}>Ingresar</button>
        <button type="button" aria-pressed={register} onClick={() => setRegister(true)}>Registrarme</button>
      </div>
      <h1>{register ? 'Crea tu cuenta' : 'Ingresa a tu cuenta'}</h1>
      {register && <label>Nombre completo<input required minLength={3} maxLength={80} autoComplete="name" value={f.name} onChange={set('name')} /></label>}
      {register && <label>Celular<input required type="tel" autoComplete="tel" pattern="[0-9+ \(\)\-]{7,18}" value={f.phone} onChange={set('phone')} /></label>}
      <label>Correo<input type="email" required autoComplete="username" value={f.email} onChange={set('email')} /></label>
      <label>Contraseña<input type="password" required minLength={register ? 8 : undefined} autoComplete={register ? 'new-password' : 'current-password'} value={f.password} onChange={set('password')} /></label>
      {register && <label className="check"><input type="checkbox" required />Autorizo el uso de mis datos para gestionar mis citas.</label>}
      <button className="btn" disabled={busy}>{register ? 'Crear cuenta' : 'Ingresar'}</button>
    </form>
  )
}

function MyAppointments({ name }: { name: string }) {
  const { data, error } = useLoad<Mine[]>(() => rpc('my_appointments'), [], 30000)
  return (
    <div className="account wide">
      <h1>Hola{name ? ', ' + name.split(' ')[0] : ''}</h1>
      <Link className="btn" to="/reservar">Reservar cita</Link>
      <h2>Mis citas</h2>
      {error && <p role="alert">{error}</p>}
      {data?.length === 0 && <p>Todavía no tienes citas reservadas con esta cuenta.</p>}
      <ul className="list">{data?.map(a => (
        <li key={a.id}>
          <span><strong>{a.service_name}</strong><small>{fmtDate(a.starts_at, { weekday: 'long', day: 'numeric', month: 'long' })}, {fmtTime(a.starts_at)}. {money(a.price)}</small></span>
          <em className={'tag ' + a.status}>{STATUS[a.status]}</em>
        </li>))}</ul>
      <button className="link" onClick={() => supabase.auth.signOut().catch(fail)}>Cerrar sesión</button>
    </div>
  )
}

export default function Account() {
  const { data: cfg, error } = useConfig()
  const session = useSession()
  if (!cfg || session === undefined) return <p className="center">{error || 'Cargando…'}</p>
  return (
    <Page cfg={cfg as Config}>
      <main className="public">{session ? <MyAppointments name={session.user.user_metadata?.name ?? ''} /> : <Access />}</main>
    </Page>
  )
}
