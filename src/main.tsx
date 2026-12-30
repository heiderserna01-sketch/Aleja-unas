import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import '@fontsource/marcellus'
import '@fontsource-variable/figtree'
import './styles.css'
import './client.css'
import './admin.css'
import { configured, isAdminApp } from './lib/api'
import Home from './public_site/Home'
import Booking from './public_site/Booking'
import Account from './public_site/Account'
import { ToastHost } from './lib/ui'

// El panel se instala como app aparte, para que abra directo en /admin (necesario para los avisos en iPhone).
if (isAdminApp) {
  document.querySelector('link[rel=manifest]')?.setAttribute('href', import.meta.env.BASE_URL + 'manifest-admin.webmanifest')
  document.querySelector('meta[name=apple-mobile-web-app-title]')?.setAttribute('content', 'Aleja Admin')
}

const Admin = lazy(() => import('./admin/Admin'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {!configured ? <p className="center">Falta configurar la conexión: copia .env.example como .env (ver README.md).</p> :
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Suspense fallback={<p className="center">Cargando…</p>}>
          <Routes>
            <Route path="/admin/*" element={<Admin />} />
            <Route path="/reservar" element={<Booking />} />
            <Route path="/cuenta" element={<Account />} />
            <Route path="*" element={<Home />} />
          </Routes>
        </Suspense>
        <ToastHost />
      </BrowserRouter>}
  </StrictMode>,
)
if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js')
