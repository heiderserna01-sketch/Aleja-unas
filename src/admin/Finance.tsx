import { useState } from 'react'
import { addDays, Appt, fmtDate, iso, Method, METHOD, money, monday, rpc } from '../lib/api'
import { useLoad } from '../lib/ui'
import { Bars, group, Report, Stat, useRange } from './shared'
import ApptModal from './ApptModal'

export default function Finance() {
  const { from, to, picker } = useRange('month')
  const rep = useLoad<Report>(() => rpc('admin_report', { p_from: from, p_to: to }), [from, to])
  const now = new Date()
  const hist = useLoad<Report>(() => rpc('admin_report', { p_from: iso(new Date(now.getFullYear(), now.getMonth() - 5, 1)), p_to: iso(now) }), [iso(now)], 60000)
  const pending = useLoad<Appt[]>(() => rpc('admin_pending'), [])
  const dash = useLoad<any>(() => rpc('admin_dashboard'), [])
  const [open, setOpen] = useState<Appt>()
  const r = rep.data, h = hist.data
  if (rep.error) return <p role="alert">{rep.error}</p>
  if (!r || !h || !dash.data) return <p>Cargando…</p>
  return (
    <>
      <h1>Finanzas</h1>
      <p>Solo cuenta como ingreso el dinero que ya recibiste.</p>
      <div className="stats money">
        <Stat label="Hoy" value={money(dash.data.today)} /><Stat label="Semana" value={money(dash.data.week)} />
        <Stat label="Mes" value={money(dash.data.month)} /><Stat label="Histórico" value={money(dash.data.all_time)} />
      </div>
      <h2>Comparativos</h2>
      <div className="grid">
        <Bars title="Últimos 14 días" isMoney data={group(h.by_day.filter(d => d.date >= iso(addDays(now, -13))), 'day', 'income')} />
        <Bars title="Últimas 8 semanas" isMoney data={group(h.by_day.filter(d => d.date >= iso(addDays(monday(now), -49))), 'week', 'income')} />
        <Bars title="Últimos 6 meses" isMoney data={group(h.by_day, 'month', 'income')} />
      </div>
      <div className="bar"><h2>Detalle del periodo</h2>{picker}</div>
      <div className="stats">
        <Stat label="Recibido" value={money(r.income)} /><Stat label="Descuentos" value={money(r.discounts)} />
        {Object.entries(METHOD).map(([k, v]) => <Stat key={k} label={v} value={money(r.by_method[k] ?? 0)} />)}
      </div>
      <section className="panel scroll"><h3>Ingresos por servicio</h3>
        <table><thead><tr><th>Servicio</th><th>Ingresos</th></tr></thead><tbody>{r.by_service.map(s => <tr key={s.name}><td>{s.name}</td><td>{money(s.income)}</td></tr>)}</tbody></table></section>
      <section className="panel scroll"><h3>Pagos recibidos</h3>
        {!r.payments.length ? <p>No hay pagos en este periodo.</p> :
          <table><thead><tr><th>Fecha</th><th>Cliente</th><th>Servicio</th><th>Método</th><th>Valor</th></tr></thead>
            <tbody>{r.payments.map(p => <tr key={p.id}><td>{fmtDate(p.date)}</td><td>{p.client_name}</td><td>{p.service_name}</td><td>{METHOD[p.method as Method]}</td><td>{money(p.amount)}</td></tr>)}</tbody></table>}</section>
      <section className="panel"><h3>Pagos pendientes (todas las fechas)</h3>
        {!pending.data?.length && <p>No hay saldos por cobrar.</p>}
        <ul className="list">{pending.data?.map(a => <li key={a.id}><button className="row" onClick={() => setOpen(a)}>
          <span><strong>{a.client_name}</strong><small>{a.service_name}, {fmtDate(a.starts_at)}</small></span><span>{money(a.price - a.discount - a.paid)}<small>{a.paid ? `Abonó ${money(a.paid)}` : 'Sin abonos'}</small></span></button></li>)}</ul></section>
      {open && <ApptModal appt={open} onClose={() => setOpen(undefined)} />}
    </>
  )
}
