import { useState } from 'react'
import { fmtDuration, money, rpc, Service, supabase } from '../lib/api'
import { changed, fail, Modal, toast, useBusy, useLoad } from '../lib/ui'
import { Swatch } from '../public_site/shared'

// Reduce la foto en el celular antes de guardarla.
async function shrink(file: File) {
  const img = await createImageBitmap(file)
  const c = document.createElement('canvas'); c.width = 400; c.height = 500
  const k = Math.max(c.width / img.width, c.height / img.height)
  c.getContext('2d')!.drawImage(img, (c.width - img.width * k) / 2, (c.height - img.height * k) / 2, img.width * k, img.height * k)
  return c.toDataURL('image/jpeg', 0.8)
}

// Las fotos van a Storage y el servicio guarda solo la dirección; así la página de reservas carga liviana.
async function upload(photo: string) {
  const path = crypto.randomUUID() + '.jpg'
  const bucket = supabase.storage.from('fotos')
  const { error } = await bucket.upload(path, await (await fetch(photo)).blob(), { contentType: 'image/jpeg', cacheControl: '31536000' })
  if (error) throw new Error('No se pudo subir la foto. Intenta de nuevo.')
  return bucket.getPublicUrl(path).data.publicUrl
}

function ServiceModal({ service, onClose }: { service: Partial<Service>; onClose: () => void }) {
  const [f, setF] = useState(service)
  const [busy, run] = useBusy()
  const done = (m: string) => { toast(m); changed(); onClose() }
  return (
    <Modal title={service.id ? 'Editar servicio' : 'Nuevo servicio'} onClose={onClose}>
      <form className="fields" onSubmit={e => { e.preventDefault(); run(async () => { const photo = f.photo?.startsWith('data:') ? await upload(f.photo) : f.photo
        await rpc('admin_save_service', { p: { ...f, photo } }); done('Servicio guardado') }) }}>
        <label className="wide">Nombre<input required value={f.name ?? ''} onChange={e => setF({ ...f, name: e.target.value })} /></label>
        <label className="wide">Descripción<textarea value={f.description ?? ''} onChange={e => setF({ ...f, description: e.target.value })} /></label>
        <label>Precio<input required type="number" min={0} step={500} value={f.price ?? ''} onChange={e => setF({ ...f, price: +e.target.value })} /></label>
        <label>Duración (min)<input required type="number" min={5} max={600} step={5} value={f.duration_min ?? ''} onChange={e => setF({ ...f, duration_min: +e.target.value })} /></label>
        <label className="wide">Es para<select value={f.area ?? 'manos'} onChange={e => setF({ ...f, area: e.target.value as 'manos' | 'pies' })}>
          <option value="manos">Manos (aparta mínimo 3 horas)</option><option value="pies">Pies (aparta mínimo 2 horas)</option></select></label>
        <label className="wide">Fotografía<input type="file" accept="image/*" onChange={e => { const file = e.target.files?.[0]; if (file) shrink(file).then(photo => setF(x => ({ ...x, photo }))).catch(() => fail('No se pudo leer esa imagen')) }} /></label>
        {f.photo && <div className="wide photo"><img src={f.photo} alt="Vista previa" /><button type="button" className="link" onClick={() => setF({ ...f, photo: null })}>Quitar foto</button></div>}
        <label className="check wide"><input type="checkbox" checked={f.active ?? true} onChange={e => setF({ ...f, active: e.target.checked })} />Activo (se puede reservar)</label>
        <button className="btn wide" disabled={busy}>Guardar servicio</button>
        {service.id && <button type="button" className="btn ghost wide" disabled={busy} onClick={() => confirm('¿Eliminar este servicio? El historial de citas se conserva.') && run(async () => { await rpc('admin_delete_service', { p_id: service.id }); done('Servicio eliminado') })}>Eliminar servicio</button>}
      </form>
    </Modal>
  )
}

export default function Services() {
  const { data = [], error } = useLoad<Service[]>(() => rpc('admin_services'), [], 0)
  const [open, setOpen] = useState<Partial<Service>>()
  return (
    <>
      <div className="bar"><h1>Servicios</h1><button className="btn" onClick={() => setOpen({ active: true })}>Nuevo servicio</button></div>
      {error && <p role="alert">{error}</p>}
      {data.some(s => s.active && !s.price) && <p className="notice">Hay servicios activos sin precio: las clientas ven "Precio a convenir".</p>}
      <div className="services">
        {data.map((s, i) => (
          <button key={s.id} className={'service' + (s.active ? '' : ' off')} onClick={() => setOpen(s)}>
            <Swatch s={s} i={i} />
            <span><strong>{s.name}</strong><small>{s.active ? s.description : 'Inactivo'}</small><span className="meta">{s.price ? money(s.price) : 'Sin precio'}<em>{fmtDuration(s.duration_min)}</em></span></span>
          </button>))}
      </div>
      {open && <ServiceModal service={open} onClose={() => setOpen(undefined)} />}
    </>
  )
}
