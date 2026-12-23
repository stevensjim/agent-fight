import { techniqueFor } from './game/abilities'
import { useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { Brain, Eye, EyeOff, LogOut, ScrollText, Send, X } from 'lucide-react'
import type { Action, Fight, Fighter, Style, Tactic } from './game/types'
import { Arena } from './scene/Arena'
import './battle.css'

export interface BattleProps {
  fight: Fight
  me: string
  arena: number
  quality: number
  reduced: boolean
  onOrder?: (text: string) => Promise<void>
  exit: () => void
  children?: ReactNode
}

type Panel = 'coach' | 'log' | null

const TICKS = 30
const FOLLOW = 3
const FIRST_PERSON = 4
const CAMERAS = ['Director', 'Lateral', 'Aérea', 'Seguimiento', 'Primera persona', 'Libre', 'Espectador']
const QUICK_ORDERS = ['Presiona', 'Contraataca', 'Defiende', 'Conserva energía']

const STYLES: Record<Style, string> = {
  balanced: 'Equilibrado',
  pressure: 'Presión',
  counter: 'Contragolpe',
  defensive: 'Defensivo',
  evasive: 'Evasivo',
  grappler: 'Agarre',
}
const FOCUS: Record<Tactic['focus'], string> = {
  mixed: 'Golpes variados',
  punch: 'Puños',
  kick: 'Patadas',
  grapple: 'Llaves',
}
const TARGETS: Record<Tactic['target'], string> = {
  nearest: 'El más cercano',
  weakest: 'El más débil',
  protect: 'Quien ataque a un aliado',
}
const TRIGGERS: Record<Exclude<Tactic['trigger'], 'none'>, string> = {
  tired: 'el rival baje de 40 de energía',
  hurt: 'su vida baje de 40',
  lowEnergy: 'su energía baje de 35',
}
const ACTIONS: Record<Action, string> = {
  idle: 'En guardia',
  walk: 'Busca la distancia',
  punch: 'Lanza un directo',
  kick: 'Lanza una patada',
  guard: 'Se cubre',
  dodge: 'Esquiva',
  hit: 'Encaja el golpe',
  ko: 'Fuera de combate',
  special: 'Usa su habilidad',
  victory: 'Celebra la victoria',
  grapple: 'Busca la llave',
}

function clock(seconds: number) {
  const total = Math.ceil(seconds)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

function triggered({ tactic, hp, energy }: Fighter, rival?: Fighter) {
  if (tactic.trigger === 'tired') return !!rival && rival.energy < 40
  if (tactic.trigger === 'hurt') return hp < 40
  return tactic.trigger === 'lowEnergy' && energy < 35
}

function orderBlock(fight: Fight, own: Fighter) {
  if (fight.rules.pure) return 'Combate puro. No admite órdenes.'
  if (own.hp <= 0) return 'Tu agente está fuera de combate.'
  if (fight.phase === 'intro') return 'Podrás dar órdenes cuando empiece el asalto.'
  if (fight.phase === 'end') return 'El combate ha terminado.'
  if (fight.phase === 'break') return ''
  if (own.orders <= 0) return 'Sin órdenes hasta el descanso.'
  if (own.cooldown > 0) return `Próxima orden en ${Math.ceil(own.cooldown)} s.`
  return ''
}

function Plate({
  fighter,
  mine,
  watched,
  onWatch,
}: {
  fighter: Fighter
  mine: boolean
  watched: boolean
  onWatch: () => void
}) {
  const hp = Math.ceil(fighter.hp)
  const energy = Math.round(fighter.energy)
  const out = fighter.hp <= 0
  return (
    <button
      type="button"
      className="bt-plate"
      data-out={out || undefined}
      data-low={(!out && hp <= 25) || undefined}
      style={{ '--agent': fighter.color } as CSSProperties}
      aria-pressed={watched}
      aria-label={`Seguir a ${fighter.name}. ${out ? 'Fuera de combate' : `Vida ${hp}, energía ${energy}`}`}
      onClick={onWatch}
    >
      <span className="bt-id">
        <span className="bt-name">{fighter.name}</span>
        {mine && <span className="bt-you">Tú</span>}
        <span className="bt-hp">{out ? 'KO' : hp}</span>
      </span>
      <span className="bt-health">
        <i className="bt-ghost" style={{ transform: `scaleX(${fighter.hp / 100})` }} />
        <i style={{ transform: `scaleX(${fighter.hp / 100})` }} />
      </span>
      <span className="bt-energy">
        <i style={{ transform: `scaleX(${fighter.energy / 100})` }} />
      </span>
    </button>
  )
}

function Alert({ fight }: { fight: Fight }) {
  const { phase, seconds, round, rules, pending } = fight
  if (phase === 'intro') {
    const count = Math.max(1, Math.ceil(seconds))
    return (
      <div className="bt-alert" aria-hidden="true">
        <p className="bt-alert-small">Asalto {round}</p>
        <p className="bt-count" key={count}>
          {count}
        </p>
      </div>
    )
  }
  if (phase === 'break')
    return (
      <div className="bt-alert bt-rest" aria-hidden="true">
        <p className="bt-alert-big">Descanso</p>
        <p className="bt-alert-small">
          Asalto {round + 1} en {Math.ceil(seconds)} s
        </p>
        {pending.length > 0 && <p>Se incorporan {pending.map((e) => e.name).join(', ')}</p>}
      </div>
    )
  if (phase === 'fight' && rules.duration - seconds < Math.min(1.4, rules.duration / 2))
    return (
      <div className="bt-alert" aria-hidden="true" key={round}>
        <p className="bt-alert-small">{round === rules.rounds ? 'Último asalto' : `Asalto ${round}`}</p>
        <p className="bt-alert-big bt-slam">¡Combate!</p>
      </div>
    )
  return null
}

function TacticStatus({ fight, own }: { fight: Fight; own: Fighter }) {
  const rival = fight.fighters.find((f) => f.id === own.targetId)
  const { tactic } = own
  const active = triggered(own, rival)
  const live = fight.phase === 'fight' && own.hp > 0
  return (
    <>
      <div className="bt-now">
        <p className="bt-style">{STYLES[active ? tactic.response : tactic.style]}</p>
        <p>
          {live && own.exhausted ? 'Recupera energía antes de atacar' : ACTIONS[own.action]}
          {live && rival && <span> ante {rival.name}</span>}
        </p>
      </div>
      <dl className="bt-facts">
        <div>
          <dt>Ataque</dt>
          <dd>{FOCUS[tactic.focus]}</dd>
        </div>
        <div>
          <dt>Objetivo</dt>
          <dd>{TARGETS[tactic.target]}</dd>
        </div>
        <div>
          <dt>Energía</dt>
          <dd>{tactic.conserve ? 'Guarda una reserva de 30' : 'Sin reserva extra'}</dd>
        </div>
        <div>
          <dt>{own.skill}</dt>
          <dd>
            {own.skillCooldown > 0
              ? `Recarga ${Math.ceil(own.skillCooldown)} s`
              : !techniqueFor(own.skill).ready(own)
                ? techniqueFor(own.skill).condition
                : own.energy < techniqueFor(own.skill).cost
                  ? 'Necesita ' + techniqueFor(own.skill).cost + ' de energía'
                  : 'Lista'}
          </dd>
        </div>
      </dl>
      {tactic.trigger !== 'none' && (
        <p className="bt-trigger" data-active={active || undefined}>
          <strong>{active ? 'Condición activa' : 'Condición en espera'}</strong>
          Cuando {TRIGGERS[tactic.trigger]}, pasa a {STYLES[tactic.response].toLowerCase()}.
        </p>
      )}
    </>
  )
}

function Orders({
  fight,
  own,
  onOrder,
}: {
  fight: Fight
  own: Fighter
  onOrder: (text: string) => Promise<void>
}) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const block = orderBlock(fight, own)
  const locked = sending || block !== ''

  async function send(order: string) {
    const value = order.trim()
    if (!value || locked) return
    setSending(true)
    setError('')
    try {
      await onOrder(value)
      setText((current) => (current.trim() === value ? '' : current))
    } catch (reason) {
      setError(
        reason instanceof Error && reason.message ? reason.message : 'No se pudo enviar la orden.',
      )
    } finally {
      setSending(false)
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    void send(text)
  }

  return (
    <form className="bt-orders" onSubmit={submit}>
      <div className="bt-quick">
        {QUICK_ORDERS.map((order) => (
          <button key={order} type="button" disabled={locked} onClick={() => void send(order)}>
            {order}
          </button>
        ))}
      </div>
      <div className="bt-order">
        <input
          type="text"
          value={text}
          maxLength={240}
          autoComplete="off"
          enterKeyHint="send"
          aria-label="Orden para tu agente"
          aria-describedby="bt-order-state"
          placeholder="Escribe una orden"
          onChange={(event) => setText(event.target.value)}
        />
        <button
          type="submit"
          className="bt-send"
          disabled={locked || !text.trim()}
          aria-label="Enviar orden"
        >
          <Send size={18} aria-hidden="true" />
        </button>
      </div>
      <p id="bt-order-state" className="bt-order-state">
        {sending
          ? 'Enviando orden…'
          : block ||
            (fight.phase === 'break'
              ? 'En el descanso no se gastan órdenes.'
              : own.orders === 1
                ? 'Queda 1 orden.'
                : `Quedan ${own.orders} órdenes.`)}
      </p>
      {error && (
        <p className="bt-error" role="alert">
          {error}
        </p>
      )}
    </form>
  )
}

function Results({
  fight,
  own,
  corner,
}: {
  fight: Fight
  own?: Fighter
  corner: (team: number) => string
}) {
  const { winner } = fight
  const winners = fight.fighters.filter((f) => f.team === winner)
  const outcome = winner === null ? 'draw' : own ? (own.team === winner ? 'win' : 'loss') : 'neutral'
  const winnerName = winners.length === 1 ? winners[0]!.name : winner === null ? '' : corner(winner)
  const title = { draw: 'Empate', win: 'Victoria', loss: 'Derrota', neutral: `Gana ${winnerName}` }[
    outcome
  ]
  const ranking = [...fight.fighters].sort(
    (a, b) =>
      Number(b.team === winner) - Number(a.team === winner) || b.damage - a.damage || b.hits - a.hits,
  )
  const best = Math.max(1, ...fight.fighters.map((f) => f.damage))
  const detail = [
    outcome === 'win' || outcome === 'loss' ? `Gana ${winnerName}` : '',
    winner === null ? '' : fight.reason,
    `Asalto ${fight.round} de ${fight.rules.rounds}`,
  ].filter(Boolean)
  return (
    <section className="bt-results" data-outcome={outcome} aria-labelledby="bt-result-title">
      <h2 id="bt-result-title">{title}</h2>
      <p className="bt-result-detail">{detail.join(' · ')}</p>
      <div className="bt-table">
        <table>
          <thead>
            <tr>
              <th scope="col">Agente</th>
              <th scope="col">Daño</th>
              <th scope="col">Aciertos</th>
              <th scope="col">Recibidos</th>
              <th scope="col">Vida</th>
            </tr>
          </thead>
          <tbody>
            {ranking.map((f) => (
              <tr key={f.id} data-winner={f.team === winner || undefined}>
                <th scope="row">
                  <span>{f.name}</span>
                  {f.id === own?.id && <span className="bt-you">Tú</span>}
                </th>
                <td>
                  {Math.round(f.damage)}
                  <i
                    className="bt-damage"
                    style={{ transform: `scaleX(${f.damage / best})`, background: f.color }}
                  />
                </td>
                <td>{f.hits}</td>
                <td>{f.hitId}</td>
                <td>{f.hp > 0 ? Math.ceil(f.hp) : 'KO'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export function Battle({ fight, me, arena, quality, reduced, onOrder, exit, children }: BattleProps) {
  const own = fight.fighters.find((f) => f.id === me)
  const [hud, setHud] = useState(true)
  const [camera, setCamera] = useState(0)
  const [focusId, setFocusId] = useState(me)
  const [panel, setPanel] = useState<Panel>(null)
  const focus = Math.max(
    0,
    fight.fighters.findIndex((f) => f.id === focusId),
  )
  const focused = fight.fighters[focus]
  const follows = camera === FOLLOW || camera === FIRST_PERSON
  const ended = fight.phase === 'end'
  const teams = [...new Set(fight.fighters.map((f) => f.team))]
  const duel = teams.length === 2
  const half = Math.ceil(fight.fighters.length / 2)
  const sides = duel
    ? teams.map((team) => fight.fighters.filter((f) => f.team === team))
    : [fight.fighters.slice(0, half), fight.fighters.slice(half)]
  const latest = fight.events[0]
  const callout =
    fight.phase === 'fight' && latest?.text.includes(' · ') && fight.tick / TICKS - latest.time < 1.8
      ? latest
      : undefined
  const finalStamp = /^(KO|Sumisión)/.exec(fight.reason) ? fight.reason : 'Final'
  const announcement = ended
    ? `Combate terminado. ${fight.reason}`
    : fight.phase === 'break'
      ? 'Descanso'
      : fight.phase === 'intro'
        ? 'El combate está a punto de empezar'
        : `Asalto ${fight.round} de ${fight.rules.rounds}`

  function corner(team: number) {
    if (!duel) return fight.fighters.find((f) => f.team === team)?.name ?? ''
    return team === teams[0] ? 'la esquina roja' : 'la esquina azul'
  }

  function watch(id: string) {
    setFocusId(id)
    if (!follows) setCamera(FOLLOW)
  }

  function toggle(next: Exclude<Panel, null>) {
    setPanel((current) => (current === next ? null : next))
  }

  return (
    <main
      className="battle"
      data-reduced={reduced || undefined}
      data-end={ended || undefined}
      data-hud={hud || undefined}
      aria-label="Combate"
    >
      <div className="bt-arena">
        <Arena
          fighters={fight.fighters.map((f) => ({ ...f, damage: f.lastDamage }))}
          camera={camera}
          focus={focus}
          arena={arena}
          quality={quality}
          reduced={reduced}
        />
      </div>
      {hud && <div className="bt-shade" aria-hidden="true" />}
      <p className="sr-only" role="status">
        {announcement}
      </p>

      <header className="bt-top">
        <button type="button" className="bt-tool bt-exit" onClick={exit}>
          <LogOut size={18} aria-hidden="true" />
          <span>Salir</span>
        </button>
        {hud && !ended && (
          <div
            className="bt-score"
            data-duel={duel || undefined}
            data-crowd={fight.fighters.length > 2 || undefined}
          >
            {sides.map((side, index) => (
              <section
                key={index}
                className="bt-side"
                data-side={index ? 'right' : 'left'}
                aria-label={duel ? (index ? 'Esquina azul' : 'Esquina roja') : 'Agentes'}
              >
                {side.map((f) => (
                  <Plate
                    key={f.id}
                    fighter={f}
                    mine={f.id === me}
                    watched={follows && f.id === focused?.id}
                    onWatch={() => watch(f.id)}
                  />
                ))}
              </section>
            ))}
            <div
              className="bt-clock"
              data-urgent={(fight.phase === 'fight' && fight.seconds <= 10) || undefined}
            >
              <span className="bt-time" role="timer">
                {clock(fight.phase === 'intro' ? fight.rules.duration : fight.seconds)}
              </span>
              <span className="bt-round">
                {fight.phase === 'break' ? 'Descanso' : `Asalto ${fight.round}/${fight.rules.rounds}`}
              </span>
            </div>
          </div>
        )}
        <button
          type="button"
          className="bt-tool bt-hide"
          aria-label={hud ? 'Ocultar interfaz' : 'Mostrar interfaz'}
          title={hud ? 'Ocultar interfaz' : 'Mostrar interfaz'}
          onClick={() => setHud(!hud)}
        >
          {hud ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      </header>

      {hud && <Alert fight={fight} />}
      {hud && ended && (
        <p className="bt-final" aria-hidden="true">
          {finalStamp}
        </p>
      )}

      {/* The children slot keeps its place in the tree, so replay controls survive phase changes. */}
      <div className="bt-lower">
        {hud && ended && <Results fight={fight} own={own} corner={corner} />}
        {hud && !ended && panel && (
          <aside className="bt-panel" aria-label={panel === 'log' ? 'Registro del combate' : 'Táctica'}>
            <header>
              <h2>{panel === 'log' ? 'Registro' : 'Táctica'}</h2>
              <button type="button" aria-label="Cerrar panel" onClick={() => setPanel(null)}>
                <X size={18} aria-hidden="true" />
              </button>
            </header>
            {panel === 'coach' && own && (
              <>
                <TacticStatus fight={fight} own={own} />
                {onOrder && <Orders fight={fight} own={own} onOrder={onOrder} />}
              </>
            )}
            {panel === 'log' &&
              (fight.events.length ? (
                <ol
                  className="bt-log"
                  tabIndex={0}
                  aria-label="Acciones, de la más reciente a la más antigua"
                >
                  {fight.events.map((event, index) => (
                    <li key={`${event.time}-${fight.events.length - index}`}>
                      <time>{clock(event.time)}</time>
                      <span>{event.text}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="bt-empty">Los golpes aparecerán aquí cuando empiece el asalto.</p>
              ))}
          </aside>
        )}
        {hud && callout && (
          <p className="bt-callout" aria-hidden="true">
            {callout.text}
          </p>
        )}
        <div className="bt-children">{children}</div>
        {hud && !ended && (
          <div className="bt-dock">
            <div className="bt-cameras" role="group" aria-label="Cámara">
              {CAMERAS.map((label, index) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={camera === index}
                  onClick={() => setCamera(index)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="bt-panels">
              {own && (
                <button type="button" aria-expanded={panel === 'coach'} onClick={() => toggle('coach')}>
                  <Brain size={18} aria-hidden="true" />
                  Táctica
                </button>
              )}
              <button type="button" aria-expanded={panel === 'log'} onClick={() => toggle('log')}>
                <ScrollText size={18} aria-hidden="true" />
                Registro
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
