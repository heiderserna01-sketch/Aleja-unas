import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import '@fontsource/marcellus'
import '@fontsource-variable/figtree'
import './styles.css'
import { configured } from './lib/api'
import Booking from './public_site/Booking'
import { ToastHost } from './lib/ui'

const Admin = lazy(() => import('./admin/Admin'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {!configured ? <p className="center">Falta configurar la conexión: copia .env.example como .env (ver README.md).</p> :
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Suspense fallback={<p className="center">Cargando…</p>}>
          <Routes>
            <Route path="/admin/*" element={<Admin />} />
            <Route path="*" element={<Booking />} />
          </Routes>
        </Suspense>
        <ToastHost />
      </BrowserRouter>}
  </StrictMode>,
)
if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js')
