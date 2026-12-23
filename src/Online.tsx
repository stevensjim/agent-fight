import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  Eye,
  LogOut,
  Play,
  Plus,
  RefreshCw,
  Share2,
  WifiOff,
  Zap,
} from 'lucide-react'
import type { Rules, Tactic } from './game/index'
import { squadSize } from './net/types'
import { inviteLink, Network } from './net/index'
import type {
  Client,
  Listing,
  Member,
  Mode,
  Options,
  Profile,
  Role,
  RoomState,
  Transport,
} from './net/index'
import './online.css'

export interface OnlineProps {
  squad?: Profile[]
  profile: Profile
  resolve: (text: string, size: number) => Promise<Tactic[]>
  renderFight: (room: RoomState, client: Client) => ReactNode
  exit: () => void
}

type Invite = { code: string; transport: Transport; role: Role }
type Settings = {
  private: boolean
  instant: boolean
  rules: Pick<Rules, 'rounds' | 'duration' | 'rest' | 'pure'>
}
type Enter = (transport: Transport, action: (client: Client) => void) => void

const MODES: { id: Mode; label: string; detail: string }[] = [
  { id: '1v1', label: '1 vs 1', detail: 'Duelo directo' },
  { id: '2v2', label: '2 vs 2', detail: '4 agentes' },
  { id: '3v3', label: '3 vs 3', detail: '4 o 6 agentes' },
  { id: '4v4', label: '4 vs 4', detail: '4 a 8 agentes' },
  { id: 'gym2', label: 'Gimnasio 2 vs 2', detail: '2 agentes por dueño' },
  { id: 'gym3', label: 'Gimnasio 3 vs 3', detail: '3 agentes por dueño' },
  { id: 'gym4', label: 'Gimnasio 4 vs 4', detail: '4 agentes por dueño' },
  { id: 'ffa', label: 'Todos contra todos', detail: '3 a 8 agentes' },
  { id: 'ranked', label: 'Clasificatoria', detail: 'Mismo nivel para ambos' },
  { id: 'tournament', label: 'Torneo', detail: '4 u 8 agentes' },
]
const PHASES: Record<Listing['phase'], string> = {
  lobby: 'En sala',
  prep: 'Preparación',
  fight: 'En combate',
  result: 'Resultado',
}
const STYLES: Record<Tactic['style'], string> = {
  balanced: 'Equilibrado',
  pressure: 'Presión',
  counter: 'Contraataque',
  defensive: 'Defensivo',
  evasive: 'Evasivo',
  grappler: 'Agarre',
}
const FOCUS: Record<Tactic['focus'], string> = {
  mixed: 'golpes variados',
  punch: 'puños',
  kick: 'patadas',
  grapple: 'derribos y llaves',
}
const TARGETS: Record<Tactic['target'], string> = {
  nearest: 'al rival más cercano',
  weakest: 'al rival más débil',
  protect: 'a quien amenace a su equipo',
}
const TRIGGERS: Record<Exclude<Tactic['trigger'], 'none'>, string> = {
  tired: 'Si el rival se cansa',
  hurt: 'Si hay poca vida',
  lowEnergy: 'Si le falta energía',
}
const CODE = /^[A-Z2-9]{8}$/

const isCompetitive = (mode: Mode) => mode === 'ranked' || mode === 'tournament'
const isTeams = (mode: Mode) => squadSize(mode) > 1 || mode === '2v2' || mode === '3v3' || mode === '4v4'
const modeLabel = (mode: Mode) => MODES.find((m) => m.id === mode)?.label ?? mode

function readInvite(): Invite | null {
  const query = new URLSearchParams(location.search)
  const code = query.get('code')
  if (!code) return null
  return {
    code: code.trim().toUpperCase(),
    transport: query.get('transport') === 'server' ? 'server' : 'peer',
    role: query.get('role') === 'spectator' ? 'spectator' : 'player',
  }
}

function clearInvite() {
  const url = new URL(location.href)
  for (const key of ['code', 'transport', 'role']) url.searchParams.delete(key)
  history.replaceState(history.state, '', url)
}

function toOptions(mode: Mode, settings: Settings): Options {
  return {
    mode,
    private: settings.private,
    instant: mode === 'ffa' && settings.instant,
    rules: settings.private && !isCompetitive(mode) ? settings.rules : undefined,
  }
}

/** Why the host cannot start yet, or null when the room is complete. */
function missing(room: RoomState, players: Member[]): string | null {
  const count = players.length
  if (players.some((m) => !m.online)) return 'Hay un agente reconectando'
  if (squadSize(room.mode) > 1) return count === room.capacity ? null : 'Falta el gimnasio rival'
  if (room.mode === 'tournament')
    return count === 4 || count === 8 ? null : 'El torneo necesita 4 u 8 agentes'
  if (room.mode === 'ffa') return count >= 3 ? null : 'Se necesitan al menos 3 agentes'
  if (room.mode === '3v3' || room.mode === '4v4')
    return count >= 4 && count % 2 === 0 ? null : 'Se necesita un número par de agentes, mínimo 4'
  return count === room.capacity ? null : `Faltan ${room.capacity - count} para empezar`
}

export function Online({ profile, squad = [], resolve, renderFight, exit }: OnlineProps) {
  const active = useRef<Network | null>(null)
  const lastState = useRef(0)
  const [client, setClient] = useState<Network | null>(null)
  const [room, setRoom] = useState<RoomState | null>(null)
  const [error, setError] = useState('')
  const [lost, setLost] = useState(false)
  const [stale, setStale] = useState(false)
  const [invite, setInvite] = useState(readInvite)

  const [allowHandoff, setAllowHandoff] = useState(false)
  const entrant = { ...profile, allowHandoff }

  useEffect(() => () => active.current?.leave(), [])

  useEffect(() => {
    if (!error || lost) return
    const timer = setTimeout(() => setError(''), 7000)
    return () => clearTimeout(timer)
  }, [error, lost])

  // Preparation and combat publish continuously. Silence means the client is resuming its seat.
  const live = room?.phase === 'prep' || room?.phase === 'fight'
  useEffect(() => {
    if (!live) return
    const timer = setInterval(() => setStale(Date.now() - lastState.current > 3000), 1000)
    return () => {
      clearInterval(timer)
      setStale(false)
    }
  }, [live])

  function reset() {
    active.current?.leave()
    active.current = null
    setClient(null)
    setRoom(null)
    setLost(false)
  }

  const enter: Enter = (transport, action) => {
    reset()
    setError('')
    let joined = false
    const next = new Network(
      transport,
      (state) => {
        joined = true
        lastState.current = Date.now()
        setStale(false)
        setLost(false)
        setRoom(state)
      },
      (message) => {
        setError(message)
        // These two end the session. Any other error inside a room is a refused action.
        if (!joined) setClient(null)
        else if (/^(Conexión perdida|Sesión caducada)/.test(message)) setLost(true)
      },
      squad,
    )
    active.current = next
    setClient(next)
    action(next)
  }

  function dismissInvite() {
    clearInvite()
    setInvite(null)
  }

  function leaveRoom() {
    reset()
    setError('')
    dismissInvite()
  }

  function goHome() {
    reset()
    clearInvite()
    exit()
  }

  const toast = error && !lost && (
    <div className="toast" role="alert">
      {error}
    </div>
  )

  if (!room || !client) {
    return (
      <>
        <Hub
          profile={entrant}
          setAllowHandoff={setAllowHandoff}
          squad={squad}
          invite={invite}
          dismissInvite={dismissInvite}
          enter={enter}
          connecting={!!client}
          cancel={reset}
          exit={goHome}
        />
        {toast}
      </>
    )
  }

  const me = room.members.find((m) => m.id === room.you)

  if (lost) {
    const { transport, code } = room
    const role = me?.role ?? 'player'
    return (
      <main className="page online-center">
        <section className="box stack online-notice" role="alert">
          <WifiOff aria-hidden="true" size={36} />
          <h1>Conexión perdida</h1>
          <p className="muted">
            No se pudo recuperar tu puesto en la sala {code}. Puedes intentar entrar de nuevo si sigue
            abierta.
          </p>
          <div className="row">
            <button
              type="button"
              className="primary"
              onClick={() => enter(transport, (c) => c.join(code, entrant, role))}
            >
              <RefreshCw aria-hidden="true" size={18} />
              Volver a entrar
            </button>
            <button type="button" onClick={leaveRoom}>
              Ver otras salas
            </button>
            <button type="button" onClick={goHome}>
              Inicio
            </button>
          </div>
        </section>
      </main>
    )
  }

  const mayTransfer =
    room.transport === 'peer' &&
    room.hostId === room.you &&
    room.members.some((m) => m.ownerId !== room.you)
  const reconnecting = stale && (
    <div className="online-reconnecting" role="status">
      <RefreshCw aria-hidden="true" size={16} />
      Reconectando con la sala
    </div>
  )

  if (room.fight && (room.phase === 'fight' || room.phase === 'result')) {
    return (
      <>
        {renderFight(room, client)}
        {reconnecting}
        {toast}
      </>
    )
  }

  return (
    <main className="page online">
      <header>
        <div>
          <p className="kicker">
            {room.private ? 'Sala privada' : 'Sala pública'} ·{' '}
            {room.transport === 'server' ? 'Servidor' : 'P2P'}
          </p>
          <h1>{modeLabel(room.mode)}</h1>
        </div>
        <div className="row">
          <LeaveButton mayTransfer={mayTransfer} leave={leaveRoom} label="Salir de la sala" />
          <LeaveButton mayTransfer={mayTransfer} leave={goHome} label="Inicio" />
        </div>
      </header>
      {room.phase === 'prep' ? (
        <Preparation
          key={room.bracket.length + ':' + (room.bracket[0]?.join() ?? '')}
          room={room}
          me={me}
          client={client}
          resolve={resolve}
        />
      ) : (
        <Lobby room={room} me={me} client={client} />
      )}
      {reconnecting}
      {toast}
    </main>
  )
}

function LeaveButton({
  mayTransfer,
  leave,
  label,
}: {
  mayTransfer: boolean
  leave: () => void
  label: string
}) {
  const [armed, setArmed] = useState(false)
  return (
    <button
      type="button"
      onClick={() => (mayTransfer && !armed ? setArmed(true) : leave())}
      onBlur={() => setArmed(false)}
    >
      <LogOut aria-hidden="true" size={17} />
      {armed ? 'Confirmar salida' : label}
    </button>
  )
}

function Hub({
  profile,
  setAllowHandoff,
  squad,
  invite,
  dismissInvite,
  enter,
  connecting,
  cancel,
  exit,
}: {
  profile: Profile
  setAllowHandoff: (allowed: boolean) => void
  squad: Profile[]
  invite: Invite | null
  dismissInvite: () => void
  enter: Enter
  connecting: boolean
  cancel: () => void
  exit: () => void
}) {
  const [mode, setMode] = useState<Mode>('1v1')
  const [chosen, setChosen] = useState<Transport>(invite?.transport ?? 'peer')
  const [creating, setCreating] = useState(false)
  const [settings, setSettings] = useState<Settings>({
    private: false,
    instant: true,
    rules: { rounds: 3, duration: 60, rest: 20, pure: false },
  })
  const [code, setCode] = useState('')
  const size = squadSize(mode)
  const roster = [profile, ...squad.slice(0, size - 1)]
  const incomplete =
    size > 1 &&
    (roster.length !== size ||
      roster.some((p) => !p.id) ||
      new Set(roster.map((p) => p.id)).size !== size)
  const competitive = isCompetitive(mode)
  const transport = competitive ? 'server' : chosen

  function joinByCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
    enter(chosen, (c) =>
      c.join(code, profile, submitter?.value === 'spectator' ? 'spectator' : 'player'),
    )
  }

  return (
    <main className="page online">
      <header>
        <div>
          <p className="kicker">Compites con {profile.name}</p>
          <h1>Multijugador</h1>
        </div>
        <button type="button" onClick={exit}>
          <ArrowLeft aria-hidden="true" size={18} />
          Inicio
        </button>
      </header>

      {connecting && (
        <div className="box row spread online-connecting" role="status">
          <span className="row">
            <RefreshCw className="online-spin" aria-hidden="true" size={20} />
            Conectando con la sala
          </span>
          <button type="button" onClick={cancel}>
            Cancelar
          </button>
        </div>
      )}

      <fieldset className="online-fields stack" disabled={connecting}>
        {chosen === 'peer' && (
          <label>
            <input
              type="checkbox"
              checked={profile.allowHandoff}
              onChange={(e) => setAllowHandoff(e.target.checked)}
            />
            Permitir relevo P2P. Si todos aceptan, otro jugador recibirá las tácticas interpretadas y las
            credenciales de recuperación para continuar si sale el anfitrión.
          </label>
        )}
        {invite && (
          <InviteCard invite={invite} profile={profile} enter={enter} dismiss={dismissInvite} />
        )}

        <section className="box stack" aria-labelledby="online-mode">
          <div className="row spread">
            <h2 id="online-mode">Elige combate</h2>
            <TransportPicker value={transport} onChange={setChosen} serverOnly={competitive} />
          </div>
          <div className="online-modes">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={m.id === mode}
                onClick={() => setMode(m.id)}
              >
                <strong>{m.label}</strong>
                <small>{m.detail}</small>
              </button>
            ))}
          </div>
          {size > 1 && (
            <p role="status">
              {incomplete
                ? 'Necesitas ' + size + ' agentes distintos en tu gimnasio.'
                : 'Tu equipo · ' + roster.map((p) => p.name).join(' · ')}
            </p>
          )}
          <p className="muted">
            {competitive
              ? 'Este modo se arbitra siempre en el servidor.'
              : transport === 'peer'
                ? 'El anfitrión arbitra desde su navegador. El resultado no se verifica. Usa el servidor si no confías en los participantes.'
                : 'El servidor arbitra la partida y la sala continúa aunque salga el anfitrión.'}
          </p>
          <div className="row">
            <button
              type="button"
              className="primary"
              disabled={incomplete}
              onClick={() => enter(transport, (c) => c.quick(profile, mode))}
            >
              <Zap aria-hidden="true" size={19} />
              Partida rápida
            </button>
            <button type="button" aria-expanded={creating} onClick={() => setCreating(!creating)}>
              <Plus aria-hidden="true" size={18} />
              Crear sala
            </button>
          </div>
          {creating && (
            <div className="online-create stack">
              <RoomSettings mode={mode} value={settings} onChange={setSettings} />
              <button
                type="button"
                className="primary online-start"
                disabled={incomplete}
                onClick={() => enter(transport, (c) => c.create(profile, toOptions(mode, settings)))}
              >
                Abrir sala {settings.private ? 'privada' : 'pública'}
              </button>
            </div>
          )}
        </section>

        <div className="online-lower">
          <PublicRooms transport={chosen} setTransport={setChosen} profile={profile} enter={enter} />
          <form className="box stack" onSubmit={joinByCode}>
            <h2>Tengo un código</h2>
            <label>
              Código de sala
              <input
                className="online-code-input"
                value={code}
                onChange={(e) =>
                  setCode(
                    e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z2-9]/g, '')
                      .slice(0, 8),
                  )
                }
                pattern="[A-Z2-9]{8}"
                title="8 letras o números"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                required
              />
            </label>
            <p className="muted">Se buscará en {chosen === 'peer' ? 'P2P' : 'el servidor'}.</p>
            <div className="row">
              <button type="submit" value="player" className="primary">
                Entrar
              </button>
              <button type="submit" value="spectator">
                <Eye aria-hidden="true" size={18} />
                Observar
              </button>
            </div>
          </form>
        </div>
      </fieldset>
    </main>
  )
}

function InviteCard({
  invite,
  profile,
  enter,
  dismiss,
}: {
  invite: Invite
  profile: Profile
  enter: Enter
  dismiss: () => void
}) {
  const valid = CODE.test(invite.code)
  const watching = invite.role === 'spectator'
  return (
    <section className="box online-invite row spread">
      <div>
        <p className="kicker">{watching ? 'Invitación para observar' : 'Invitación a combatir'}</p>
        <h2>{valid ? `Sala ${invite.code}` : 'Enlace incorrecto'}</h2>
        {!valid && <p className="muted">El código del enlace no es válido. Pide uno nuevo.</p>}
      </div>
      <div className="row">
        {valid && (
          <button
            type="button"
            className="primary"
            onClick={() => enter(invite.transport, (c) => c.join(invite.code, profile, invite.role))}
          >
            {watching ? 'Observar combate' : `Entrar con ${profile.name}`}
          </button>
        )}
        <button type="button" onClick={dismiss}>
          Descartar
        </button>
      </div>
    </section>
  )
}

function TransportPicker({
  value,
  onChange,
  serverOnly = false,
}: {
  value: Transport
  onChange: (transport: Transport) => void
  serverOnly?: boolean
}) {
  return (
    <div className="online-segment" role="group" aria-label="Conexión">
      <button
        type="button"
        aria-pressed={value === 'peer'}
        disabled={serverOnly}
        onClick={() => onChange('peer')}
      >
        P2P
      </button>
      <button type="button" aria-pressed={value === 'server'} onClick={() => onChange('server')}>
        Servidor
      </button>
    </div>
  )
}

function PublicRooms({
  transport,
  setTransport,
  profile,
  enter,
}: {
  transport: Transport
  setTransport: (transport: Transport) => void
  profile: Profile
  enter: Enter
}) {
  const [refresh, setRefresh] = useState(0)
  const [result, setResult] = useState<{ rooms: Listing[]; failure: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    let failure = ''
    setResult(null)
    const directory = new Network(
      transport,
      () => {},
      (message) => (failure = message),
    )
    void directory.list().then((rooms) => {
      if (!cancelled) setResult({ rooms, failure })
    })
    return () => {
      cancelled = true
    }
  }, [transport, refresh])

  return (
    <section className="box stack" aria-labelledby="online-rooms">
      <div className="row spread">
        <h2 id="online-rooms">Salas públicas</h2>
        <div className="row">
          <TransportPicker value={transport} onChange={setTransport} />
          <button
            type="button"
            onClick={() => setRefresh(refresh + 1)}
            disabled={!result}
            aria-label="Actualizar salas"
          >
            <RefreshCw className={result ? undefined : 'online-spin'} aria-hidden="true" size={18} />
          </button>
        </div>
      </div>
      <div aria-live="polite">
        {!result && <p className="muted">Buscando salas</p>}
        {result?.failure && <p>{result.failure}. Actualiza para intentarlo de nuevo.</p>}
        {result && !result.failure && !result.rooms.length && (
          <p className="muted">No hay salas abiertas ahora. Crea una o usa Partida rápida.</p>
        )}
      </div>
      {!!result?.rooms.length && (
        <ul className="online-list">
          {result.rooms.map((r) => {
            const full = r.players >= r.capacity || (r.mode === 'tournament' && r.phase !== 'lobby')
            return (
              <li key={r.code}>
                <div className="online-list-name">
                  <strong>{modeLabel(r.mode)}</strong>
                  <small>
                    {r.host} · {PHASES[r.phase]}
                  </small>
                </div>
                <span
                  className="online-count"
                  aria-label={`${r.players} de ${r.capacity} plazas ocupadas`}
                >
                  {r.players}/{r.capacity}
                </span>
                <button
                  type="button"
                  disabled={full}
                  onClick={() => enter(transport, (c) => c.join(r.code, profile, 'player'))}
                >
                  {full ? 'Completa' : 'Entrar'}
                </button>
                <button
                  type="button"
                  disabled={r.spectators >= 4}
                  aria-label={`Observar la sala de ${r.host}`}
                  onClick={() => enter(transport, (c) => c.join(r.code, profile, 'spectator'))}
                >
                  <Eye aria-hidden="true" size={18} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function RoomSettings({
  locked,
  mode,
  value,
  onChange,
}: {
  locked?: boolean
  mode: Mode
  value: Settings
  onChange: (settings: Settings) => void
}) {
  const setRule = (rule: Partial<Settings['rules']>) =>
    onChange({ ...value, rules: { ...value.rules, ...rule } })
  const choices = (list: number[], current: number, unit: string) =>
    [...new Set([...list, current])]
      .sort((a, b) => a - b)
      .map((n) => (
        <option key={n} value={n}>
          {n}
          {unit}
        </option>
      ))
  return (
    <div className="stack">
      <label>
        <input
          type="checkbox"
          disabled={locked}
          checked={value.private}
          onChange={(e) => onChange({ ...value, private: e.target.checked })}
        />
        Sala privada, solo con código o enlace
      </label>
      {mode === 'ffa' && (
        <label>
          <input
            type="checkbox"
            checked={value.instant}
            onChange={(e) => onChange({ ...value, instant: e.target.checked })}
          />
          Permitir entrar con el combate empezado
        </label>
      )}
      {isCompetitive(mode) ? (
        <p className="muted">Reglamento oficial: 3 asaltos de 60 s con 20 s de descanso.</p>
      ) : value.private ? (
        <>
          <div className="online-rules">
            <label>
              Asaltos
              <select
                value={value.rules.rounds}
                onChange={(e) => setRule({ rounds: Number(e.target.value) })}
              >
                {choices([1, 2, 3, 4, 5], value.rules.rounds, '')}
              </select>
            </label>
            <label>
              Duración
              <select
                value={value.rules.duration}
                onChange={(e) => setRule({ duration: Number(e.target.value) })}
              >
                {choices([30, 60, 90, 120, 180], value.rules.duration, ' s')}
              </select>
            </label>
            <label>
              Descanso
              <select
                value={value.rules.rest}
                onChange={(e) => setRule({ rest: Number(e.target.value) })}
              >
                {choices([0, 10, 20, 30, 60], value.rules.rest, ' s')}
              </select>
            </label>
          </div>
          <label>
            <input
              type="checkbox"
              checked={value.rules.pure}
              onChange={(e) => setRule({ pure: e.target.checked })}
            />
            IA pura, sin órdenes durante el combate
          </label>
        </>
      ) : (
        <p className="muted">
          3 asaltos de 60 s con 20 s de descanso. Hazla privada para cambiar las reglas.
        </p>
      )}
    </div>
  )
}

function Lobby({ room, me, client }: { room: RoomState; me: Member | undefined; client: Client }) {
  const players = room.members.filter((m) => m.role === 'player')
  const host = room.hostId === room.you
  const blocked = missing(room, players)
  const { rounds, duration, rest, pure } = room.rules
  return (
    <div className="online-room">
      <div className="stack">
        <Roster room={room} />
        <div className="box row spread online-action">
          <p role="status">
            {blocked ?? (host ? 'Todo listo para empezar' : 'Esperando a que el anfitrión empiece')}
          </p>
          {host && (
            <button
              type="button"
              className="primary"
              disabled={!!blocked}
              onClick={() => client.start()}
            >
              <Play aria-hidden="true" size={18} />
              {room.mode === 'tournament' ? 'Empezar torneo' : 'Preparar combate'}
            </button>
          )}
          {me?.role === 'spectator' && <span className="muted">Observas con 4 s de retraso</span>}
        </div>
      </div>
      <aside className="stack">
        <Share room={room} />
        <section className="box stack">
          <h2>Reglas</h2>
          {host ? (
            <RoomSettings
              locked
              mode={room.mode}
              value={{
                private: room.private,
                instant: room.instant,
                rules: { rounds, duration, rest, pure },
              }}
              onChange={(next) => client.configure(toOptions(room.mode, next))}
            />
          ) : (
            <ul className="online-facts">
              <li>
                {rounds} {rounds === 1 ? 'asalto' : 'asaltos'} de {duration} s
              </li>
              <li>{rest ? `${rest} s de descanso` : 'Sin descanso'}</li>
              <li>{pure ? 'IA pura, sin órdenes en combate' : 'Órdenes permitidas en combate'}</li>
              {room.mode === 'ffa' && (
                <li>
                  {room.instant
                    ? 'Se puede entrar durante el combate'
                    : 'Entrada cerrada durante el combate'}
                </li>
              )}
            </ul>
          )}
        </section>
      </aside>
    </div>
  )
}

function Share({ room }: { room: RoomState }) {
  const [notice, setNotice] = useState('')
  const link = (role: Role) => inviteLink(room.transport, room.code, role)

  async function copy(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text)
      setNotice(done)
    } catch {
      setNotice(`No se pudo copiar. Selecciona el texto: ${text}`)
    }
  }

  async function share() {
    try {
      await navigator.share({ title: `Agent Fight · ${modeLabel(room.mode)}`, url: link('player') })
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setNotice('No se pudo compartir. Copia el enlace.')
    }
  }

  return (
    <section className="box stack">
      <h2>Invitar</h2>
      <button
        type="button"
        className="online-code"
        aria-label={`Copiar código ${room.code}`}
        onClick={() => void copy(room.code, 'Código copiado')}
      >
        {room.code}
        <Copy aria-hidden="true" size={18} />
      </button>
      <div className="online-share">
        <button type="button" onClick={() => void copy(link('player'), 'Enlace de jugador copiado')}>
          <Copy aria-hidden="true" size={17} />
          Enlace de jugador
        </button>
        <button
          type="button"
          onClick={() => void copy(link('spectator'), 'Enlace de espectador copiado')}
        >
          <Eye aria-hidden="true" size={17} />
          Enlace de espectador
        </button>
        {'share' in navigator && (
          <button type="button" onClick={() => void share()}>
            <Share2 aria-hidden="true" size={17} />
            Compartir
          </button>
        )}
      </div>
      <p className="muted online-copy-status" role="status">
        {notice}
      </p>
    </section>
  )
}

function Roster({ room }: { room: RoomState }) {
  const players = room.members.filter((m) => m.role === 'player')
  const spectators = room.members.filter((m) => m.role === 'spectator')
  const teams = isTeams(room.mode)
  const free = Math.max(0, room.capacity - players.length)
  return (
    <section className="stack" aria-label="Participantes">
      {teams ? (
        <div className="online-teams">
          {[0, 1].map((team) => {
            const side = players.filter((m) => m.team === team)
            return (
              <div key={team} className="box stack online-team" data-team={team}>
                <h2>{team === 0 ? 'Equipo rojo' : 'Equipo azul'}</h2>
                <ul className="online-members">
                  {side.map((m) => (
                    <MemberRow key={m.id} member={m} room={room} />
                  ))}
                  {room.phase === 'lobby' && <FreeSeats count={room.capacity / 2 - side.length} />}
                </ul>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="box stack">
          <div className="row spread">
            <h2>Agentes</h2>
            <span className="online-count">
              {players.length}/{room.capacity}
            </span>
          </div>
          <ul className="online-members">
            {players.map((m) => (
              <MemberRow key={m.id} member={m} room={room} />
            ))}
            {room.phase === 'lobby' && <FreeSeats count={free} />}
          </ul>
        </div>
      )}
      {!!spectators.length && (
        <p className="muted">
          <Eye aria-hidden="true" size={16} className="online-inline-icon" /> Observan:{' '}
          {spectators.map((m) => m.name).join(', ')}
        </p>
      )}
    </section>
  )
}

function FreeSeats({ count }: { count: number }) {
  return count > 0 ? (
    <li className="online-free">{count === 1 ? '1 plaza libre' : `${count} plazas libres`}</li>
  ) : null
}

function MemberRow({ member, room }: { member: Member; room: RoomState }) {
  const status = !member.online
    ? 'Desconectado'
    : member.waiting
      ? 'En espera'
      : room.phase === 'prep'
        ? member.ready
          ? 'Listo'
          : 'Preparando'
        : ''
  return (
    <li style={{ '--agent': member.color } as CSSProperties} data-offline={!member.online || undefined}>
      <div className="online-member-name">
        <strong>
          {member.name}
          {member.ownerId === room.you && (
            <span className="online-you">{member.slot === 0 ? 'Tú' : 'Tu equipo'}</span>
          )}
        </strong>
        <small>
          Nivel {member.level}
          {member.wins > 0 && ` · ${member.wins} ${member.wins === 1 ? 'victoria' : 'victorias'}`}
        </small>
      </div>
      {member.id === room.hostId && (
        <span className="online-host">
          <Crown aria-hidden="true" size={15} />
          Anfitrión
        </span>
      )}
      {status && (
        <span className="online-status" data-ready={status === 'Listo' || undefined}>
          {status === 'Listo' && <Check aria-hidden="true" size={16} />}
          {status}
        </span>
      )}
    </li>
  )
}

function Bracket({ room }: { room: RoomState }) {
  const name = (id: string | undefined) =>
    room.members.find((m) => m.id === id)?.name ?? 'Agente retirado'
  return (
    <section className="box stack">
      <h2>{room.bracket.length === 1 ? 'Cruce actual' : 'Cruces pendientes'}</h2>
      <ol className="online-bracket">
        {room.bracket.map(([a, b], index) => (
          <li key={`${a}-${b}`} aria-current={index === 0 || undefined}>
            <small>{index === 0 ? 'Ahora' : 'Después'}</small>
            <strong>{name(a)}</strong>
            <span className="muted">contra</span>
            <strong>{name(b)}</strong>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Preparation({
  room,
  me,
  client,
  resolve,
}: {
  room: RoomState
  me: Member | undefined
  client: Client
  resolve: (text: string, size: number) => Promise<Tactic[]>
}) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [sent, setSent] = useState<Tactic | null>(null)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const team = squadSize(room.mode) > 1
  function send(tactics?: Tactic[]) {
    setSent(tactics?.[0] ?? null)
    client.ready(tactics)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const order = text.trim()
    setFailure('')
    if (!order) return send()
    setBusy(true)
    try {
      const tactic = await resolve(order, squadSize(room.mode))
      // The clock may have started the fight while the order was being read.
      if (mounted.current) send(tactic)
    } catch {
      if (mounted.current)
        setFailure('No se pudo interpretar la estrategia. Inténtalo de nuevo o usa la habitual.')
    } finally {
      if (mounted.current) setBusy(false)
    }
  }

  const fights = me?.role === 'player' && !me.waiting
  return (
    <div className="online-room">
      <div className="stack">
        <section className="box stack online-prep">
          <div className="row spread">
            <h2>{fights ? (team ? 'Estrategia de equipo' : 'Tu estrategia') : 'Preparación'}</h2>
            <span
              className="online-clock"
              role="timer"
              aria-label={`${room.remaining} segundos restantes`}
              data-urgent={room.remaining <= 10 || undefined}
            >
              {room.remaining}
            </span>
          </div>
          {!fights ? (
            <p>
              {me?.role === 'spectator'
                ? 'Los agentes reciben sus últimas instrucciones. El combate se abrirá aquí.'
                : room.mode === 'tournament'
                  ? 'No participas en este cruce. Podrás verlo aquí.'
                  : 'Este combate ya estaba en preparación. Entrarás en cuanto las reglas lo permitan.'}
            </p>
          ) : me.ready ? (
            <div className="stack" role="status">
              <p className="online-ready">
                <Check aria-hidden="true" size={22} />
                Listo. Esperando a los demás.
              </p>
              {sent && <TacticSummary tactic={sent} />}
            </div>
          ) : (
            <form className="stack" onSubmit={(e) => void submit(e)}>
              <label>
                {team ? 'Una instrucción para todo tu gimnasio' : 'Instrucciones para ' + me.name}
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={850}
                  rows={5}
                  disabled={busy}
                  placeholder="Ejemplo: guarda distancia y contraataca cuando se canse"
                />
              </label>
              {failure && <p role="alert">{failure}</p>}
              <div className="row">
                <button type="submit" className="primary" disabled={busy}>
                  <Check aria-hidden="true" size={19} />
                  {busy ? 'Interpretando' : text.trim() ? 'Enviar y listo' : 'Listo con la habitual'}
                </button>
                {(busy || !!failure) && (
                  <button type="button" onClick={() => send()}>
                    Usar la habitual
                  </button>
                )}
              </div>
              <p className="muted">
                {team
                  ? 'Sin instrucciones, cada agente mantiene su estrategia. Durante el combate dirigirás a ' +
                    me.name +
                    '.'
                  : 'Si se acaba el tiempo, tu agente pelea con su última estrategia.'}
              </p>
            </form>
          )}
        </section>
        {room.mode === 'tournament' && <Bracket room={room} />}
      </div>
      <Roster room={room} />
    </div>
  )
}

function TacticSummary({ tactic }: { tactic: Tactic }) {
  return (
    <ul className="online-facts">
      <li>
        {STYLES[tactic.style]}, con {FOCUS[tactic.focus]}
      </li>
      <li>Ataca {TARGETS[tactic.target]}</li>
      {tactic.conserve && <li>Conserva energía</li>}
      {tactic.trigger !== 'none' && (
        <li>
          {TRIGGERS[tactic.trigger]}, cambia a {STYLES[tactic.response].toLowerCase()}
        </li>
      )}
    </ul>
  )
}
