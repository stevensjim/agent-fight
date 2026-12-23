import { createRoot } from 'react-dom/client'
import '@fontsource/barlow/latin-400.css'
import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource/barlow-condensed/latin-800-italic.css'
import '@fontsource/barlow-condensed/latin-900-italic.css'
import './style.css'
import { App } from './App'

createRoot(document.getElementById('root')!).render(<App />)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker
    .register('/sw.js')
    .catch(() => console.warn('Modo sin conexión no disponible.'))
}
// A deterrent on the play surface only. Match authority must still distrust every client.
document.addEventListener('contextmenu', (e) => {
  if (e.target instanceof HTMLCanvasElement) e.preventDefault()
})
document.addEventListener('keydown', (e) => {
  if (!document.querySelector('.battle,.af-home')) return
  const inspectKey =
    ((e.ctrlKey && e.shiftKey) || (e.metaKey && e.altKey)) &&
    ['i', 'j', 'c'].includes(e.key.toLowerCase())
  if (e.key === 'F12' || inspectKey) e.preventDefault()
})
