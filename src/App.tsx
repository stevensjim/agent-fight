import { useEffect, useState, useCallback, lazy, Suspense } from 'react'
import { ArrowLeft, RotateCcw } from 'lucide-react'
import { Home, type HomePage } from './Home'
import { Gym } from './gym/Gym'
import { Providers } from './ai/Providers'
import { historyList, roster, saveAgent, type RecordFight } from './gym/store'
import { styles, type Agent } from './gym/agent'
import { specialtyFor } from './game/abilities'
import { abilityFromPrompt } from './game'
import { Arena } from './scene/Arena'
import { Prepare, type Match, resolve, strategy } from './prepare'
import { Replay, Session } from './Session'
import { usePrefs, sound, unlockAudio } from './preferences'
const Online = lazy(() => import('./Online').then((m) => ({ default: m.Online })))
const labels = {
  gym: 'Mi gimnasio',
  history: 'Historial',
  create: 'Crear agente',
  play: 'Jugar',
  network: 'Multijugador',
  training: 'Entrenamiento',
  lab: 'Laboratorio',
  providers: 'Conectar IA',
  settings: 'Ajustes',
}

function History({ play }: { play: (record: RecordFight) => void }) {
  const [items, setItems] = useState<RecordFight[]>()
  useEffect(() => {
    void historyList().then(setItems)
  }, [])
  return (
    <div className="stack">
      {!items ? (
        'Cargando…'
      ) : !items.length ? (
        <p className="box">Aquí aparecerán tus peleas cuando completes el primer combate.</p>
      ) : (
        <>
          <small>
            Últimos 25 combates en este dispositivo. Se conserva la repetición de los 12 más recientes.
          </small>
          {items.map((item) => {
            const mine = item.result.fighters.find((a) => a.id === item.me)
            const won = mine?.team === item.result.winner
            return (
              <div key={item.id} className="box row spread">
                <div className="stack">
                  <b className="kicker">
                    {item.ranked ? 'Reglamentario' : 'Práctica'} ·{' '}
                    {new Date(item.date).toLocaleString('es-DO')}
                  </b>
                  <h3>
                    {item.result.winner === null ? 'Empate' : won ? 'Victoria' : 'Derrota'} ·{' '}
                    {item.result.reason}
                  </h3>
                  <p>{item.result.fighters.map((a) => a.name).join(' / ')}</p>
                </div>
                {item.frames.length > 0 && (
                  <button onClick={() => play(item)}>
                    <RotateCcw size={16} />
                    Ver repetición
                  </button>
                )}
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}
function Settings() {
  const { sound, reduced, quality } = usePrefs()
  return (
    <div className="stack box">
      <label>
        Calidad de imagen
        <select value={quality} onChange={(e) => usePrefs.setState({ quality: +e.target.value })}>
          {['Baja', 'Media', 'Alta'].map((name, i) => (
            <option key={name} value={i}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          checked={reduced}
          onChange={() => usePrefs.setState({ reduced: !reduced })}
        />
        Reducir movimiento
      </label>
      <label>
        <input type="checkbox" checked={sound} onChange={() => usePrefs.setState({ sound: !sound })} />
        Efectos de sonido
      </label>
      <p className="muted">
        Los robots, su progreso y el historial se guardan únicamente en este navegador. Borrar los datos
        del sitio elimina el gimnasio.
      </p>
    </div>
  )
}
export function App() {
  const prefs = usePrefs()
  const [page, setPage] = useState<HomePage | 'home'>(() =>
    new URLSearchParams(location.search).has('code') ? 'network' : 'home',
  )
  const [agents, setAgents] = useState<Agent[]>([])
  const [bootError, setBootError] = useState(false)
  const [match, setMatch] = useState<Match>()
  const [replay, setReplay] = useState<RecordFight>()
  const [notice, notify] = useState('')
  const reload = useCallback(async () => setAgents(await roster()), [])
  useEffect(() => {
    void reload().catch(() => setBootError(true))
  }, [reload])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => notify(''), 4800)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    function pressed(e: Event) {
      unlockAudio()
      if (e.target instanceof Element && e.target.closest('button')) sound('ui')
    }
    document.addEventListener('pointerdown', pressed)
    return () => document.removeEventListener('pointerdown', pressed)
  }, [])
  const agent =
    agents.find((a) => a.id === prefs.selected) ?? agents.find((a) => a.name === 'Vértice') ?? agents[0]
  if (!agent)
    return (
      <main className="page">
        <h1>Agent Fight</h1>
        <p>
          {bootError
            ? 'El navegador ha bloqueado el almacenamiento local. Activa IndexedDB para guardar tu gimnasio.'
            : 'Iniciando el gimnasio…'}
        </p>
      </main>
    )
  const select = (id: string) => usePrefs.setState({ selected: id })
  const save = async (a: Agent) => {
    await saveAgent(a)
    await reload()
    select(a.id)
    notify('Agente guardado en el gimnasio.')
  }
  function go(next: HomePage | 'home') {
    setMatch(undefined)
    setReplay(undefined)
    setPage(next)
    window.scrollTo(0, 0)
  }
  const exit = () => go('home')
  const preview = (a: Agent) => (
    <Arena
      hero
      reduced={prefs.reduced}
      quality={prefs.quality}
      arena={prefs.arena}
      fighters={[
        {
          name: a.name,
          id: a.id,
          variant: a.variant,
          level: a.level,
          color: a.color,
          x: 0,
          z: 0,
          yaw: 0,
          hp: 100,
          action: 'idle',
        },
      ]}
    />
  )
  const squad = agents.filter((a) => a.id !== agent.id)
  const profile = (a: Agent) => ({
    id: a.id,
    name: a.name,
    variant: a.variant,
    color: a.color,
    level: a.level,
    personality: a.personality,
    ability: abilityFromPrompt(a.identity),
    specialty: specialtyFor(a.specialty, a.level),
    secondary: a.level >= 30 ? specialtyFor(a.secondary, a.level) : undefined,
    tactic: strategy(a),
  })
  const common = { agent, save, reload, notify, exit }
  function screen() {
    if (replay) return <Replay record={replay} exit={() => setReplay(undefined)} />
    if (match) return <Session key={match.fight.id} {...common} local={match} again={() => go(page)} />
    if (page === 'home')
      return (
        <Home
          agent={{ ...agent, style: styles[strategy(agent).style] }}
          scene={<div className="showroom">{preview(agent)}</div>}
          cycle={(dir) =>
            select(agents[(agents.indexOf(agent) + dir + agents.length) % agents.length]!.id)
          }
          sound={prefs.sound}
          toggleSound={() => usePrefs.setState({ sound: !prefs.sound })}
          go={go}
        />
      )
    if (page === 'network')
      return (
        <Suspense fallback={<div className="page">Cargando salas…</div>}>
          <Online
            profile={profile(agent)}
            squad={squad.map(profile)}
            resolve={(text, size) =>
              Promise.all(
                [agent, ...squad]
                  .slice(0, size)
                  .map((a) => resolve(a, text, 'Preparación multijugador', notify)),
              )
            }
            exit={exit}
            renderFight={(room, client) => (
              <Session
                key={room.fight!.id}
                {...common}
                remote={{ room, client, ids: [agent.id, ...squad.map((a) => a.id)] }}
                again={client.back}
              />
            )}
          />
        </Suspense>
      )
    return (
      <main className="page">
        <header>
          <div>
            <p className="kicker">Agent Fight</p>
            <h1>{labels[page]}</h1>
          </div>
          <button onClick={exit}>
            <ArrowLeft size={18} />
            Inicio
          </button>
        </header>
        {page === 'play' || page === 'training' ? (
          <Prepare
            training={page === 'training'}
            agent={agent}
            roster={agents}
            start={setMatch}
            preview={preview}
            notify={notify}
          />
        ) : page === 'providers' ? (
          <Providers />
        ) : page === 'history' ? (
          <History play={setReplay} />
        ) : page === 'settings' ? (
          <Settings />
        ) : (
          <Gym
            page={page}
            agent={agent}
            roster={agents}
            save={save}
            select={select}
            preview={preview}
            go={go}
          />
        )}
      </main>
    )
  }
  return (
    <>
      {screen()}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </>
  )
}
