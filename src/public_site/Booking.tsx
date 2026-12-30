import { PushButton } from '../lib/push'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { addDays, asDate, fmtDate, fmtDuration, fmtTime, iso, price as priceText, rpc, waLink } from '../lib/api'
import { fail, useBusy, useLoad } from '../lib/ui'
import { Link } from 'react-router-dom'
import { Config, Page, useConfig, useSession } from './shared'

interface Done { id: number; service_name: string; starts_at: string; ends_at: string; price: number; client_name: string }

function ics(d: Done, address: string) {
  const f = (s: string) => s.slice(0, 19).replace(/[-:]/g, '')
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:aleja', 'BEGIN:VEVENT', `UID:${d.id}@aleja`, `DTSTAMP:${f(new Date().toISOString())}Z`,
    `DTSTART:${f(d.starts_at)}`, `DTEND:${f(d.ends_at)}`, `SUMMARY:${d.service_name} - Aleja Uñas`, `LOCATION:${address.replace(/[,;]/g, '\\$&')}`,
    'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', 'DESCRIPTION:Tu cita', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
  return URL.createObjectURL(new Blob([body], { type: 'text/calendar;charset=utf-8' }))
}

// La app instalada ignora las descargas en muchos celulares; este enlace sí abre el calendario.
function googleCalendar(d: Done, address: string) {
  const f = (s: string) => s.slice(0, 19).replace(/[-:]/g, '')
  return 'https://calendar.google.com/calendar/render?' + new URLSearchParams({ action: 'TEMPLATE',
    text: `${d.service_name} - Aleja Uñas`, dates: `${f(d.starts_at)}/${f(d.ends_at)}`, ctz: 'America/Bogota', location: address })
}

export default function Booking() {
  const { data: cfg, error } = useConfig()
  const session = useSession()
  if (!cfg || session === undefined) return <p className="center">{error || 'Cargando…'}</p>
  return <Page cfg={cfg}><Form cfg={cfg} session={session} /></Page>
}

function Form({ cfg, session }: { cfg: Config; session: Session | null }) {
  const [params] = useSearchParams()
  const meta = session?.user.user_metadata
  const [sids, setSids] = useState<number[]>(() => Number(params.get('servicio')) ? [Number(params.get('servicio'))] : [])
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [name, setName] = useState<string>(meta?.name ?? '')
  const [phone, setPhone] = useState<string>(meta?.phone ?? '')
  const [ok, setOk] = useState(false)
  const [done, setDone] = useState<Done>()
  const request = useRef(crypto.randomUUID())
  const [busy, run] = useBusy()
  const chosen = sids.flatMap(id => cfg.services.find(s => s.id === id) ?? [])
  const ids = chosen.map(s => s.id), some = ids.length > 0
  const duration = chosen.reduce((t, s) => t + s.duration_min, 0), price = chosen.reduce((t, s) => t + s.price, 0)
  const unpriced = chosen.some(s => !s.price)
  const total = priceText(price) + (price && unpriced ? ' + a convenir' : '')
  const toggle = (id: number) => { setSids(ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id].slice(0, 5)); setTime('') }
  const slots = useLoad<string[] | null>(() => some && date ? rpc('public_slots_many', { p_services: ids, p_date: date }) : Promise.resolve(null), [ids.join(), date], 15000)

  const blocked = useLoad<boolean>(() => date ? rpc('public_day_blocked', { p_date: date }) : Promise.resolve(false), [date], 15000)

  useEffect(() => { if (time && slots.data && !slots.data.includes(time)) setTime('') }, [slots.data, time])
  const next = (id: string) => setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)

  const days = Array.from({ length: cfg.max_days_ahead + 1 }, (_, i) => addDays(asDate(cfg.today), i))
    .filter(d => cfg.open_days?.includes(d.getDay()))

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    run(async () => {
      try {
        setDone(await rpc('client_book_many', { p_services: ids, p_start: `${date}T${time}:00`, p_name: name, p_phone: phone, p_request: request.current }))
        window.scrollTo(0, 0)
      } catch (err) { slots.reload(); fail(err) }
    })
  }

  const day = date ? fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' }) : ''
  const groups = [['Mañana', slots.data?.filter(t => t < '12:00') ?? []], ['Tarde', slots.data?.filter(t => t >= '12:00') ?? []]] as const

  return (
    <div className="public">
      {done ? (
        <main className="ticket">
          <h2>Tu cita quedó reservada</h2>
          <p>{done.client_name}, te esperamos. El spa te confirmará la cita.</p>
          <PushButton what="saber cuando la confirmen" />
          <dl>
            <dt>Servicio</dt><dd>{done.service_name}</dd>
            <dt>Fecha</dt><dd>{fmtDate(done.starts_at, { weekday: 'long', day: 'numeric', month: 'long' })}</dd>
            <dt>Hora</dt><dd>{fmtTime(done.starts_at)} a {fmtTime(done.ends_at)}</dd>
            <dt>Valor</dt><dd>{priceText(done.price)}</dd>
            <dt>Reserva</dt><dd>#{done.id}</dd>
          </dl>
          <a className="btn" target="_blank" rel="noreferrer" href={googleCalendar(done, cfg.address)}>Guardar en Google Calendar</a>
          <a className="btn ghost" href={ics(done, cfg.address)} download="cita-aleja-unas.ics">Otro calendario (iPhone, Outlook)</a>
          {cfg.whatsapp && <a className="btn ghost" target="_blank" rel="noreferrer" href={waLink(cfg.whatsapp,
            `Hola, reservé ${done.service_name} para el ${fmtDate(done.starts_at)} a las ${fmtTime(done.starts_at)} (reserva #${done.id}). Soy ${done.client_name}.`)}>Avisar por WhatsApp</a>}
          <Link className="btn ghost" to="/cuenta">Ver mis citas</Link>
          <button className="ghost" onClick={() => { setDone(undefined); setTime(''); setSids([]); setDate(''); request.current = crypto.randomUUID() }}>Reservar otra cita</button>
        </main>
      ) : (
        <form className="booking" onSubmit={e => { e.preventDefault(); if (some && date && time) submit(e); else fail(new Error('Elige el servicio, el día y la hora.')) }}>
          <main>
            <h1>Reserva tu cita</h1>
            <h2>Servicios</h2>
            <p>Puedes marcar varios, hasta 5.</p>
            <div className="choices">
              {cfg.services.map(s => (
                <button type="button" key={s.id} aria-pressed={ids.includes(s.id)} disabled={ids.length >= 5 && !ids.includes(s.id)} onClick={() => toggle(s.id)}>
                  <strong>{s.name}</strong><small>{priceText(s.price)}, {fmtDuration(s.duration_min)}</small>
                </button>
              ))}
            </div>

            <h2>Día</h2>
            <div className="days">
              {days.map(d => (
                <button type="button" key={iso(d)} aria-pressed={iso(d) === date} onClick={() => { setDate(iso(d)); setTime('') }}>
                  <small>{fmtDate(d, { weekday: 'short' })}</small><strong>{d.getDate()}</strong><small>{fmtDate(d, { month: 'short' })}</small>
                </button>
              ))}
            </div>

            <h2>Hora</h2>
            {date && blocked.data ? <p role="status">No hay servicios disponibles para este día. Elige otra fecha.</p> :
              !some || !date ? <p>Elige el servicio y el día para ver las horas libres.</p> : slots.error ? <p role="alert">{slots.error}</p> :
              !slots.data ? <p>Buscando horarios…</p> : slots.data.length === 0 ? <p>No quedan horas seguidas ese día para lo que elegiste. Prueba otra fecha o quita un servicio.</p> :
                groups.map(([label, list]) => list.length > 0 && (
                  <div key={label}>
                    <h3>{label}</h3>
                    <div className="slots">{list.map(t => <button type="button" key={t} aria-pressed={t === time} onClick={() => setTime(t)}>{fmtTime(t)}</button>)}</div>
                  </div>))}

            <h2>Tus datos</h2>
            <div className="person">
              <label>Nombre completo<input required minLength={3} maxLength={80} autoComplete="name" value={name} onChange={e => setName(e.target.value)} /></label>
              <label>Celular<input required type="tel" inputMode="tel" autoComplete="tel" pattern="[0-9+ \(\)\-]{7,18}" value={phone} onChange={e => setPhone(e.target.value)} /></label>
              <label className="check"><input type="checkbox" required checked={ok} onChange={e => setOk(e.target.checked)} />Autorizo el uso de mis datos para gestionar mi cita.</label>
            </div>
          </main>

          <aside className={'order' + (some ? ' has' : '')}>
            <h2>Tu cita</h2>
            {some && <>
              <dl>
                <dt>{chosen.length > 1 ? 'Servicios' : 'Servicio'}</dt><dd>{chosen.map(s => <span key={s.id} className="line">{s.name}</span>)}</dd>
                <dt>Duración</dt><dd>{fmtDuration(duration)}</dd>
                <dt>Día</dt><dd>{day || 'Por elegir'}</dd>
                <dt>Hora</dt><dd>{time ? fmtTime(time) : 'Por elegir'}</dd>
              </dl>
              <p className="total"><span>Valor</span><strong>{total}</strong></p>
            </>}
            <button className="btn" disabled={busy}>{busy ? 'Reservando…' : 'Confirmar reserva'}</button>
          </aside>
        </form>
      )}
    </div>
  )
}
