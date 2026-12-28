import { useState } from 'react'
import { addDays, Appt, asDate, fmtDate, fmtTime, iso, monday, rpc, Status, STATUS } from '../lib/api'
import { useLoad } from '../lib/ui'
import ApptModal from './ApptModal'

type View = 'day' | 'week' | 'month' | 'history'
const HOUR = 64

export default function Agenda() {
  const [view, setView] = useState<View>(() => innerWidth < 700 ? 'day' : 'week')
  const [cursor, setCursor] = useState(new Date())
  const [open, setOpen] = useState<{ appt?: Appt; date?: string }>()
  const [filter, setFilter] = useState<Status | ''>('')
  const [q, setQ] = useState('')

  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
  const [from, days] = view === 'day' ? [cursor, 1] : view === 'week' ? [monday(cursor), 7] : view === 'month' ? [monday(first), 42]
    : [addDays(new Date(), -365), 730]
  const { data = [], error } = useLoad<Appt[]>(() => rpc('admin_appointments', { p_from: iso(from), p_to: iso(addDays(from, days - 1)) }), [iso(from), days])
  const cfg = useLoad<any>(() => rpc('admin_config'), [], 60000)
  const list = Array.from({ length: view === 'history' ? 0 : days }, (_, i) => addDays(from, i))
  const of = (d: Date) => data.filter(a => a.starts_at.startsWith(iso(d)))
  const step = (n: number) => setCursor(view === 'month' ? new Date(cursor.getFullYear(), cursor.getMonth() + n, 1) : addDays(cursor, n * (view === 'week' ? 7 : 1)))

  const hours = cfg.data?.hours ?? []
  const h0 = Math.min(8, ...hours.filter((h: any) => h.is_open).map((h: any) => +h.open_time.slice(0, 2)), ...data.map(a => +a.starts_at.slice(11, 13)))
  const h1 = Math.max(19, ...hours.filter((h: any) => h.is_open).map((h: any) => Math.ceil(+h.close_time.slice(0, 2) + +h.close_time.slice(3, 5) / 60)), ...data.map(a => +a.ends_at.slice(11, 13) + 1))
  const y = (s: string) => ((+s.slice(11, 13) - h0) + +s.slice(14, 16) / 60) * HOUR

  const title = view === 'month' ? fmtDate(cursor, { month: 'long', year: 'numeric' }) : view === 'week' ? `${fmtDate(from, { day: 'numeric', month: 'short' })} a ${fmtDate(addDays(from, 6), { day: 'numeric', month: 'short' })}`
    : view === 'day' ? fmtDate(cursor, { weekday: 'long', day: 'numeric', month: 'long' }) : 'Historial de citas (un año atrás y adelante)'

  return (
    <>
      <div className="bar"><h1>Agenda</h1><button className="btn" onClick={() => setOpen({ date: iso(view === 'day' ? cursor : new Date()) })}>Nueva cita</button></div>
      <div className="bar">
        <div className="seg">{([['day', 'Día'], ['week', 'Semana'], ['month', 'Mes'], ['history', 'Historial']] as const).map(([k, t]) => <button key={k} aria-pressed={view === k} onClick={() => setView(k)}>{t}</button>)}</div>
        {view !== 'history' && <div className="seg"><button onClick={() => step(-1)}>Anterior</button><button onClick={() => setCursor(new Date())}>Hoy</button><button onClick={() => step(1)}>Siguiente</button></div>}
      </div>
      <h2>{title}</h2>
      <p className="legend">{Object.entries(STATUS).map(([k, v]) => <span key={k} className={'tag ' + k}>{v}</span>)}</p>
      {error && <p role="alert">{error}</p>}

      {(view === 'day' || view === 'week') && (
        <div className="calendar"><div className="cal" style={{ gridTemplateColumns: `56px repeat(${days}, minmax(${days > 1 ? 96 : 0}px, 1fr))` }}>
          <div />{list.map(d => <button key={iso(d)} className={'dayhead' + (iso(d) === iso(new Date()) ? ' today' : '')} onClick={() => { setCursor(d); setView('day') }}>{fmtDate(d, { weekday: 'short', day: 'numeric' })}</button>)}
          <div className="hours">{Array.from({ length: h1 - h0 }, (_, i) => <span key={i} style={{ height: HOUR }}>{fmtTime(`${String(h0 + i).padStart(2, '0')}:00`).replace(':00', '')}</span>)}</div>
          {list.map(d => {
            const h = hours[d.getDay()]
            const shade = (a: string, b: string, label: string, key: string) => {
              const top = Math.max(0, y(`${iso(d)}T${a}`)), bottom = Math.min((h1 - h0) * HOUR, y(`${iso(d)}T${b}`))
              return bottom > top ? <div key={key} className="closed" style={{ top, height: bottom - top }}>{label}</div> : null
            }
            return (
              <div key={iso(d)} className="col" style={{ height: (h1 - h0) * HOUR }} onClick={e => {
                const min = Math.floor((e.clientY - e.currentTarget.getBoundingClientRect().top) / HOUR * 4) * 15 + h0 * 60
                setOpen({ date: `${iso(d)}T${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}` })
              }}>
                {h && !h.is_open && shade('00:00', '23:59', 'No laboral', 'off')}
                {h?.is_open && shade('00:00', h.open_time.slice(0, 5), '', 'am')}
                {h?.is_open && shade(h.close_time.slice(0, 5), '23:59', '', 'pm')}
                {h?.is_open && h.break_start && shade(h.break_start.slice(0, 5), h.break_end.slice(0, 5), 'Descanso', 'br')}
                {cfg.data?.blocks.filter((b: any) => asDate(b.starts_at) < addDays(asDate(iso(d)), 1) && asDate(b.ends_at) > asDate(iso(d))).map((b: any) =>
                  shade(b.starts_at.slice(0, 10) < iso(d) ? '00:00' : b.starts_at.slice(11, 16), b.ends_at.slice(0, 10) > iso(d) ? '23:59' : b.ends_at.slice(11, 16), b.reason || 'Bloqueado', 'b' + b.id))}
                {of(d).filter(a => a.status !== 'cancelled').map(a => (
                  <button key={a.id} className={'event ' + a.status} style={{ top: y(a.starts_at), height: Math.max(30, a.duration_min / 60 * HOUR - 2) }} onClick={e => { e.stopPropagation(); setOpen({ appt: a }) }}>
                    <strong>{a.client_name}</strong><span>{fmtTime(a.starts_at)} {a.service_name}</span>
                  </button>))}
              </div>)
          })}
        </div></div>
      )}
      {view === 'day' && of(cursor).some(a => a.status === 'cancelled') && <>
        <h3>Canceladas</h3>
        <ul className="list">{of(cursor).filter(a => a.status === 'cancelled').map(a => <li key={a.id}><button className="row" onClick={() => setOpen({ appt: a })}><span>{a.client_name}<small>{a.service_name}</small></span><span>{fmtTime(a.starts_at)}</span></button></li>)}</ul>
      </>}

      {view === 'month' && (
        <div className="month">
          {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map(d => <b key={d}>{d}</b>)}
          {list.map(d => (
            <button key={iso(d)} className={(d.getMonth() !== cursor.getMonth() ? 'other ' : '') + (iso(d) === iso(new Date()) ? 'today' : '')} onClick={() => { setCursor(d); setView('day') }}>
              <span>{d.getDate()}</span>
              {of(d).slice(0, 3).map(a => <i key={a.id} className={'tag ' + a.status}>{a.starts_at.slice(11, 16)} {a.client_name.split(' ')[0]}</i>)}
              {of(d).length > 3 && <small>+{of(d).length - 3}</small>}
            </button>))}
        </div>
      )}

      {view === 'history' && <>
        <div className="bar">
          <input type="search" placeholder="Buscar cliente o servicio" value={q} onChange={e => setQ(e.target.value)} />
          <select aria-label="Estado" value={filter} onChange={e => setFilter(e.target.value as Status)}><option value="">Todos los estados</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>
        <ul className="list panel">{[...data].reverse().filter(a => (!filter || a.status === filter) && `${a.client_name} ${a.service_name} ${a.phone}`.toLowerCase().includes(q.toLowerCase())).map(a =>
          <li key={a.id}><button className="row" onClick={() => setOpen({ appt: a })}><span><strong>{a.client_name}</strong><small>{a.service_name}</small></span>
            <span>{fmtDate(a.starts_at, { day: 'numeric', month: 'short', year: 'numeric' })}, {fmtTime(a.starts_at)}<small className={'tag ' + a.status}>{STATUS[a.status]}</small></span></button></li>)}</ul>
      </>}
      {open && <ApptModal {...open} onClose={() => setOpen(undefined)} />}
    </>
  )
}
