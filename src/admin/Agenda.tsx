import { useState } from 'react'
import { addDays, Appt, cancelledBy, fmtDate, fmtTime, iso, monday, rpc, Status, STATUS } from '../lib/api'
import { useLoad } from '../lib/ui'
import ApptModal from './ApptModal'
import HourToggles from './HourToggles'

type View = 'month' | 'history'

export default function Agenda() {
  const [view, setView] = useState<View>('month')
  // El día elegido en el mes: debajo del calendario salen sus citas y sus horas.
  const [cursor, setCursor] = useState(new Date())
  const [open, setOpen] = useState<{ appt?: Appt; date?: string }>()
  const [filter, setFilter] = useState<Status | ''>('')
  const [q, setQ] = useState('')

  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
  const [from, days] = view === 'month' ? [monday(first), 42] : [addDays(new Date(), -365), 730]
  const { data = [], error } = useLoad<Appt[]>(() => rpc('admin_appointments', { p_from: iso(from), p_to: iso(addDays(from, days - 1)) }), [iso(from), days])
  const cfg = useLoad<any>(() => rpc('admin_config'), [], 60000)
  const list = Array.from({ length: view === 'month' ? days : 0 }, (_, i) => addDays(from, i))
  // El calendario no muestra las canceladas; esas quedan en el historial.
  const of = (d: Date) => data.filter(a => a.status !== 'cancelled' && a.starts_at.startsWith(iso(d)))
  const step = (n: number) => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + n, 1))
  const blocked = (d: Date) => cfg.data?.blocks.some((b: any) => b.starts_at.slice(0, 10) <= iso(d) && b.ends_at.slice(0, 10) >= iso(d))
  const title = view === 'month' ? fmtDate(cursor, { month: 'long', year: 'numeric' }) : 'Historial de citas (un año atrás y adelante)'

  return (
    <>
      <div className="bar"><h1>Agenda</h1><button className="btn" onClick={() => setOpen({ date: iso(view === 'month' ? cursor : new Date()) })}>Nueva cita</button></div>
      <div className="bar">
        <div className="seg">{([['month', 'Mes'], ['history', 'Historial']] as const).map(([k, t]) => <button key={k} aria-pressed={view === k} onClick={() => setView(k)}>{t}</button>)}</div>
        {view !== 'history' && <div className="seg"><button onClick={() => step(-1)}>Anterior</button><button onClick={() => setCursor(new Date())}>Hoy</button><button onClick={() => step(1)}>Siguiente</button></div>}
      </div>
      <h2>{title}</h2>
      <p className="legend">{Object.entries(STATUS).filter(([k]) => view === 'history' || k !== 'cancelled').map(([k, v]) => <span key={k} className={'tag ' + k}>{v}</span>)}</p>
      {error && <p role="alert">{error}</p>}

      {view === 'month' && <>
        <div className="month">
          {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map(d => <b key={d}>{d}</b>)}
          {list.map(d => (
            <button key={iso(d)} aria-pressed={iso(d) === iso(cursor)} className={(d.getMonth() !== cursor.getMonth() ? 'other ' : '') + (iso(d) === iso(new Date()) ? 'today' : '')} onClick={() => setCursor(d)}>
              <span>{d.getDate()}</span>
              {of(d).slice(0, 3).map(a => <i key={a.id} className={'tag ' + a.status}>{a.starts_at.slice(11, 16)} {a.client_name.split(' ')[0]}</i>)}
              {of(d).length > 3 && <small>+{of(d).length - 3}</small>}
              {blocked(d) && <small>Bloqueos</small>}
            </button>))}
        </div>

        <h2>{fmtDate(cursor, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
        {!of(cursor).length && <p>No hay citas este día.</p>}
        <ul className="list">{of(cursor).map(a => <li key={a.id}><button className="row" onClick={() => setOpen({ appt: a })}><span><strong>{a.client_name}</strong><small>{a.service_name}</small></span>
          <span>{fmtTime(a.starts_at)}<small className={'tag ' + a.status}>{STATUS[a.status]}</small></span></button></li>)}</ul>
        {cfg.data && <HourToggles day={iso(cursor)} cfg={cfg.data} appts={of(cursor)} />}
      </>}

      {view === 'history' && <>
        <div className="bar">
          <input type="search" placeholder="Buscar cliente o servicio" value={q} onChange={e => setQ(e.target.value)} />
          <select aria-label="Estado" value={filter} onChange={e => setFilter(e.target.value as Status)}><option value="">Todos los estados</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>
        <ul className="list panel">{[...data].reverse().filter(a => (!filter || a.status === filter) && `${a.client_name} ${a.service_name} ${a.phone}`.toLowerCase().includes(q.toLowerCase())).map(a =>
          <li key={a.id}><button className="row" onClick={() => setOpen({ appt: a })}><span><strong>{a.client_name}</strong><small>{a.service_name}</small>{a.status === 'cancelled' && <small>{cancelledBy(a)}</small>}</span>
            <span>{fmtDate(a.starts_at, { day: 'numeric', month: 'short', year: 'numeric' })}, {fmtTime(a.starts_at)}<small className={'tag ' + a.status}>{STATUS[a.status]}</small></span></button></li>)}</ul>
      </>}
      {open && <ApptModal {...open} onClose={() => setOpen(undefined)} />}
    </>
  )
}
