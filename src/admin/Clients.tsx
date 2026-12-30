import { useState } from 'react'
import { Appt, fmtDate, fmtTime, money, rpc, STATUS, waLink } from '../lib/api'
import { changed, Modal, toast, useBusy, useLoad } from '../lib/ui'

interface Client { id?: number; full_name: string; phone: string; email: string; notes: string; created_at?: string; spent?: number; visits?: number; last_visit?: string | null }

function ClientModal({ client, onClose }: { client: Client; onClose: () => void }) {
  const [f, setF] = useState(client)
  const [busy, run] = useBusy()
  const hist = useLoad<Appt[]>(() => client.id ? rpc('admin_client_history', { p_id: client.id }) : Promise.resolve([]), [client.id], 0)
  const done = [...new Set(hist.data?.filter(a => a.status === 'completed').map(a => a.service_name))]
  return (
    <Modal title={client.id ? client.full_name : 'Nuevo cliente'} onClose={onClose}>
      {client.id && <p>Registrado el {fmtDate(client.created_at!.slice(0, 10), { day: 'numeric', month: 'long', year: 'numeric' })}. Total pagado {money(client.spent!)}.
        {client.last_visit ? ` Última visita: ${fmtDate(client.last_visit)}.` : ' Aún sin visitas completadas.'}</p>}
      {done.length > 0 && <p>Servicios realizados: {done.join(', ')}.</p>}
      <form className="fields" onSubmit={e => { e.preventDefault(); run(async () => { await rpc('admin_save_client', { p: f }); toast('Cliente guardado'); changed(); onClose() }) }}>
        <label>Nombre completo<input required minLength={2} value={f.full_name} onChange={e => setF({ ...f, full_name: e.target.value })} /></label>
        <label>Teléfono<input required type="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></label>
        <label className="wide">Correo<input type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></label>
        <label className="wide">Observaciones<textarea value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></label>
        <button className="btn wide" disabled={busy}>Guardar cliente</button>
        {client.id && <button type="button" className="btn ghost wide" disabled={busy} onClick={() => confirm(`¿Eliminar a ${client.full_name}? Dejará de aparecer en tu lista de clientes.`) && run(async () => {
          await rpc('admin_delete_client', { p_id: client.id }); toast('Cliente eliminado'); changed(); onClose() })}>Eliminar cliente</button>}
      </form>
      {client.id && <><h3>Historial de citas</h3>
        <ul className="list">{hist.data?.map(a => <li key={a.id}><span>{a.service_name}<small>{fmtDate(a.starts_at, { day: 'numeric', month: 'short', year: 'numeric' })}, {fmtTime(a.starts_at)}</small></span><span className={'tag ' + a.status}>{STATUS[a.status]}</span></li>)}</ul></>}
    </Modal>
  )
}

export default function Clients() {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Client>()
  const { data = [], error } = useLoad<Client[]>(() => rpc('admin_clients', { p_search: q }), [q])
  return (
    <>
      <div className="bar"><h1>Clientes</h1><button className="btn" onClick={() => setOpen({ full_name: '', phone: '', email: '', notes: '' })}>Nuevo cliente</button></div>
      <input type="search" placeholder="Buscar por nombre, teléfono o correo" value={q} onChange={e => setQ(e.target.value)} />
      {error && <p role="alert">{error}</p>}
      <div className="panel scroll">
        <table><thead><tr><th>Nombre</th><th>Teléfono</th><th>Citas</th><th>Total pagado</th><th>Última visita</th></tr></thead>
          <tbody>{data.map(c => <tr key={c.id}><td><button className="link" onClick={() => setOpen(c)}>{c.full_name}</button></td><td><a target="_blank" rel="noreferrer" href={waLink(c.phone, `Hola ${c.full_name.split(' ')[0]}, te escribimos de Aleja Uñas.`)}>{c.phone}</a></td><td>{c.visits}</td><td>{money(c.spent!)}</td><td>{c.last_visit ? fmtDate(c.last_visit) : 'Sin visitas'}</td></tr>)}</tbody></table>
        {!data.length && <p>{q ? 'Nadie coincide con la búsqueda.' : 'Los clientes aparecen aquí al reservar.'}</p>}
      </div>
      {open && <ClientModal client={open} onClose={() => setOpen(undefined)} />}
    </>
  )
}
