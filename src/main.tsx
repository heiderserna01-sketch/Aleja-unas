import { lazy, StrictMode, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import '@fontsource/marcellus'
import '@fontsource-variable/figtree'
import './styles.css'
import './client.css'
import './admin.css'
import { configured } from './lib/api'
import Home from './public_site/Home'
import Booking from './public_site/Booking'
import Account from './public_site/Account'
import { useIsAdmin, useSession } from './public_site/shared'
import { ToastHost } from './lib/ui'

const Admin = lazy(() => import('./admin/Admin'))

// Al abrir la app, quien administra va directo a su panel. Después puede volver al inicio sin que lo saque.
let firstOpen = location.pathname === import.meta.env.BASE_URL

function Start() {
  const session = useSession()
  const admin = useIsAdmin(session)
  const [opening] = useState(firstOpen)
  const ready = session !== undefined && admin !== undefined
  useEffect(() => { if (ready) firstOpen = false }, [ready])
  if (!opening) return <Home />
  if (!ready) return <p className="center">Cargando…</p>
  return admin ? <Navigate to="/admin" replace /> : <Home />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {!configured ? <p className="center">Falta configurar la conexión: copia .env.example como .env (ver README.md).</p> :
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Suspense fallback={<p className="center">Cargando…</p>}>
          <Routes>
            <Route path="/admin/*" element={<Admin />} />
            <Route path="/reservar" element={<Booking />} />
            <Route path="/cuenta" element={<Account />} />
            <Route path="*" element={<Start />} />
          </Routes>
        </Suspense>
        <ToastHost />
      </BrowserRouter>}
  </StrictMode>,
)
if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js')
