import { useEffect, useState } from 'react'

export default function Install() {
  const [prompt, setPrompt] = useState<any>(null)
  const [hidden, setHidden] = useState(false)
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setPrompt(e) }
    window.addEventListener('beforeinstallprompt', h)
    return () => window.removeEventListener('beforeinstallprompt', h)
  }, [])
  if (standalone || hidden || (!prompt && !ios)) return null
  return (
    <aside className="install">
      <p><strong>Ten Aleja Uñas en tu celular.</strong> {ios ? 'En Safari toca Compartir y luego "Agregar a inicio".' : 'Instálala como una app.'}</p>
      {prompt && <button className="btn" onClick={async () => { await prompt.prompt(); setPrompt(null) }}>Instalar</button>}
      <button className="ghost" onClick={() => setHidden(true)}>Ahora no</button>
    </aside>
  )
}
