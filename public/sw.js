// Guarda la aplicación para que abra rápido y sin conexión. Los datos (Supabase) nunca se guardan.
const CACHE = 'aleja-v4'
const BASE = new URL('./', self.location).pathname
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.add(BASE + 'index.html')).then(() => self.skipWaiting())))
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  const put = (key, res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)) } return res }
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(r => put(BASE + 'index.html', r)).catch(() => caches.match(BASE + 'index.html')))
  } else if (url.pathname.startsWith(BASE + 'assets/')) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => put(e.request, r))))
  } else {
    e.respondWith(fetch(e.request).then(r => put(e.request, r)).catch(() => caches.match(e.request)))
  }
})
self.addEventListener('push', e => {
  const m = e.data ? e.data.json() : {}
  e.waitUntil(self.registration.showNotification(m.title || 'Aleja Uñas', { body: m.body, icon: BASE + 'icon-192.png', data: BASE + (m.url || '') }))
})
self.addEventListener('notificationclick', e => {
  e.notification.close()
  const url = new URL(e.notification.data || BASE, self.location.origin).href
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(c => c.url === url)
    return open ? open.focus() : self.clients.openWindow(url)
  }))
})
