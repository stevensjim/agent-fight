import { useEffect, useState, useRef, type ReactNode } from 'react'
import { Swords } from 'lucide-react'
import { tacticOf } from './gym/Gym'
import {
  abilityFromPrompt,
  skillInfo,
  createFight,
  interpret,
  type Entrant,
  type Fight,
  type Tactic,
} from './game'
import { type Agent, palette, styles } from './gym/agent'
import { usePrefs } from './preferences'
import { decide } from './ai'

export const arenas = [
  'Genesis Arena',
  'Neon District',
  'The Foundry',
  'Zero Gravity',
  'Underground',
  'Digital Core',
  'Colosseum X',
]
export type Match = { fight: Fight; owners: Map<string, string>; ranked: boolean }
export function strategy(a: Agent, order = '') {
  return interpret(order, tacticOf(a))
}
export async function resolve(
  a: Agent,
  order: string,
  context: string,
  notify: (message: string) => void,
  signal?: AbortSignal,
  previous?: Tactic,
): Promise<Tactic> {
  if (!order.trim()) return strategy(a)
  if (a.model !== 'Integrado') {
    try {
      return await decide(
        a.model,
        [
          order.slice(0, 850),
          a.identity.slice(0, 650),
          a.specialty,
          a.secondary,
          a.memory.slice(-2).join(' ').slice(0, 350),
        ].join('\n'),
        context,
        signal,
      )
    } catch {
      if (!signal?.aborted)
        notify(
          previous
            ? 'IA externa no disponible. Se conserva la táctica actual.'
            : 'IA externa no disponible. Se usa el motor integrado.',
        )
      if (previous) return previous
    }
  }
  return strategy(a, order)
}
const drills = [
  ['Sparring', 'Combate de práctica contra otro agente.'],
  ['Saco', 'Practica el ataque frente a una guardia fija.'],
  ['Defensa', 'Aprende a responder a una presión constante.'],
  ['Simulación', 'Prueba un rival de nivel y estilo configurables.'],
]
export function Prepare({
  agent,
  roster,
  training,
  start,
  preview,
  notify,
}: {
  agent: Agent
  roster: Agent[]
  training: boolean
  start: (m: Match) => void
  preview: (a: Agent) => ReactNode
  notify: (s: string) => void
}) {
  const other = roster.filter((a) => a.id !== agent.id)
  const [preferred, setOpponent] = useState(other[0]!)
  const [order, setOrder] = useState(''),
    [teamOrder, setTeamOrder] = useState('')
  const [mode, setMode] = useState('1v1'),
    [size, setSize] = useState(4)
  const [drill, setDrill] = useState(0),
    [level, setLevel] = useState(agent.level)
  const [pure, setPure] = useState(false),
    [pending, setPending] = useState(false)
  const [remaining, setRemaining] = useState(60)
  const [allies, setAllies] = useState(other.slice(0, 3).map((a) => a.id))
  const arena = usePrefs((s) => s.arena)
  const ffa = mode === 'ffa',
    teamSize = ffa ? 1 : Number(mode[0])
  const squad = [agent, ...allies.map((id) => roster.find((a) => a.id === id)!)].slice(0, teamSize)
  const count = ffa ? size - 1 : teamSize
  const rivals = other.filter((a) => !squad.includes(a))
  const bots = ['Nexo', 'Cobalto', 'Argón', 'Dínamo', 'Ónix', 'Vector', 'Fénix']
  for (let i = 0; rivals.length < count; i++) {
    const model = roster[i % roster.length]!
    rivals.push({
      ...model,
      id: 'cpu-' + i,
      name: 'CPU · ' + bots[i],
      level: agent.level,
      wins: 0,
      losses: 0,
      model: 'Integrado',
    })
  }
  const opponent = rivals.find((a) => a.id === preferred.id) ?? rivals[0]!
  const instructions = [teamSize > 1 ? teamOrder : '', order].join(' ').trim()
  const boot = useRef<AbortController | null>(null)
  async function launch() {
    if (boot.current) return
    const controller = (boot.current = new AbortController())
    setPending(true)
    const entrants: Entrant[] = await Promise.all(
      squad.map(async (a, i) => ({
        id: a.id,
        level: a.level,
        specialty: a.specialty,
        secondary: a.secondary,
        ability: abilityFromPrompt((i === 0 ? instructions : teamOrder) + ' ' + a.identity),
        team: 0,
        name: a.name,
        color: palette[i * 2]!,
        variant: a.variant,
        personality: a.personality,
        tactic: await resolve(
          a,
          i === 0 ? instructions : teamOrder,
          'Rival ' + opponent.name,
          notify,
          controller.signal,
        ),
      })),
    )
    if (controller.signal.aborted) return
    const opponents = [opponent, ...rivals.filter((a) => a.id !== opponent.id)]
    for (let i = 0; i < count; i++) {
      const rival = opponents[i]!
      const isDrill = training && i === 0
      entrants.push({
        id: 'bot-' + i,
        team: ffa ? i + 1 : 1,
        name: isDrill && drill === 1 ? 'Saco' : rival.name,
        variant: rival.variant,
        personality: rival.personality,
        ability: abilityFromPrompt(rival.identity),
        specialty: rival.specialty,
        secondary: rival.secondary,
        color: palette[ffa ? i + 1 : i * 2 + 1]!,
        level: training ? level : rival.level,
        tactic: isDrill && drill === 2 ? interpret('presión agresiva con puños') : strategy(rival),
      })
    }
    const fight = createFight(entrants, { pure })
    if (training && drill === 1) {
      fight.fighters.at(-1)!.trainingBag = true
    }
    start({ fight, owners: new Map(squad.map((a) => [a.id, a.id])), ranked: !training })
  }
  useEffect(() => {
    const deadline = Date.now() + 60000
    const timer = setInterval(
      () => setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))),
      250,
    )
    return () => {
      clearInterval(timer)
      boot.current?.abort()
    }
  }, [])
  useEffect(() => {
    if (!training && remaining === 0) void launch()
  }, [remaining, training])
  const tactic = strategy(agent, instructions)
  return (
    <div className="columns">
      <section className="stack">
        <div className="preview">{preview(agent)}</div>
        <div className="row spread">
          <div>
            <p className="kicker">Esquina roja · Niv. {agent.level}</p>
            <h2>{agent.name}</h2>
          </div>
          <Swords />
          <div style={{ textAlign: 'right' }}>
            <p className="kicker" style={{ color: '#70aeff' }}>
              Rival local · Niv. {training ? level : opponent.level}
            </p>
            <h2>{training && drill === 1 ? 'Saco' : opponent.name}</h2>
          </div>
        </div>
        <div className="box stack">
          <p className="kicker">Estimación local · {agent.model}</p>
          <p>
            {styles[tactic.style]} · {tactic.conserve ? 'Prioriza la resistencia' : 'Ritmo normal'}
            {tactic.trigger !== 'none' ? ' · Cambio a ' + styles[tactic.response] : ''}
          </p>
          <p className="muted">{agent.identity}</p>
          {(!training || drill !== 1) && (
            <small>
              Rival · {training && drill === 2 ? 'Agresivo' : styles[strategy(opponent).style]} ·
              Integrado · {opponent.wins} V / {opponent.losses} D
            </small>
          )}
          {instructions && (
            <small>
              Solo se aplican tácticas y habilidades permitidas. Se ignoran los cambios de vida, daño y
              reglas.
            </small>
          )}
          <small>{skillInfo(abilityFromPrompt(instructions + ' ' + agent.identity), agent.level)}</small>
        </div>
      </section>
      <form
        className="box stack"
        onSubmit={(e) => {
          e.preventDefault()
          void launch()
        }}
      >
        <div className="row spread">
          <h2>{training ? 'Práctica' : 'Preparación'}</h2>
          <b className="kicker">{training ? 'Sin puntos' : remaining + ' s'}</b>
        </div>
        {training ? (
          <>
            <label>
              Ejercicio
              <select
                value={drill}
                onChange={(e) => {
                  setDrill(+e.target.value)
                  setMode('1v1')
                }}
              >
                {drills.map(([name], i) => (
                  <option key={i} value={i}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <p className="muted">{drills[drill]?.[1]}</p>
            <label>
              Nivel del rival · {level}
              <input
                type="range"
                min="1"
                max={Math.max(100, agent.level)}
                value={level}
                onChange={(e) => setLevel(+e.target.value)}
              />
            </label>
          </>
        ) : null}
        {!training || drill === 3 ? (
          <label>
            Modalidad
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              {['1v1', '2v2', '3v3', '4v4', 'ffa'].map((id) => (
                <option key={id} value={id}>
                  {id === 'ffa' ? 'Todos contra todos' : id + ' · Gimnasio contra bots'}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {ffa && (
          <label>
            Participantes · {size}
            <input
              type="range"
              min={3}
              max={8}
              value={size}
              onChange={(e) => setSize(+e.target.value)}
            />
          </label>
        )}
        {squad.slice(1).map((a, i) => (
          <label key={i}>
            Compañero {i + 1}
            <select
              value={a.id}
              onChange={(e) => {
                const next = [...allies],
                  j = next.indexOf(e.target.value)
                if (j !== -1) next[j] = a.id
                next[i] = e.target.value
                setAllies(next)
              }}
            >
              {other.map((x) => (
                <option value={x.id} key={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        ))}
        {teamSize > 1 && (
          <label>
            Táctica de equipo
            <input
              maxLength={350}
              placeholder="Protejan al compañero herido"
              value={teamOrder}
              onChange={(e) => setTeamOrder(e.target.value)}
            />
          </label>
        )}
        {(!training || drill !== 1) && (
          <label>
            Rival simulado
            <select
              value={opponent.id}
              onChange={(e) => setOpponent(rivals.find((a) => a.id === e.target.value)!)}
            >
              {rivals.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {styles[strategy(a).style]}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Arena
          <select value={arena} onChange={(e) => usePrefs.setState({ arena: +e.target.value })}>
            {arenas.map((a, i) => (
              <option key={a} value={i}>
                {a}
              </option>
            ))}
          </select>
        </label>
        <label>
          Instrucciones privadas
          <textarea
            maxLength={500}
            placeholder="Mantén la distancia. Cuando esté cansado, contraataca con patadas."
            value={order}
            onChange={(e) => setOrder(e.target.value)}
          />
        </label>
        <small>En blanco se conserva la estrategia del gimnasio.</small>
        <label>
          <input type="checkbox" checked={pure} onChange={(e) => setPure(e.target.checked)} /> IA pura ·
          Sin intervenciones
        </label>
        <button type="submit" disabled={pending} className="primary">
          <Swords size={19} />
          {pending ? 'Preparando…' : training ? 'Iniciar práctica' : 'Enviar y pelear'}
        </button>
      </form>
    </div>
  )
}
