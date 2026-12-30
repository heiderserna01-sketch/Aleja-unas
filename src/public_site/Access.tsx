import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/api'
import { toast, useBusy } from '../lib/ui'
import { checkAdmin } from './shared'

export default function Access() {
  const [register, setRegister] = useState(false)
  const [f, setF] = useState({ name: '', phone: '', email: '', password: '' })
  const [busy, run] = useBusy()
  const navigate = useNavigate()
  // Al entrar, quien administra va a su panel; la clienta, directo a elegir servicios, no a sus citas.
  const enter = async () => navigate(await checkAdmin() ? '/admin' : '/reservar', { replace: true })
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    run(async () => {
      if (register) {
        const { data, error } = await supabase.auth.signUp({ email: f.email, password: f.password, options: { data: { name: f.name.trim(), phone: f.phone } } })
        if (error?.message.includes('already registered')) {
          // Ya tenía cuenta: si la contraseña es la suya, entra directo.
          if (!(await supabase.auth.signInWithPassword({ email: f.email, password: f.password })).error) return enter()
          setRegister(false); setF({ ...f, password: '' })
          throw new Error('Ya tienes una cuenta con ese correo. Escribe tu contraseña para ingresar.')
        }
        if (error || !data.session) throw new Error('No se pudo crear la cuenta. Revisa los datos e intenta de nuevo.')
        toast('Cuenta creada')
        await enter()
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: f.email, password: f.password })
        if (error) throw new Error('Correo o contraseña incorrectos')
        await enter()
      }
    })
  }
  return (
    <form className="account" onSubmit={submit}>
      <div className="seg" role="group">
        <button type="button" aria-pressed={!register} onClick={() => setRegister(false)}>Ingresar</button>
        <button type="button" aria-pressed={register} onClick={() => setRegister(true)}>Registrarme</button>
      </div>
      <h1>{register ? 'Crea tu cuenta' : 'Ingresa a tu cuenta'}</h1>
      {register && <label>Nombre completo<input required minLength={3} maxLength={80} autoComplete="name" value={f.name} onChange={set('name')} /></label>}
      {register && <label>Celular<input required type="tel" autoComplete="tel" pattern="[0-9+ \(\)\-]{7,18}" value={f.phone} onChange={set('phone')} /></label>}
      <label>Correo<input type="email" required autoComplete="username" value={f.email} onChange={set('email')} /></label>
      <label>Contraseña<input type="password" required minLength={register ? 8 : undefined} autoComplete={register ? 'new-password' : 'current-password'} value={f.password} onChange={set('password')} /></label>
      {register && <label className="check"><input type="checkbox" required />Autorizo el uso de mis datos para gestionar mis citas.</label>}
      <button className="btn" disabled={busy}>{register ? 'Crear cuenta' : 'Ingresar'}</button>
    </form>
  )
}

