import { Link } from 'react-router-dom'
import { fmtDuration, money, waLink } from '../lib/api'
import { Page, SHADES, Swatch, useConfig } from './shared'

export default function Home() {
  const { data: cfg, error } = useConfig()
  if (!cfg) return <p className="center">{error || 'Cargando…'}</p>
  return (
    <Page cfg={cfg}>
      <header className="hero">
        <div className="wrap">
          <div>
            <h1>{cfg.name}</h1>
            <p>Elige tu diseño, el día y la hora. Reservas en línea y el spa te confirma la cita.</p>
            <div className="hero-actions">
              <Link className="btn light" to="/reservar">Reservar cita</Link>
              {cfg.whatsapp && <a className="btn outline" target="_blank" rel="noreferrer" href={waLink(cfg.whatsapp, 'Hola, quiero información sobre sus servicios.')}>Escribir por WhatsApp</a>}
            </div>
          </div>
          <div className="fan" aria-hidden>{SHADES.slice(0, 5).map(c => <span key={c} style={{ backgroundColor: c }} />)}</div>
        </div>
      </header>
      <main className="public">
        <h2 className="section-title">¿Qué te quieres hacer?</h2>
        <div className="services">
          {cfg.services.map((s, i) => (
            <Link key={s.id} className="service" to={`/reservar?servicio=${s.id}`}>
              <Swatch s={s} i={i} />
              <strong>{s.name}</strong>
              <small>{s.description}</small>
              <span className="meta"><span className="price">{money(s.price)}</span><em>{fmtDuration(s.duration_min)}</em></span>
            </Link>
          ))}
          {!cfg.services.length && <p>Pronto publicaremos nuestros servicios.</p>}
        </div>
      </main>
    </Page>
  )
}
