import { useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Plug,
  Plus,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react'
import '@fontsource/barlow/500.css'
import '@fontsource/barlow/600.css'
import '@fontsource/barlow-condensed/700-italic.css'
import '@fontsource/barlow-condensed/800-italic.css'
import '@fontsource/barlow-condensed/900-italic.css'
import './home.css'

export type HomePage =
  'play' | 'network' | 'gym' | 'create' | 'training' | 'lab' | 'history' | 'settings' | 'providers'

export interface HomeProps {
  scene: ReactNode
  agent: {
    name: string
    level: number
    color: string
    wins: number
    losses: number
    style: string
  }
  cycle: (direction: number) => void
  sound: boolean
  toggleSound: () => void
  go: (page: HomePage) => void
}

const MODES: { page: HomePage; label: string }[] = [
  { page: 'play', label: 'Jugar' },
  { page: 'network', label: 'Multijugador' },
  { page: 'training', label: 'Entrenamiento' },
  { page: 'lab', label: 'Laboratorio' },
]

function Monogram() {
  return (
    <svg className="af-monogram" viewBox="0 0 76 40" aria-hidden="true">
      <g transform="translate(7 0) skewX(-10)" fill="currentColor" fillRule="evenodd">
        <path d="M0 40 19 0h16v40H25v-9H14.5l-4 9ZM18.5 22H25V8.500Z" />
        <path d="M39 0h30l-5 9.500H49V16h12l-5 9.500h-7V40H39Z" />
      </g>
    </svg>
  )
}

export function Home({ scene, agent, cycle, sound, toggleSound, go }: HomeProps) {
  // The red band follows the pointer or focus and rests on "Jugar".
  const [selected, setSelected] = useState(0)

  function onMenuKey(event: KeyboardEvent<HTMLElement>) {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    event.preventDefault()
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('.af-mode')
    buttons[(selected + step + buttons.length) % buttons.length]?.focus()
  }

  return (
    <div className="af-home" style={{ '--af-agent': agent.color } as CSSProperties}>
      <div className="af-scene">{scene}</div>
      <div className="af-shade" aria-hidden="true" />

      <header className="af-top">
        <h1 className="af-brand">
          <Monogram />
          <span>Agent Fight</span>
        </h1>
        <nav className="af-nav" aria-label="Principal">
          <span className="af-nav-item" aria-current="page">
            Inicio
          </span>
          <button type="button" className="af-nav-item" onClick={() => go('gym')}>
            Mi gimnasio
          </button>
          <button type="button" className="af-nav-item" onClick={() => go('history')}>
            Historial
          </button>
        </nav>
        <div className="af-tools">
          <button
            type="button"
            className="af-icon"
            onClick={toggleSound}
            aria-label={sound ? 'Silenciar sonido' : 'Activar sonido'}
          >
            {sound ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
          </button>
          <button type="button" className="af-icon" onClick={() => go('settings')} aria-label="Ajustes">
            <Settings aria-hidden="true" />
          </button>
        </div>
      </header>

      <main className="af-main">
        <div className="af-menu">
          <nav
            className="af-modes"
            aria-label="Modos de juego"
            onKeyDown={onMenuKey}
            onPointerLeave={() => setSelected(0)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setSelected(0)
            }}
          >
            {MODES.map(({ page, label }, index) => (
              <button
                key={page}
                type="button"
                className="af-mode"
                data-selected={index === selected || undefined}
                onPointerEnter={() => setSelected(index)}
                onFocus={() => setSelected(index)}
                onClick={() => go(page)}
              >
                <span className="af-mode-label">{label}</span>
                <ArrowRight className="af-mode-arrow" aria-hidden="true" />
              </button>
            ))}
          </nav>
          <div className="af-setup">
            <button type="button" onClick={() => go('create')}>
              <Plus aria-hidden="true" />
              Crear agente
            </button>
            <button type="button" onClick={() => go('providers')}>
              <Plug aria-hidden="true" />
              Conectar IA
            </button>
          </div>
        </div>

        <section className="af-fighter" aria-label="Agente seleccionado">
          <button
            type="button"
            className="af-cycle"
            onClick={() => cycle(-1)}
            aria-label="Agente anterior"
          >
            <ChevronLeft aria-hidden="true" />
          </button>
          <div className="af-fighter-id" aria-live="polite" aria-atomic="true">
            <h2 title={agent.name}>{agent.name}</h2>
            <p>
              <span className="af-level">Nivel {agent.level}</span>
              <span>{agent.style}</span>
              <span className="af-record">
                {agent.wins} V <i aria-hidden="true">/</i> {agent.losses} D
              </span>
            </p>
          </div>
          <button
            type="button"
            className="af-cycle"
            onClick={() => cycle(1)}
            aria-label="Agente siguiente"
          >
            <ChevronRight aria-hidden="true" />
          </button>
        </section>
      </main>
    </div>
  )
}
