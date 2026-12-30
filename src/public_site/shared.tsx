import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { rpc, Service, supabase, waLink } from '../lib/api'
import { useLoad } from '../lib/ui'
import Install from './Install'
import Access from './Access'

export interface Config { name: string; whatsapp: string; address: string; today: string; max_days_ahead: number; open_days: number[] | null; services: Service[] }
export const useConfig = () => useLoad<Config>(() => rpc('public_config'), [], 300000)
export const SHADES = ['#B9757C', '#D9A6A0', '#C9A27E', '#8E4B5A', '#E3BFB0', '#A9695E']
export const Swatch = ({ s, i }: { s: Service; i: number }) => s.photo
  ? <img className="nail" src={s.photo} alt="" />
  : <span className="nail mono" style={{ color: SHADES[i % SHADES.length] }} aria-hidden>{s.name.charAt(0)}</span>

export function useSession() {
  const [session, setSession] = useState<Session | null>()
  useEffect(() => {
    supabase.auth.getSession().then(r => setSession(r.data.session))
    const { data } = supabase.auth.onAuthStateChange((_, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  return session
}

/** El servidor decide quién administra; aquí solo se usa para saber qué pantalla mostrar. */
export const checkAdmin = () => rpc<boolean>('is_admin').catch(() => false)

/** undefined mientras se averigua. */
export function useIsAdmin(session: Session | null | undefined) {
  const [admin, setAdmin] = useState<boolean>()
  const uid = session?.user.id, loading = session === undefined
  useEffect(() => {
    if (loading) return
    if (!uid) { setAdmin(false); return }
    let live = true
    setAdmin(undefined)
    checkAdmin().then(v => { if (live) setAdmin(v) })
    return () => { live = false }
  }, [uid, loading])
  return admin
}

export function Page({ cfg, open, children }: { cfg: Config; open?: boolean; children: React.ReactNode }) {
  const session = useSession()
  const admin = useIsAdmin(session)
  return (
    <div className="site">
      <nav className="topbar">
        <Link to="/" className="brandlink">{cfg.name}</Link>
        {session ? <span className="who">
          <strong>{session.user.user_metadata?.name}</strong>
          {admin && <Link to="/admin">Panel</Link>}
          <Link to="/cuenta">Mis citas</Link>
        </span> : session === null && <span className="who"><Link to="/cuenta">Ingresar</Link></span>}
      </nav>
      {/* Los servicios se ven sin cuenta; para reservar y ver las citas hay que ingresar. */}
      {open ? children : session === undefined ? <p className="public">Cargando…</p> : session ? children : <main className="public"><Access /></main>}
      <div className="public"><Install /></div>
      {cfg.whatsapp && <a className="wpp" target="_blank" rel="noreferrer" href={waLink(cfg.whatsapp, 'Hola, quiero información sobre sus servicios.')}>WhatsApp</a>}
      <footer className="foot">
        <strong>{cfg.name}</strong>
        {cfg.address && <span>{cfg.address}</span>}
      </footer>
    </div>
  )
}
