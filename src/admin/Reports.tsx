import { useState } from 'react'
import { fmtDate, Method, METHOD, money, rpc } from '../lib/api'
import { fail, useLoad } from '../lib/ui'
import { Bars, group, Group, Report, Stat, useRange } from './shared'

export default function Reports() {
  const { from, to, picker } = useRange('month')
  const [by, setBy] = useState<Group>('day')
  const { data: r, error } = useLoad<Report>(() => rpc('admin_report', { p_from: from, p_to: to }), [from, to])
  if (error) return <p role="alert">{error}</p>
  const incomes = r ? group(r.by_day, by, 'income') : []
  const counts = r ? group(r.by_day, by, 'count') : []
  const weekdays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((label, i) => ({ label, value: r?.by_day.filter(d => (new Date(d.date + 'T00:00').getDay() + 6) % 7 === i).reduce((s, d) => s + d.count, 0) ?? 0 }))
  const months = r ? group(r.by_day, 'month', 'income') : []

  const tables = () => {
    const rr = r!
    return [
      { name: 'Resumen', head: ['Indicador', 'Valor'], rows: [['Ingresos recibidos', rr.income], ['Por cobrar', rr.pending], ['Descuentos', rr.discounts], ['Citas', rr.total], ['Completadas', rr.status.completed ?? 0], ['Canceladas', rr.status.cancelled ?? 0]] },
      { name: by === 'day' ? 'Por día' : by === 'week' ? 'Por semana' : 'Por mes', head: ['Periodo', 'Ingresos', 'Citas'], rows: incomes.map((x, i) => [x.label, x.value, counts[i].value]) },
      { name: 'Servicios', head: ['Servicio', 'Citas', 'Ingresos'], rows: rr.by_service.map(s => [s.name, s.count, s.income]) },
      { name: 'Demanda', head: ['Día', 'Citas'], rows: weekdays.map(w => [w.label, w.value]) },
      { name: 'Ingresos', head: ['Fecha', 'Cliente', 'Servicio', 'Método', 'Valor'], rows: rr.payments.map(p => [p.date, p.client_name, p.service_name, METHOD[p.method as Method], p.amount]) },
    ] as { name: string; head: string[]; rows: (string | number)[][] }[]
  }
  const file = `aleja-unas_${from}_a_${to}`
  const excel = async () => {
    const { default: write } = await import('write-excel-file/browser')
    await write(tables().map(t => ({
      sheet: t.name, columns: t.head.map(() => ({ width: 22 })),
      data: [t.head.map(value => ({ value, fontWeight: 'bold' as const })), ...t.rows.map(row => row.map(value => ({ value })))],
    }))).toFile(file + '.xlsx')
  }
  const pdf = async () => {
    const [{ jsPDF }, { default: table }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
    const doc = new jsPDF()
    doc.setFontSize(16); doc.text('Aleja Uñas', 14, 16)
    doc.setFontSize(10); doc.text(`Reporte del ${from} al ${to}`, 14, 23)
    let y = 30
    for (const t of tables()) {
      if (y > 260) { doc.addPage(); y = 16 }
      doc.setFontSize(12); doc.text(t.name, 14, y)
      const cash = t.head.map(h => h === 'Valor' || h === 'Ingresos')
      table(doc, { startY: y + 3, head: [t.head], headStyles: { fillColor: [169, 100, 108] },
        body: t.rows.map(row => row.map((v, i) => typeof v === 'number' && (cash[i] && t.name !== 'Resumen' || t.name === 'Resumen' && i === 1 && /Ingresos|cobrar|Desc/.test(String(row[0]))) ? money(v) : v)) })
      y = (doc as any).lastAutoTable.finalY + 12
    }
    doc.save(file + '.pdf')
  }

  return (
    <>
      <div className="bar"><h1>Reportes</h1><div className="seg"><button disabled={!r} onClick={() => pdf().catch(fail)}>Exportar PDF</button><button disabled={!r} onClick={() => excel().catch(fail)}>Exportar Excel</button></div></div>
      <div className="bar">{picker}<div className="seg">{([['day', 'Diario'], ['week', 'Semanal'], ['month', 'Mensual']] as const).map(([k, t]) => <button key={k} aria-pressed={by === k} onClick={() => setBy(k)}>{t}</button>)}</div></div>
      <p>Del {fmtDate(from)} al {fmtDate(to)}. Para comparar meses, elige un rango que los incluya y la vista mensual.</p>
      {!r ? <p>Cargando…</p> : <>
        <div className="stats"><Stat label="Ingresos" value={money(r.income)} /><Stat label="Citas" value={r.total} /><Stat label="Canceladas" value={r.status.cancelled ?? 0} /></div>
        <div className="grid">
          <Bars title="Ganancias" isMoney data={incomes} />
          <Bars title="Cantidad de citas" data={counts} />
          <Bars title="Días de mayor demanda" data={weekdays} />
        </div>
        {months.length > 1 && <section className="panel scroll"><h3>Comparación entre meses</h3>
          <table><thead><tr><th>Mes</th><th>Ingresos</th><th>Cambio</th></tr></thead><tbody>{months.map((m, i) => <tr key={m.label}><td>{m.label}</td><td>{money(m.value)}</td><td>{i && months[i - 1].value ? `${Math.round((m.value / months[i - 1].value - 1) * 100)} %` : 'Sin dato'}</td></tr>)}</tbody></table></section>}
        <section className="panel scroll"><h3>Servicios más vendidos</h3>
          <table><thead><tr><th>Servicio</th><th>Citas</th><th>Ingresos</th></tr></thead><tbody>{r.by_service.map(s => <tr key={s.name}><td>{s.name}</td><td>{s.count}</td><td>{money(s.income)}</td></tr>)}</tbody></table></section>
        <section className="panel scroll"><h3>Historial de ingresos</h3>
          <table><thead><tr><th>Fecha</th><th>Cliente</th><th>Método</th><th>Valor</th></tr></thead><tbody>{r.payments.map(p => <tr key={p.id}><td>{fmtDate(p.date)}</td><td>{p.client_name}</td><td>{METHOD[p.method as Method]}</td><td>{money(p.amount)}</td></tr>)}</tbody></table></section>
      </>}
    </>
  )
}
