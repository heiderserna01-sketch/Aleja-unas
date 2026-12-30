import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Appt, fmtDate, fmtTime, iso, money, rpc, STATUS } from '../lib/api'
import { changed, toast, useBusy, useLoad } from '../lib/ui'
import { Bars, group, Report, Stat, useRange } from './shared'
import ApptModal from './ApptModal'

export default function Dashboard() {
  const dash = useLoad<any>(() => rpc('admin_dashboard'), [])
  const today = iso(new Date())
  const day = useLoad<Report>(() => rpc('admin_report', { p_from: today, p_to: today }), [today])
  const { from, to, picker } = useRange('week')
  const rep = useLoad<Report>(() => rpc('admin_report', { p_from: from, p_to: to }), [from, to])
  const [open, setOpen] = useState<Appt>()
  const [busy, run] = useBusy()
  const confirmAppt = (a: Appt) => run(async () => {
    await rpc('admin_set_status', { p_id: a.id, p_status: 'confirmed' }); toast('Cita confirmada'); changed()
  })
  const d = dash.data, r = rep.data, t = day.data
  if (dash.error) return <p role="alert">{dash.error}</p>
  if (!d || !r || !t) return <p>Cargando…</p>
  return (
    <>
      <h1>Hoy, {fmtDate(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}</h1>
      <div className="stats money">
        <Stat label="Ganado hoy" value={money(d.today)} />
        <Stat label="Esta semana" value={money(d.week)} />
        <Stat label="Este mes" value={money(d.month)} />
        <Stat label="Histórico" value={money(d.all_time)} />
      </div>
      <div className="stats">
        <Stat label="Citas hoy" value={t.total} />
        <Stat label="Pendientes hoy" value={t.status.pending ?? 0} />
        <Stat label="Confirmadas hoy" value={t.status.confirmed ?? 0} />
        <Stat label="Completadas hoy" value={t.status.completed ?? 0} />
        <Stat label="Canceladas hoy" value={t.status.cancelled ?? 0} />
        <Stat label="Horas libres hoy" value={d.free_today} hint="Inicios posibles para 60 min" />
      </div>

      <section className="panel">
        <h2>Próximas citas</h2>
        {!d.upcoming.length && <p>No hay citas por venir. <Link to="/admin/agenda">Crea una en la agenda.</Link></p>}
        <ul className="list">{(d.upcoming as Appt[]).map(a => (
          <li key={a.id}><button className="row" onClick={() => setOpen(a)}>
            <span><strong>{a.client_name}</strong><small>{a.service_name}</small></span>
            <span>{fmtDate(a.starts_at)}, {fmtTime(a.starts_at)}<small className={'tag ' + a.status}>{STATUS[a.status]}</small></span>
          </button>
          {a.status === 'pending' && <button className="btn" disabled={busy} onClick={() => confirmAppt(a)}>Confirmar</button>}</li>))}</ul>
      </section>

      <div className="bar"><h2>Resumen del periodo</h2>{picker}</div>
      <div className="stats">
        <Stat label="Ingresos" value={money(r.income)} />
        <Stat label="Por cobrar" value={money(r.pending)} />
        <Stat label="Promedio por cita pagada" value={money(r.avg_ticket)} />
        <Stat label="Citas" value={r.total} hint={`${r.status.completed ?? 0} completadas, ${r.status.cancelled ?? 0} canceladas`} />
        <Stat label="Clientes nuevos" value={r.new_clients} />
        <Stat label="Clientes recurrentes" value={r.returning_clients} />
      </div>
      <div className="grid">
        <Bars title="Ingresos por día" isMoney data={group(r.by_day, 'day', 'income')} />
        <Bars title="Citas por día" data={group(r.by_day, 'day', 'count')} />
      </div>
      <section className="panel">
        <h2>Servicios más vendidos</h2>
        {!r.by_service.length ? <p>Sin citas en este periodo.</p> :
          <table><thead><tr><th>Servicio</th><th>Citas</th><th>Ingresos</th></tr></thead>
            <tbody>{r.by_service.map(s => <tr key={s.name}><td>{s.name}</td><td>{s.count}</td><td>{money(s.income)}</td></tr>)}</tbody></table>}
      </section>
      {open && <ApptModal appt={open} onClose={() => setOpen(undefined)} />}
    </>
  )
}
