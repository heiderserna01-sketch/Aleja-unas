import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { addDays, asDate, fmtDate, fmtDuration, fmtTime, iso, money, rpc, Service, waLink } from '../lib/api'
import { fail, useBusy, useLoad } from '../lib/ui'
import Install from './Install'

interface Config { name: string; whatsapp: string; address: string; today: string; max_days_ahead: number; open_days: number[] | null; services: Service[] }
interface Done { id: number; service_name: string; starts_at: string; ends_at: string; price: number; client_name: string }

export const SHADES = ['#B9757C', '#D9A6A0', '#C9A27E', '#8E4B5A', '#E3BFB0', '#A9695E']
export const Swatch = ({ s, i }: { s: Service; i: number }) => s.photo
  ? <img className="nail" src={s.photo} alt="" />
  : <span className="nail" style={{ background: SHADES[i % SHADES.length] }} aria-hidden />

function ics(d: Done, address: string) {
  const f = (s: string) => s.slice(0, 19).replace(/[-:]/g, '')
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:aleja', 'BEGIN:VEVENT', `UID:${d.id}@aleja`, `DTSTAMP:${f(new Date().toISOString())}Z`,
    `DTSTART:${f(d.starts_at)}`, `DTEND:${f(d.ends_at)}`, `SUMMARY:${d.service_name} - Aleja Uñas`, `LOCATION:${address.replace(/[,;]/g, '\\$&')}`,
    'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', 'DESCRIPTION:Tu cita', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
  return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(body)
}

export default function Booking() {
  const { data: cfg, error } = useLoad<Config>(() => rpc('public_config'), [], 60000)
  const [sid, setSid] = useState<number>()
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [ok, setOk] = useState(false)
  const [done, setDone] = useState<Done>()
  const request = useRef(crypto.randomUUID())
  const [busy, run] = useBusy()
  const service = cfg?.services.find(s => s.id === sid)
  const slots = useLoad<string[] | null>(() => sid && date ? rpc('public_slots', { p_service: sid, p_date: date }) : Promise.resolve(null), [sid, date], 15000)

  useEffect(() => { if (time && slots.data && !slots.data.includes(time)) setTime('') }, [slots.data, time])
  const next = (id: string) => setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)

  if (error && !cfg) return <p className="center">{error}</p>
  if (!cfg) return <p className="center">Cargando…</p>

  const days = Array.from({ length: cfg.max_days_ahead + 1 }, (_, i) => addDays(asDate(cfg.today), i))
    .filter(d => cfg.open_days?.includes(d.getDay()))

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    run(async () => {
      try {
        setDone(await rpc('public_book', { p_service: sid, p_start: `${date}T${time}:00`, p_name: name, p_phone: phone, p_request: request.current }))
        window.scrollTo(0, 0)
      } catch (err) { slots.reload(); fail(err) }
    })
  }

  return (
    <div className="public">
      <header className="brand">
        <div className="fan" aria-hidden>{SHADES.slice(0, 5).map(c => <span key={c} style={{ background: c }} />)}</div>
        <h1>{cfg.name}</h1>
        {cfg.address && <p>{cfg.address}</p>}
      </header>

      {done ? (
        <main className="ticket">
          <h2>Tu cita quedó reservada</h2>
          <p>{done.client_name}, te esperamos. El spa te confirmará la cita.</p>
          <dl>
            <dt>Servicio</dt><dd>{done.service_name}</dd>
            <dt>Fecha</dt><dd>{fmtDate(done.starts_at, { weekday: 'long', day: 'numeric', month: 'long' })}</dd>
            <dt>Hora</dt><dd>{fmtTime(done.starts_at)} a {fmtTime(done.ends_at)}</dd>
            <dt>Valor</dt><dd>{money(done.price)}</dd>
            <dt>Reserva</dt><dd>#{done.id}</dd>
          </dl>
          <a className="btn" href={ics(done, cfg.address)} download="cita-aleja-unas.ics">Guardar en mi calendario</a>
          {cfg.whatsapp && <a className="btn ghost" target="_blank" rel="noreferrer" href={waLink(cfg.whatsapp,
            `Hola, reservé ${done.service_name} para el ${fmtDate(done.starts_at)} a las ${fmtTime(done.starts_at)} (reserva #${done.id}). Soy ${done.client_name}.`)}>Avisar por WhatsApp</a>}
          <button className="ghost" onClick={() => { setDone(undefined); setTime(''); setSid(undefined); setDate(''); request.current = crypto.randomUUID() }}>Reservar otra cita</button>
        </main>
      ) : (
        <main>
          <section>
            <h2>¿Qué te quieres hacer?</h2>
            <div className="services">
              {cfg.services.map((s, i) => (
                <button key={s.id} className="service" aria-pressed={s.id === sid} onClick={() => { setSid(s.id); setTime(''); next('fecha') }}>
                  <Swatch s={s} i={i} />
                  <span><strong>{s.name}</strong><small>{s.description}</small><span className="meta">{money(s.price)}<em>{fmtDuration(s.duration_min)}</em></span></span>
                </button>
              ))}
              {!cfg.services.length && <p>Pronto publicaremos nuestros servicios.</p>}
            </div>
          </section>

          {service && (
            <section id="fecha">
              <h2>Elige el día</h2>
              <div className="days">
                {days.map(d => (
                  <button key={iso(d)} aria-pressed={iso(d) === date} onClick={() => { setDate(iso(d)); setTime(''); next('hora') }}>
                    <small>{fmtDate(d, { weekday: 'short' })}</small><strong>{d.getDate()}</strong><small>{fmtDate(d, { month: 'short' })}</small>
                  </button>
                ))}
              </div>
            </section>
          )}

          {service && date && (
            <section id="hora">
              <h2>Horas libres</h2>
              {slots.error && <p role="alert">{slots.error}</p>}
              {!slots.data ? <p>Buscando horarios…</p> : slots.data.length === 0 ? <p>No quedan horas ese día para este servicio. Prueba otra fecha.</p> :
                <div className="slots">{slots.data.map(t => <button key={t} aria-pressed={t === time} onClick={() => { setTime(t); next('datos') }}>{fmtTime(t)}</button>)}</div>}
            </section>
          )}

          {service && date && time && (
            <form id="datos" onSubmit={submit}>
              <h2>Tus datos</h2>
              <p className="summary">{service.name}, {fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' })} a las {fmtTime(time)} Valor: {money(service.price)}</p>
              <label>Nombre completo<input required minLength={3} maxLength={80} autoComplete="name" value={name} onChange={e => setName(e.target.value)} /></label>
              <label>Celular<input required type="tel" inputMode="tel" autoComplete="tel" pattern="[0-9+ \(\)\-]{7,18}" value={phone} onChange={e => setPhone(e.target.value)} /></label>
              <label className="check"><input type="checkbox" required checked={ok} onChange={e => setOk(e.target.checked)} />Autorizo el uso de mis datos para gestionar mi cita.</label>
              <button className="btn" disabled={busy}>{busy ? 'Reservando…' : 'Confirmar reserva'}</button>
            </form>
          )}
        </main>
      )}
      <Install />
      <footer><Link to="/admin">Administración</Link></footer>
    </div>
  )
}
