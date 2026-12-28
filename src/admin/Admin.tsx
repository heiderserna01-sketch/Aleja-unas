import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Route, Routes } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { Appt, fmtDate, fmtTime, rpc, supabase, waLink, waText } from '../lib/api'
import { changed, fail, Modal, toast, useBusy, useLoad } from '../lib/ui'
import Dashboard from './Dashboard'
import Agenda from './Agenda'
import Clients from './Clients'
import Services from './Services'
import Finance from './Finance'
import Reports from './Reports'
import Settings from './Settings'

// Código de invitación pendiente de canjear después de crear el usuario.
let pendingCode = ''

function Login({ recovering, onDone }: { recovering: boolean; onDone: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [forgot, setForgot] = useState(false)
  const [creating, setCreating] = useState(false)
  const [code, setCode] = useState('')
  const [busy, run] = useBusy()
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    run(async () => {
      if (recovering) {
        const { error } = await supabase.auth.updateUser({ password })
        if (error) throw error
        toast('Contraseña actualizada'); onDone()
      } else if (creating) {
        pendingCode = code
        const { data, error } = await supabase.auth.signUp({ email, password })
        if (data.session) return
        // El correo ya tenía usuario: se entra con su contraseña y se canjea el código.
        if (error?.message.includes('already registered') && !(await supabase.auth.signInWithPassword({ email, password })).error) return
        pendingCode = ''
        throw new Error(error ? 'No se pudo crear el usuario. Revisa el correo y la contraseña.' : 'Falta desactivar la confirmación por correo en Supabase.')
      } else if (forgot) {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin + import.meta.env.BASE_URL + 'admin' })
        if (error) throw error
        toast('Si el correo está registrado, te llegará un enlace para cambiar la contraseña.'); setForgot(false)
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw new Error('Correo o contraseña incorrectos')
      }
    })
  }
  return (
    <form className="login" onSubmit={submit}>
      <h1>Aleja Uñas</h1>
      <p>{recovering ? 'Escribe tu nueva contraseña' : creating ? 'Crear usuario del panel' : forgot ? 'Recuperar contraseña' : 'Panel de administración'}</p>
      {!recovering && <label>Correo<input type="email" required autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} /></label>}
      {!forgot && <label>Contraseña<input type="password" required minLength={recovering || creating ? 10 : undefined} autoComplete={recovering || creating ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} /></label>}
      {creating && <label>Código de invitación<input required autoComplete="off" value={code} onChange={e => setCode(e.target.value)} /></label>}
      <button className="btn" disabled={busy}>{recovering ? 'Guardar contraseña' : creating ? 'Crear usuario' : forgot ? 'Enviar enlace' : 'Iniciar sesión'}</button>
      {!recovering && !forgot && <button type="button" className="btn ghost" onClick={() => setCreating(!creating)}>{creating ? 'Ya tengo usuario' : 'Crear usuario'}</button>}
      {!recovering && !creating && <button type="button" className="link" onClick={() => setForgot(!forgot)}>{forgot ? 'Volver' : 'Olvidé mi contraseña'}</button>}
      <Link to="/">Ir a la página de reservas</Link>
    </form>
  )
}

interface Notes { items: { id: number; message: string; read: boolean; kind: string; appointment: Appt }[]; unread: number; reminders: Appt[] }

function Bell() {
  const { data } = useLoad<Notes>(() => rpc('admin_notifications'), [], 15000)
  const [open, setOpen] = useState(false)
  const last = useRef<number>(undefined)
  useEffect(() => {
    if (!data) return
    const top = data.items[0]
    if (last.current !== undefined && top && top.id > last.current) {
      toast(top.message); changed()
      if (window.Notification?.permission === 'granted')
        navigator.serviceWorker?.getRegistration().then(r => r?.showNotification('Aleja Uñas', { body: top.message, icon: import.meta.env.BASE_URL + 'icon-192.png' }))
    }
    last.current = top?.id ?? 0
  }, [data])
  const count = (data?.unread ?? 0) + (data?.reminders.length ?? 0)
  const kinds: Record<string, 'confirm' | 'cancel' | 'move'> = { confirmada: 'confirm', cancelada: 'cancel', cambio: 'move', nueva: 'confirm' }
  return (
    <>
      <button className="ghost" onClick={() => setOpen(true)}>Avisos{count > 0 && <b className="badge">{count}</b>}</button>
      {open && data && (
        <Modal title="Avisos" onClose={() => { setOpen(false); rpc('admin_mark_read').then(changed).catch(fail) }}>
          {window.Notification?.permission === 'default' && <button className="btn ghost" onClick={() => Notification.requestPermission()}>Activar notificaciones en este dispositivo</button>}
          <h3>Recordatorios por enviar</h3>
          {!data.reminders.length && <p>No hay recordatorios pendientes.</p>}
          <ul className="list">{data.reminders.map(a => (
            <li key={a.id}><span><strong>{a.client_name}</strong><small>{a.service_name}, {fmtDate(a.starts_at)} {fmtTime(a.starts_at)}</small></span>
              <a className="btn" target="_blank" rel="noreferrer" href={waLink(a.phone, waText(a, 'remind'))}
                onClick={() => rpc('admin_mark_reminded', { p_id: a.id }).then(changed).catch(fail)}>WhatsApp</a></li>))}</ul>
          <h3>Actividad</h3>
          {!data.items.length && <p>Aquí aparecerán las reservas y los cambios.</p>}
          <ul className="list">{data.items.map(n => (
            <li key={n.id} className={n.read ? '' : 'unread'}><span>{n.message}</span>
              <a target="_blank" rel="noreferrer" href={waLink(n.appointment.phone, waText(n.appointment, kinds[n.kind]))}>Enviar por WhatsApp</a></li>))}</ul>
        </Modal>
      )}
    </>
  )
}

const NAV = [['', 'Inicio'], ['agenda', 'Agenda'], ['clientes', 'Clientes'], ['servicios', 'Servicios'], ['finanzas', 'Finanzas'], ['reportes', 'Reportes'], ['ajustes', 'Ajustes']]

export default function Admin() {
  const [session, setSession] = useState<Session | null>()
  const [recovering, setRecovering] = useState(location.hash.includes('type=recovery'))
  const [admin, setAdmin] = useState<boolean>()
  useEffect(() => {
    supabase.auth.getSession().then(r => setSession(r.data.session))
    const { data } = supabase.auth.onAuthStateChange((ev, s) => { setSession(s); if (ev === 'PASSWORD_RECOVERY') setRecovering(true) })
    return () => data.subscription.unsubscribe()
  }, [])
  const uid = session?.user.id
  useEffect(() => { setAdmin(undefined)
    if (!uid) return
    const code = pendingCode; pendingCode = ''
    ;(code ? rpc('claim_admin', { p_code: code }) : Promise.resolve()).then(() => rpc<boolean>('is_admin')).then(setAdmin).catch(fail)
  }, [uid])

  if (session === undefined) return <p className="center">Cargando…</p>
  if (!session || recovering) return <Login recovering={recovering && !!session} onDone={() => setRecovering(false)} />
  if (admin === undefined) return <p className="center">Cargando…</p>
  if (!admin) return <div className="center"><p>Esta cuenta no tiene permiso de administración. Si tienes una invitación, cierra sesión, toca "Crear usuario" y revisa el código.</p><button className="btn" onClick={() => supabase.auth.signOut()}>Cerrar sesión</button></div>
  return (
    <div className="admin">
      <nav>
        <span className="logo">Aleja Uñas</span>
        {NAV.map(([p, t]) => <NavLink key={p} to={'/admin/' + p} end={!p}>{t}</NavLink>)}
        <button className="link out" onClick={() => supabase.auth.signOut()}>Cerrar sesión</button>
      </nav>
      <div className="content">
        <div className="top"><Link to="/" target="_blank">Página de reservas</Link><Bell /></div>
        <Routes>
          <Route index element={<Dashboard />} />
          <Route path="agenda" element={<Agenda />} />
          <Route path="clientes" element={<Clients />} />
          <Route path="servicios" element={<Services />} />
          <Route path="finanzas" element={<Finance />} />
          <Route path="reportes" element={<Reports />} />
          <Route path="ajustes" element={<Settings />} />
        </Routes>
      </div>
    </div>
  )
}
