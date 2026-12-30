import { Link } from 'react-router-dom'
import { fmtDuration, price, waLink } from '../lib/api'
import { Page, Swatch, useConfig } from './shared'

export default function Home() {
  const { data: cfg, error } = useConfig()
  if (!cfg) return <p className="center">{error || 'Cargando…'}</p>
  return (
    <Page cfg={cfg} open>
      <header className="hero">
        <div className="wrap">
          <div>
            <span className="eyebrow">Spa de uñas</span>
            <h1>Tus uñas, a tu hora</h1>
            <p>Elige tu diseño, el día y la hora. Reservas en línea y el spa te confirma la cita.</p>
            <div className="hero-actions">
              <Link className="btn light" to="/reservar">Reservar cita</Link>
              {cfg.whatsapp && <a className="btn outline" target="_blank" rel="noreferrer" href={waLink(cfg.whatsapp, 'Hola, quiero información sobre sus servicios.')}>Escribir por WhatsApp</a>}
            </div>
          </div>
        </div>
      </header>
      <main className="public">
        <ol className="how">
          <li><b>1</b>Elige tus servicios</li>
          <li><b>2</b>Escoge día y hora</li>
          <li><b>3</b>El spa te confirma</li>
        </ol>
        <h2 className="section-title">Servicios y precios</h2>
        <div className="services">
          {cfg.services.map((s, i) => (
            <Link key={s.id} className="service" to={`/reservar?servicio=${s.id}`}>
              <Swatch s={s} i={i} />
              <strong>{s.name}</strong>
              <small>{s.description}</small>
              <span className="meta"><span className="price">{price(s.price)}</span><em>{fmtDuration(s.duration_min)}</em></span>
            </Link>
          ))}
          {!cfg.services.length && <p>Pronto publicaremos nuestros servicios.</p>}
        </div>
      </main>
    </Page>
  )
}
