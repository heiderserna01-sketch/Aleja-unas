import { ReactNode, useCallback, useEffect, useRef, useState } from 'react'

let push: (m: string, bad?: boolean) => void = () => {}
export const toast = (m: string) => push(m)
export const fail = (e: unknown) => push(e instanceof Error ? e.message : String(e), true)
export function ToastHost() {
  const [t, set] = useState<{ m: string; bad?: boolean } | null>(null)
  const timer = useRef<number>(undefined)
  push = (m, bad) => { set({ m, bad }); clearTimeout(timer.current); timer.current = window.setTimeout(() => set(null), 5000) }
  const el = useRef<HTMLDivElement>(null)
  // En la capa superior, para que se vea también encima de las ventanas abiertas.
  useEffect(() => { const d = el.current; if (!d?.showPopover) return; try { d.hidePopover() } catch { /* cerrado */ } if (t) d.showPopover() }, [t])
  return <div ref={el} popover="manual" role="status" className={'toast' + (t?.bad ? ' bad' : '')}>{t?.m}</div>
}

/** Carga datos, y los refresca cada `every` ms y al volver a la pestaña. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[], every = 20000) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  const seq = useRef(0)
  const reload = useCallback(async () => {
    const n = ++seq.current
    try { const d = await fn(); if (n === seq.current) { setData(d); setError('') } }
    catch (e) { if (n === seq.current) setError((e as Error).message) }
  }, deps) // eslint-disable-line
  useEffect(() => {
    reload()
    const id = every ? window.setInterval(() => { if (!document.hidden) reload() }, every) : 0
    const focus = () => reload()
    window.addEventListener('focus', focus); window.addEventListener('datos', focus)
    return () => { clearInterval(id); window.removeEventListener('focus', focus); window.removeEventListener('datos', focus) }
  }, [reload, every])
  return { data, error, reload }
}
/** Avisa a todas las pantallas que hubo un cambio. */
export const changed = () => window.dispatchEvent(new Event('datos'))

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title}>
      <header><h2>{title}</h2><button className="ghost" onClick={onClose}>Cerrar</button></header>
      {children}
    </dialog>
  )
}

/** Envía un formulario una sola vez aunque se toque varias veces. */
export function useBusy() {
  const [busy, set] = useState(false)
  const lock = useRef(false)
  const run = async (fn: () => Promise<void>) => {
    if (lock.current) return
    lock.current = true; set(true)
    try { await fn() } catch (e) { fail(e) } finally { lock.current = false; set(false) }
  }
  return [busy, run] as const
}
