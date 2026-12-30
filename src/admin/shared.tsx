import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { addDays, asDate, fmtDate, iso, money, monday } from '../lib/api'

export interface Report {
  income: number; discounts: number; pending: number; total: number; status: Record<string, number>; avg_ticket: number
  new_clients: number; returning_clients: number
  by_day: { date: string; income: number; count: number }[]
  by_service: { name: string; count: number; income: number }[]
  by_method: Record<string, number>
  payments: { id: number; paid_at: string; date: string; client_name: string; service_name: string; method: string; amount: number }[]
}

export type Preset = 'day' | 'week' | 'month' | 'custom'
export function useRange(initial: Preset = 'month') {
  const [preset, setPreset] = useState<Preset>(initial)
  const today = new Date()
  const [custom, setCustom] = useState<[string, string]>([iso(addDays(today, -29)), iso(today)])
  const range: [string, string] = preset === 'day' ? [iso(today), iso(today)]
    : preset === 'week' ? [iso(monday(today)), iso(addDays(monday(today), 6))]
    : preset === 'month' ? [iso(new Date(today.getFullYear(), today.getMonth(), 1)), iso(new Date(today.getFullYear(), today.getMonth() + 1, 0))]
    : custom
  const picker = (
    <div className="range">
      <div className="seg">{([['day', 'Día'], ['week', 'Semana'], ['month', 'Mes'], ['custom', 'Rango']] as const).map(([k, t]) =>
        <button key={k} aria-pressed={preset === k} onClick={() => setPreset(k)}>{t}</button>)}</div>
      {preset === 'custom' && <>
        <input type="date" aria-label="Desde" value={custom[0]} max={custom[1]} onChange={e => e.target.value && setCustom([e.target.value, custom[1]])} />
        <input type="date" aria-label="Hasta" value={custom[1]} min={custom[0]} onChange={e => e.target.value && setCustom([custom[0], e.target.value])} />
      </>}
    </div>
  )
  return { from: range[0], to: range[1], picker }
}

export const Stat = ({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) =>
  <div className="stat"><span>{label}</span><strong>{value}</strong>{hint && <small>{hint}</small>}</div>

export function Bars({ title, data, isMoney }: { title: string; data: { label: string; value: number }[]; isMoney?: boolean }) {
  const f = (v: number) => isMoney ? money(v) : String(v)
  return (
    <figure className="panel">
      <figcaption>{title}</figcaption>
      <ResponsiveContainer width="100%" height={230}>
        <BarChart data={data} margin={{ left: 0, right: 8 }}>
          <CartesianGrid vertical={false} stroke="var(--nude)" />
          <XAxis dataKey="label" tickLine={false} fontSize={12} />
          <YAxis width={isMoney ? 52 : 30} allowDecimals={false} tickLine={false} axisLine={false} fontSize={12}
            tickFormatter={v => isMoney && v >= 1000 ? (v >= 1e6 ? v / 1e6 + ' M' : v / 1000 + ' k') : v} />
          <Tooltip formatter={v => [f(Number(v)), isMoney ? 'Ingresos' : 'Citas']} cursor={{ fill: 'var(--blush)' }} />
          <Bar dataKey="value" fill="var(--rose)" radius={[4, 4, 0, 0]} maxBarSize={38} />
        </BarChart>
      </ResponsiveContainer>
    </figure>
  )
}

export type Group = 'day' | 'week' | 'month'
export function group(days: Report['by_day'], by: Group, key: 'income' | 'count') {
  const m = new Map<string, number>()
  for (const d of days) {
    const label = by === 'day' ? fmtDate(d.date, { day: 'numeric', month: 'short' })
      : by === 'week' ? fmtDate(monday(asDate(d.date)), { day: 'numeric', month: 'short' })
      : fmtDate(d.date, { month: 'short', year: '2-digit' })
    m.set(label, (m.get(label) ?? 0) + d[key])
  }
  return [...m].map(([label, value]) => ({ label, value }))
}
