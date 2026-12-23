import {
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import {
  Check,
  FlaskConical,
  Lock,
  Plug,
  Plus,
  Save,
  Sparkles,
  Swords,
  Trash2,
  Undo2,
} from 'lucide-react'
import '@fontsource/barlow-condensed/700.css'
import { models } from '../ai'
import {
  attributes,
  createFight,
  interpret,
  step,
  personalities,
  type Personality,
  type Tactic,
} from '../game'
import { newAgent, palette, styles, type Agent } from './agent'
import './gym.css'

export interface GymProps {
  page: 'gym' | 'create' | 'lab'
  agent: Agent
  roster: Agent[]
  select: (id: string) => void
  save: (a: Agent) => Promise<void>
  preview: (a: Agent) => ReactNode
  go: (page: 'play' | 'training' | 'gym' | 'providers' | 'create') => void
}

// Identity plus every memory stays within the 2000 characters a provider receives.
const LIMIT = { name: 32, identity: 600, memory: 160, memories: 8 }
const SPECIALTY_LEVEL = 10

/** Each specialization is an instruction for the interpreter, so it always has a real effect. */
const specialties: Record<string, string> = {
  Resistencia: 'Ahorra energía',
  Agresión: 'Presiona sin descanso',
  Evasión: 'Esquiva y muévete',
  Táctica: 'Contraataca cuando esté cansado',
  Ruptura: 'Agarra y derriba',
  Protección: 'Protege a tu equipo',
  Recuperación: 'Si tengo poca energía, defiende',
  Persecución: 'Perseguir al más débil',
}
const chassis = ['Vértice', 'Spectra', 'Atlas', 'Kairo']
const milestones: [number, string][] = [
  [1, 'Técnica inicial'],
  [5, 'Primera pasiva'],
  [10, 'Especialización'],
  [15, 'Segunda técnica'],
  [20, 'Armadura'],
  [25, 'Definitiva'],
  [30, 'Segunda especialización'],
  [40, 'Transformación'],
  [50, 'Evolución legendaria'],
  [100, 'Prestigio cosmético'],
]

/** Base strategy: identity, then specialization, then memories from oldest to newest. */
export function tacticOf(a: Agent): Tactic {
  let tactic = interpret(a.identity)
  if (a.level >= SPECIALTY_LEVEL && a.specialty)
    tactic = interpret(specialties[a.specialty] ?? a.specialty, tactic)
  if (a.level >= 30 && a.secondary && a.secondary !== a.specialty)
    tactic = interpret(specialties[a.secondary] ?? '', tactic)
  return a.memory.reduce((t, m) => interpret(m, t), tactic)
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const understood = (text: string) => !same(interpret(text), interpret(''))

function describe(t: Tactic): string[] {
  const list: string[] = [styles[t.style]]
  if (t.focus !== 'mixed') list.push({ punch: 'Puños', kick: 'Patadas', grapple: 'Agarres' }[t.focus])
  if (t.target !== 'nearest')
    list.push({ weakest: 'Busca al más débil', protect: 'Protege al equipo' }[t.target])
  if (t.conserve) list.push('Ahorra energía')
  if (t.trigger !== 'none')
    list.push(
      { tired: 'Rival cansado', hurt: 'Con poca vida', lowEnergy: 'Con poca energía' }[t.trigger] +
        ' → ' +
        styles[t.response],
    )
  return list
}

const colorWords: [RegExp, string, string][] = [
  [/\b(roj[oa]s?|carmesi|escarlata|red)\b/, 'rojo', palette[0]!],
  [/\b(azul(es)?|cobalto|blue)\b/, 'azul', palette[1]!],
  [/\b(dorad[oa]s?|oro|amarill[oa]s?|gold|yellow)\b/, 'dorado', palette[2]!],
  [/\b(morad[oa]s?|violetas?|purpuras?|purple)\b/, 'violeta', palette[3]!],
  [/\b(verdes?|turquesas?|esmeralda|green)\b/, 'verde', palette[4]!],
  [/\b(rosas?|rosad[oa]s?|pink)\b/, 'rosa', palette[5]!],
  [/\b(cian|celestes?|cyan)\b/, 'cian', palette[6]!],
  [/\b(blanc[oa]s?|platead[oa]s?|plata|white|silver)\b/, 'blanco', palette[7]!],
  [/\b(naranjas?|orange)\b/, 'naranja', '#ff8a1f'],
  [/\b(negr[oa]s?|grafito|black)\b/, 'grafito', '#30343d'],
]
const chassisWords = [
  /vertice|boxeador|agresiv|angular|afilad/,
  /spectra|liger|agil|esbelt|veloz|sigil/,
  /atlas|pesad|blindad|tanque|robust|macizo/,
  /kairo|tecnic|samur|elegante|contragolpe/,
]
function readLook(text: string) {
  const s = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  const hex = /#[0-9a-f]{6}\b/.exec(s)?.[0]
  const found = colorWords
    .map(([word, name, value]) => ({ at: s.search(word), name, value }))
    .filter((c) => c.at >= 0)
    .sort((a, b) => a.at - b.at)[0]
  const number = /\bchasis\s*([1-4])\b/.exec(s)?.[1]
  const variant = number ? Number(number) - 1 : chassisWords.findIndex((word) => word.test(s))
  return {
    color: hex ?? found?.value,
    colorName: hex ?? found?.name,
    variant: variant < 0 ? undefined : variant,
  }
}

const tint = (color: string) => ({ '--tint': color }) as CSSProperties
const message = (e: unknown) => (e instanceof Error && e.message ? e.message : 'No se pudo guardar.')

export function Gym(props: GymProps) {
  if (props.page === 'lab') return <Lab key={props.agent.id} {...props} />
  return <Editor key={props.page === 'create' ? 'create' : props.agent.id} {...props} />
}

function Roster({
  roster,
  agent,
  pick,
  create,
  disabled,
}: {
  roster: Agent[]
  agent: Agent
  pick: (id: string) => void
  create?: () => void
  disabled?: boolean
}) {
  return (
    <div className="gym-roster" role="group" aria-label="Tus robots">
      {roster.map((a) => (
        <button
          type="button"
          key={a.id}
          className="gym-card"
          style={tint(a.color)}
          aria-pressed={a.id === agent.id}
          disabled={disabled}
          onClick={() => a.id !== agent.id && pick(a.id)}
        >
          <strong>{a.name}</strong>
          <span>
            Nivel {a.level} · {a.wins}V {a.losses}D
          </span>
        </button>
      ))}
      {create && (
        <button type="button" className="gym-card gym-add" disabled={disabled} onClick={create}>
          <Plus size={20} aria-hidden />
          Crear robot
        </button>
      )}
    </div>
  )
}

function Chips({ items }: { items: string[] }) {
  return (
    <ul className="gym-chips">
      {items.map((text) => (
        <li key={text}>{text}</li>
      ))}
    </ul>
  )
}

function Analysis({ agent }: { agent: Agent }) {
  const tactic = tacticOf(agent)
  const values = Object.entries(attributes(agent.level, tactic))
  const total = values.reduce((sum, [, v]) => sum + v, 0)
  return (
    <section className="stack gym-analysis" aria-label="Estilo y atributos">
      <div className="row spread">
        <h3>Así peleará</h3>
        <small>{total} puntos</small>
      </div>
      <Chips items={describe(tactic)} />
      <dl className="gym-stats">
        {values.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
            <div className="bar" aria-hidden>
              <i
                style={{ width: Math.min(100, (value / total) * 300) + '%', background: agent.color }}
              />
            </div>
          </div>
        ))}
      </dl>
      {agent.model !== 'Integrado' && (
        <small>Estimación del motor Integrado. {agent.model} puede decidir otra táctica.</small>
      )}
    </section>
  )
}

type Tab = 'profile' | 'look' | 'memory' | 'progress'
const tabs: [Tab, string][] = [
  ['profile', 'Perfil'],
  ['look', 'Apariencia'],
  ['memory', 'Memoria'],
  ['progress', 'Progreso'],
]

function Editor({ page, agent, roster, select, save, preview, go }: GymProps) {
  const fresh = page === 'create'
  const [blank] = useState(() => newAgent('', '', roster.length % 4))
  const source = fresh ? blank : agent
  const [draft, setDraft] = useState(source)
  const [tab, setTab] = useState<Tab>('profile')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  // Level and record always come from the stored agent, never from the draft.
  const edited: Agent = {
    ...source,
    name: draft.name.trim(),
    identity: draft.identity.trim(),
    color: draft.color,
    variant: draft.variant,
    model: draft.model,
    personality: draft.personality,
    specialty: draft.specialty.trim(),
    secondary: draft.secondary !== draft.specialty ? draft.secondary : undefined,
    memory: draft.memory.map((m) => m.trim()).filter(Boolean),
  }
  const dirty = !same(edited, source)
  const badSpecialty =
    !!edited.specialty && !specialties[edited.specialty] && !understood(edited.specialty)
  const problem = !edited.name
    ? 'Ponle un nombre.'
    : !edited.identity
      ? 'Describe cómo pelea.'
      : badSpecialty
        ? 'La especialización propia no se entiende. Nombra un estilo o una condición.'
        : ''

  const color = useDeferredValue(draft.color)
  const shown = useMemo(
    () => ({ ...source, color, variant: draft.variant }),
    [source, color, draft.variant],
  )

  function change(patch: Partial<Agent>) {
    setDraft((d) => ({ ...d, ...patch }))
    setNotice('')
    setError('')
  }
  function leave(action: () => void) {
    if (!dirty || window.confirm('Hay cambios sin guardar. ¿Descartarlos?')) action()
  }
  async function submit() {
    if (problem || busy) return
    setBusy(true)
    setError('')
    try {
      await save(edited)
      setDraft(edited)
      setNotice('Cambios guardados.')
      if (fresh) go('gym')
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  const profile = (
    <Profile draft={draft} change={change} providers={() => leave(() => go('providers'))} />
  )
  const look = <Look draft={draft} change={change} />
  return (
    <div className="gym" style={tint(draft.color)}>
      {!fresh && (
        <Roster
          roster={roster}
          agent={agent}
          disabled={busy}
          pick={(id) => leave(() => select(id))}
          create={() => leave(() => go('create'))}
        />
      )}
      <div className="columns gym-main">
        <div className="stack gym-stage">
          <div className="preview">{preview(shown)}</div>
          <div className="row spread">
            <div className="gym-title">
              <h2>{draft.name.trim() || 'Sin nombre'}</h2>
              <span className="muted">
                Nivel {source.level} · {source.wins} victorias · {source.losses} derrotas
              </span>
            </div>
            {!fresh && (
              <div className="row">
                <button type="button" disabled={busy} onClick={() => leave(() => go('training'))}>
                  Entrenar
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() => leave(() => go('play'))}
                >
                  <Swords size={18} aria-hidden />
                  Pelear
                </button>
              </div>
            )}
          </div>
          <Analysis agent={edited} />
        </div>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          {!fresh && (
            <div className="gym-tabs" role="group" aria-label="Secciones">
              {tabs.map(([id, label]) => (
                <button type="button" key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>
                  {label}
                </button>
              ))}
            </div>
          )}
          <fieldset className="stack gym-fields" disabled={busy}>
            {fresh ? (
              <>
                {profile}
                {look}
              </>
            ) : tab === 'profile' ? (
              profile
            ) : tab === 'look' ? (
              look
            ) : tab === 'memory' ? (
              <Memory draft={draft} change={change} />
            ) : (
              <Progress agent={source} draft={draft} change={change} />
            )}
          </fieldset>
          <div className="gym-save">
            <div role="status">
              {busy
                ? 'Guardando…'
                : dirty
                  ? problem || 'Cambios sin guardar.'
                  : notice || 'Todo guardado.'}
            </div>
            <div className="row">
              {dirty && !fresh && (
                <button type="button" disabled={busy} onClick={() => change(source)}>
                  <Undo2 size={18} aria-hidden />
                  Descartar
                </button>
              )}
              <button type="submit" className="primary" disabled={busy || !dirty || !!problem}>
                <Save size={18} aria-hidden />
                {fresh ? 'Crear robot' : 'Guardar'}
              </button>
            </div>
            {error && <p role="alert">{error}</p>}
          </div>
        </form>
      </div>
    </div>
  )
}

interface PartProps {
  draft: Agent
  change: (patch: Partial<Agent>) => void
}

function Profile({ draft, change, providers }: PartProps & { providers: () => void }) {
  const available = models()
  const offline = !available.includes(draft.model)
  const tones = personalities.includes(draft.personality)
    ? personalities
    : [draft.personality, ...personalities]
  return (
    <section className="box stack">
      <h3>Identidad</h3>
      <label>
        Nombre
        <input
          value={draft.name}
          maxLength={LIMIT.name}
          autoComplete="off"
          onChange={(e) => change({ name: e.target.value })}
        />
      </label>
      <label>
        Cómo pelea
        <textarea
          rows={4}
          value={draft.identity}
          maxLength={LIMIT.identity}
          placeholder="Contraataca con patadas. Si está cansado, presiona."
          onChange={(e) => change({ identity: e.target.value })}
        />
      </label>
      {!!draft.identity.trim() && !understood(draft.identity) && (
        <small>El motor Integrado no reconoce un estilo concreto. Peleará equilibrado.</small>
      )}
      <label>
        Personalidad
        <select
          value={draft.personality}
          onChange={(e) => change({ personality: e.target.value as Personality })}
        >
          {tones.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <small>Define sus comentarios públicos al inicio del asalto.</small>
      </label>
      <label>
        Modelo de IA
        <select value={draft.model} onChange={(e) => change({ model: e.target.value })}>
          {offline && <option value={draft.model}>{draft.model} (desconectado)</option>}
          {available.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      {offline && <small>Conecta su proveedor o elige otro modelo antes de pelear.</small>}
      <div>
        <button type="button" onClick={providers}>
          <Plug size={18} aria-hidden />
          Conectar proveedores
        </button>
      </div>
    </section>
  )
}

function Look({ draft, change }: PartProps) {
  const [text, setText] = useState('')
  const [result, setResult] = useState('')
  function apply() {
    const look = readLook(text)
    const parts: string[] = []
    if (look.color) parts.push('color ' + look.colorName)
    if (look.variant !== undefined) parts.push('chasis ' + chassis[look.variant])
    if (parts.length)
      change({ color: look.color ?? draft.color, variant: look.variant ?? draft.variant })
    setResult(
      parts.length
        ? 'Aplicado: ' + parts.join(' y ') + '.'
        : 'No se reconoció nada. Prueba con un color y un tipo, como «azul y pesado».',
    )
  }
  return (
    <section className="box stack">
      <h3>Apariencia</h3>
      <label>
        Descríbelo
        <input
          value={text}
          maxLength={200}
          placeholder="Blindado y pesado, color dorado"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            e.preventDefault()
            if (text.trim()) apply()
          }}
        />
      </label>
      <div className="row">
        <button type="button" disabled={!text.trim()} onClick={apply}>
          <Sparkles size={18} aria-hidden />
          Aplicar descripción
        </button>
        <span role="status" className="muted">
          {result}
        </span>
      </div>
      <div className="stack gym-group" role="group" aria-label="Chasis">
        <strong>Chasis</strong>
        <div className="gym-chassis">
          {chassis.map((name, i) => (
            <button
              type="button"
              key={name}
              aria-pressed={draft.variant === i}
              onClick={() => change({ variant: i })}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="stack gym-group" role="group" aria-label="Color">
        <strong>Color</strong>
        <div className="row">
          {palette.map((value, i) => (
            <button
              type="button"
              key={value}
              className="gym-swatch"
              style={{ background: value }}
              aria-label={'Color ' + colorWords[i]![1]}
              aria-pressed={draft.color.toLowerCase() === value}
              onClick={() => change({ color: value })}
            >
              {draft.color.toLowerCase() === value && <Check size={20} aria-hidden />}
            </button>
          ))}
          <label className="gym-custom">
            <input
              type="color"
              value={draft.color}
              onChange={(e) => change({ color: e.target.value })}
            />
            Personalizado
          </label>
        </div>
      </div>
      <small>La apariencia no añade puntos ni cambia el alcance.</small>
    </section>
  )
}

function Memory({ draft, change }: PartProps) {
  const [text, setText] = useState('')
  const full = draft.memory.length >= LIMIT.memories
  const repeated = draft.memory.some((m) => m.trim() === text.trim())
  function add() {
    if (!text.trim() || full || repeated) return
    change({ memory: [...draft.memory, text.trim()] })
    setText('')
  }
  return (
    <section className="box stack">
      <div className="row spread">
        <h3>Memoria</h3>
        <small>
          {draft.memory.length} de {LIMIT.memories}
        </small>
      </div>
      <p className="muted">
        Lecciones que aplica en cada combate. Si se contradicen, manda la más reciente.
      </p>
      {draft.memory.length ? (
        <ol className="gym-memories">
          {draft.memory.map((memory, i) => (
            <li key={i}>
              <div>
                <textarea
                  rows={2}
                  aria-label={'Memoria ' + (i + 1)}
                  value={memory}
                  maxLength={Math.max(LIMIT.memory, memory.length)}
                  onChange={(e) =>
                    change({ memory: draft.memory.map((m, j) => (j === i ? e.target.value : m)) })
                  }
                />
                <small>
                  {understood(memory)
                    ? 'Entendido: ' + describe(interpret(memory)).join(' · ')
                    : 'Sin efecto con el motor Integrado.'}
                </small>
              </div>
              <button
                type="button"
                aria-label={'Eliminar memoria ' + (i + 1)}
                onClick={() => change({ memory: draft.memory.filter((_, j) => j !== i) })}
              >
                <Trash2 size={18} aria-hidden />
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p>Aún no hay lecciones. Añade una o prueba una instrucción en el laboratorio.</p>
      )}
      <label>
        Nueva lección
        <textarea
          rows={2}
          value={text}
          maxLength={LIMIT.memory}
          disabled={full}
          placeholder="Si tengo poca energía, defiende."
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <div className="row">
        <button type="button" disabled={!text.trim() || full || repeated} onClick={add}>
          <Plus size={18} aria-hidden />
          Añadir lección
        </button>
        {(full || (repeated && !!text.trim())) && (
          <small>
            {full ? 'Memoria llena. Elimina una lección para añadir otra.' : 'Ya la recuerda.'}
          </small>
        )}
      </div>
    </section>
  )
}

function Progress({ agent, draft, change }: PartProps & { agent: Agent }) {
  const [own, setOwn] = useState(!!draft.specialty && !specialties[draft.specialty])
  const custom = own || (!!draft.specialty && !specialties[draft.specialty])
  const open = agent.level >= SPECIALTY_LEVEL
  const next = milestones.find(([level]) => level > agent.level)
  return (
    <>
      <section className="box stack">
        <h3>Especialización</h3>
        {open ? (
          <>
            <label>
              Rama
              <select
                value={custom ? 'custom' : draft.specialty}
                onChange={(e) => {
                  setOwn(e.target.value === 'custom')
                  change({ specialty: e.target.value === 'custom' ? '' : e.target.value })
                }}
              >
                <option value="">Sin elegir</option>
                {Object.keys(specialties).map((s) => (
                  <option key={s}>{s}</option>
                ))}
                <option value="custom">Variante propia</option>
              </select>
            </label>
            {custom && (
              <label>
                Tu variante
                <input
                  value={draft.specialty}
                  maxLength={80}
                  placeholder="Contraataca con patadas"
                  onChange={(e) => change({ specialty: e.target.value })}
                />
              </label>
            )}
            {!custom && draft.specialty && <p className="muted">{specialties[draft.specialty]}.</p>}
            {agent.level >= 30 && (
              <label>
                Segunda especialización
                <select
                  value={draft.secondary === draft.specialty ? '' : (draft.secondary ?? '')}
                  onChange={(e) => change({ secondary: e.target.value || undefined })}
                >
                  <option value="">Sin elegir</option>
                  {Object.keys(specialties)
                    .filter((s) => s !== draft.specialty)
                    .map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                </select>
                <small>Elige una rama distinta para combinar sus efectos.</small>
              </label>
            )}
          </>
        ) : (
          <p className="gym-locked">
            <Lock size={18} aria-hidden />
            Se elige al llegar al nivel {SPECIALTY_LEVEL}. Ahora está en el nivel {agent.level}.
          </p>
        )}
      </section>
      <section className="box stack">
        <h3>Hitos</h3>
        <p className="muted">
          Solo una victoria válida sube de nivel, y cada nivel suma 5 puntos de atributos.
          {next && ` Faltan ${next[0] - agent.level} para «${next[1]}».`}
        </p>
        <ol className="gym-milestones">
          {milestones.map(([level, name]) => (
            <li key={level} data-reached={agent.level >= level}>
              <b>{level}</b>
              <span>{name}</span>
              <small>{agent.level >= level ? 'Alcanzado' : 'Bloqueado'}</small>
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}

interface Rival {
  id: string
  name: string
  color: string
  variant: number
  tactic: Tactic
}
interface Tally {
  wins: number
  draws: number
  dealt: number
  taken: number
}
interface Report {
  text: string
  rival: string
  count: number
  base: Tally
  trial: Tally
}

function duel(agent: Agent, tactic: Tactic, rival: Rival, tally: Tally) {
  const { name, color, variant, level } = agent
  // Equal level, so the result measures the instruction and not the points.
  const fight = createFight(
    [
      { id: 'agent', name, color, variant, level, team: 0, tactic },
      { ...rival, id: 'rival', level, team: 1 },
    ],
    { pure: true },
  )
  while (fight.phase !== 'end') step(fight)
  if (fight.winner === 0) tally.wins++
  if (fight.winner === null) tally.draws++
  tally.dealt += fight.fighters[0]!.damage
  tally.taken += fight.fighters[1]!.damage
}

function verdict({ base, trial, count }: Report) {
  const p = base.wins / count
  const q = trial.wins / count
  const margin = 1.96 * Math.sqrt((p * (1 - p) + q * (1 - q)) / count)
  if (Math.abs(q - p) <= margin) return 'Sin diferencia clara. La variación puede deberse al azar.'
  return q > p
    ? 'La instrucción mejora sus resultados contra este rival.'
    : 'La instrucción empeora sus resultados contra este rival.'
}

function Lab({ agent, roster, select, save, preview, go }: GymProps) {
  const [text, setText] = useState('')
  const [rivalId, setRivalId] = useState('balanced')
  const [count, setCount] = useState(40)
  const [done, setDone] = useState<number | null>(null)
  const [report, setReport] = useState<Report | null>(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const job = useRef(0)
  const hint = useId()
  useEffect(
    () => () => {
      job.current++
    },
    [],
  )

  const running = done !== null
  const base = tacticOf(agent)
  const trial = interpret(text, base)
  const changes = !!text.trim() && !same(base, trial)
  const others = roster.filter((a) => a.id !== agent.id)
  const full = agent.memory.length >= LIMIT.memories

  function reset() {
    setReport(null)
    setNotice('')
    setError('')
  }
  function rival(): Rival {
    const other = others.find((a) => a.id === rivalId)
    if (other) return { ...other, tactic: tacticOf(other) }
    const style =
      (Object.keys(styles) as (keyof typeof styles)[]).find((s) => s === rivalId) ?? 'balanced'
    return {
      id: style,
      name: 'Sparring ' + styles[style].toLowerCase(),
      color: palette[7]!,
      variant: 0,
      tactic: { ...interpret(''), style },
    }
  }
  async function run() {
    const id = ++job.current
    const opponent = rival()
    const result: Report = {
      text: text.trim(),
      rival: opponent.name,
      count,
      base: { wins: 0, draws: 0, dealt: 0, taken: 0 },
      trial: { wins: 0, draws: 0, dealt: 0, taken: 0 },
    }
    reset()
    setDone(0)
    try {
      for (let i = 0; i < count; i++) {
        duel(agent, base, opponent, result.base)
        duel(agent, trial, opponent, result.trial)
        // Yield so the progress paints and the experiment can be cancelled.
        await new Promise((resolve) => setTimeout(resolve))
        if (job.current !== id) return
        setDone(i + 1)
      }
      setReport(result)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'El experimento falló.')
    }
    setDone(null)
  }
  function cancel() {
    job.current++
    setDone(null)
  }
  async function remember(lesson: string) {
    setSaving(true)
    setError('')
    try {
      await save({ ...agent, memory: [...agent.memory, lesson] })
      setReport(null)
      setText('')
      setNotice('Lección guardada en la memoria de ' + agent.name + '.')
    } catch (e) {
      setError(message(e))
    } finally {
      setSaving(false)
    }
  }

  const locked = running || saving
  return (
    <div className="gym" style={tint(agent.color)}>
      <Roster roster={roster} agent={agent} pick={select} disabled={locked} />
      <div className="columns gym-main">
        <div className="stack gym-stage">
          <div className="preview">{preview(agent)}</div>
          <div className="stack gym-group">
            <h3>Táctica actual</h3>
            <Chips items={describe(base)} />
          </div>
        </div>
        <div className="stack">
          <form
            className="box stack"
            onSubmit={(e) => {
              e.preventDefault()
              if (changes && !locked) void run()
            }}
          >
            <h2>Prueba una instrucción</h2>
            <p className="muted">
              Compara a {agent.name} con y sin ella en combates simulados en tu equipo, con el motor
              Integrado y al mismo nivel. No cuentan para su récord.
            </p>
            <label>
              Instrucción
              <textarea
                rows={3}
                value={text}
                maxLength={LIMIT.memory}
                disabled={locked}
                aria-describedby={hint}
                placeholder="Ahorra energía y contraataca cuando esté cansado."
                onChange={(e) => {
                  setText(e.target.value)
                  reset()
                }}
              />
            </label>
            <div id={hint} className="stack gym-group">
              {changes ? (
                <>
                  <small>Táctica con la instrucción</small>
                  <Chips items={describe(trial)} />
                </>
              ) : (
                <small>
                  {text.trim()
                    ? 'No cambia su táctica actual. Prueba otro estilo, golpe o condición.'
                    : 'Nombra un estilo, un tipo de golpe o una condición.'}
                </small>
              )}
            </div>
            <div className="gym-pair">
              <label>
                Rival
                <select
                  value={rivalId}
                  disabled={locked}
                  onChange={(e) => {
                    setRivalId(e.target.value)
                    reset()
                  }}
                >
                  <optgroup label="Sparring">
                    {Object.entries(styles).map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </optgroup>
                  {!!others.length && (
                    <optgroup label="Tus robots">
                      {others.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </label>
              <label>
                Combates por táctica
                <select
                  value={count}
                  disabled={locked}
                  onChange={(e) => {
                    setCount(Number(e.target.value))
                    reset()
                  }}
                >
                  {[20, 40, 100].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="row">
              {running ? (
                <button type="button" onClick={cancel}>
                  Cancelar
                </button>
              ) : (
                <button type="submit" className="primary" disabled={!changes || saving}>
                  <FlaskConical size={18} aria-hidden />
                  Ejecutar experimento
                </button>
              )}
              {running && (
                <progress className="gym-progress" aria-label="Progreso" max={count} value={done} />
              )}
            </div>
            <div role="status">{notice}</div>
            {error && <p role="alert">{error}</p>}
          </form>
          {report && (
            <section className="box stack" aria-label="Resultado del experimento">
              <h3>Contra {report.rival}</h3>
              <p role="status">{verdict(report)}</p>
              <table className="gym-table">
                <thead>
                  <tr>
                    <th scope="col">
                      <span className="sr-only">Medida</span>
                    </th>
                    <th scope="col">Actual</th>
                    <th scope="col">Con instrucción</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">Victorias</th>
                    {[report.base, report.trial].map((t, i) => (
                      <td key={i}>{Math.round((t.wins / report.count) * 100)} %</td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Empates</th>
                    {[report.base, report.trial].map((t, i) => (
                      <td key={i}>{t.draws}</td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Daño causado</th>
                    {[report.base, report.trial].map((t, i) => (
                      <td key={i}>{Math.round(t.dealt / report.count)}</td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Daño recibido</th>
                    {[report.base, report.trial].map((t, i) => (
                      <td key={i}>{Math.round(t.taken / report.count)}</td>
                    ))}
                  </tr>
                </tbody>
              </table>
              <small>{report.count} combates por táctica. El daño es la media por combate.</small>
              <div className="row">
                <button
                  type="button"
                  className="primary"
                  disabled={full || saving}
                  onClick={() => void remember(report.text)}
                >
                  <Save size={18} aria-hidden />
                  {saving ? 'Guardando…' : 'Guardar en memoria'}
                </button>
                <button type="button" disabled={saving} onClick={reset}>
                  Descartar
                </button>
              </div>
              {full && (
                <div className="row">
                  <small>Memoria llena. Elimina una lección en el gimnasio.</small>
                  <button type="button" onClick={() => go('gym')}>
                    Ir al gimnasio
                  </button>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
