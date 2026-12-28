import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { rpc, Service, supabase, waLink } from '../lib/api'
import { useLoad } from '../lib/ui'
import Install from './Install'
import Access from './Access'

export interface Config { name: string; whatsapp: string; address: string; today: string; max_days_ahead: number; open_days: number[] | null; services: Service[] }
export const useConfig = () => useLoad<Config>(() => rpc('public_config'), [], 60000)
export const SHADES = ['#B9757C', '#D9A6A0', '#C9A27E', '#8E4B5A', '#E3BFB0', '#A9695E']
export const Swatch = ({ s, i }: { s: Service; i: number }) => s.photo
  ? <img className="nail" src={s.photo} alt="" />
  : <span className="nail" style={{ backgroundColor: SHADES[i % SHADES.length] }} aria-hidden />

export function useSession() {
  const [session, setSession] = useState<Session | null>()
  useEffect(() => {
    supabase.auth.getSession().then(r => setSession(r.data.session))
    const { data } = supabase.auth.onAuthStateChange((_, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  return session
}

export function Page({ cfg, children }: { cfg: Config; children: React.ReactNode }) {
  const session = useSession()
  return (
    <div className="site">
      <nav className="topbar">
        <Link to="/" className="brandlink">{cfg.name}</Link>
        {session && <span className="who">
          <strong>{session.user.user_metadata?.name}</strong>
          <Link to="/cuenta">Mi cuenta</Link>
        </span>}
      </nav>
      {/* La clienta ingresa antes de ver los diseños y reservar. */}
      {session === undefined ? <p className="public">Cargando…</p> : session ? children : <main className="public"><Access /></main>}
      <div className="public"><Install /></div>
      {cfg.whatsapp && <a className="wpp" target="_blank" rel="noreferrer" href={waLink(cfg.whatsapp, 'Hola, quiero información sobre sus servicios.')}>WhatsApp</a>}
      <footer className="foot">
        <strong>{cfg.name}</strong>
        {cfg.address && <span>{cfg.address}</span>}
      </footer>
    </div>
  )
}
