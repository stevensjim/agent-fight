import { useEffect, useRef, useState } from 'react'
import { ArenaEngine, type VisualFighter } from './engine'

export type { VisualFighter } from './engine'

export interface ArenaProps {
  fighters: VisualFighter[]
  /** Presentation stage for the first fighter. Drag to orbit. */
  hero?: boolean
  /** 0 director, 1 lateral, 2 aerial, 3 follow, 4 first person, 5 free, 6 spectator. */
  camera?: number
  /** 0 Genesis, 1 Neon District, 2 Foundry, 3 Zero Gravity, 4 Underground, 5 Digital Core, 6 Colosseum X. */
  arena?: number
  /** Index of the fighter that follow and first person cameras track. */
  focus?: number
  /** 0 low, 1 balanced, 2 high. Changing it rebuilds the renderer. */
  quality?: number
  reduced?: boolean
}

export function Arena({
  fighters,
  hero = false,
  camera = 0,
  arena = 0,
  focus = 0,
  quality = 1,
  reduced = false,
}: ArenaProps) {
  const container = useRef<HTMLDivElement>(null)
  const engine = useRef<ArenaEngine | null>(null)
  const [failed, setFailed] = useState(false)
  const level = Math.min(2, Math.max(0, Math.round(quality)))

  // Effects run in order, so the engine exists before the view and fighters are applied.
  useEffect(() => {
    if (!container.current) return
    let instance: ArenaEngine
    try {
      instance = new ArenaEngine(container.current, { hero, quality: level })
    } catch (error) {
      console.error('The 3D arena could not start', error)
      container.current.replaceChildren()
      setFailed(true)
      return
    }
    setFailed(false)
    engine.current = instance
    return () => {
      engine.current = null
      instance.dispose()
    }
  }, [hero, level])

  useEffect(() => {
    engine.current?.setView({ camera, arena, focus, reduced })
  }, [hero, level, camera, arena, focus, reduced])

  useEffect(() => {
    engine.current?.setFighters(fighters)
  }, [hero, level, fighters])

  const names = fighters.map((f) => f.name).join(', ')
  return (
    <div
      role="img"
      aria-label={hero ? names : `Octágono · ${names}`}
      data-webgl={failed ? 'unavailable' : 'ready'}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background: '#080a0e',
      }}
    >
      <div ref={container} style={{ position: 'absolute', inset: 0 }} />
      {failed && (
        <p className="box" role="alert">
          La vista 3D necesita WebGL 2. Activa la aceleración gráfica o usa otro navegador.
        </p>
      )}
    </div>
  )
}
