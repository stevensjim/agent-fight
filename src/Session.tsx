import { useEffect, useRef, useState } from 'react'
import { Battle } from './Battle'
import { coach, step, type Fight } from './game'
import { sound, usePrefs } from './preferences'
import { capture, finishMatch, playback, type Frame, type RecordFight } from './gym/store'
import type { Agent } from './gym/agent'
import { resolve, type Match } from './prepare'
import type { RoomState, Client } from './net'

export function Replay({
  record,
  exit,
  finalOnly = false,
}: {
  record: RecordFight
  exit: () => void
  finalOnly?: boolean
}) {
  const { frames } = record
  const index = Math.max(0, frames.length - 55)
  const [at, seek] = useState(finalOnly ? index : 0)
  const [speed, rate] = useState(finalOnly ? 0.5 : 1)
  const { reduced, quality } = usePrefs()
  useEffect(() => {
    if (speed === 0) return
    let timer: number
    const started = performance.now()
    let i = at
    function advance(now: number) {
      const tick = frames[at]!.tick + (now - started) * 0.03 * speed
      while (i + 1 < frames.length && frames[i + 1]!.tick <= tick) i++
      seek(i)
      if (i + 1 < frames.length) timer = requestAnimationFrame(advance)
      else rate(0)
    }
    timer = requestAnimationFrame(advance)
    return () => cancelAnimationFrame(timer)
  }, [speed, frames])
  return (
    <Battle
      me={record.me}
      fight={playback(record, frames[at]!)}
      arena={record.arena}
      quality={quality}
      reduced={reduced}
      exit={exit}
    >
      <div className="box row">
        <b className="kicker">Repetición</b>
        <button
          onClick={() => {
            if (at === frames.length - 1) seek(0)
            rate(speed ? 0 : 1)
          }}
        >
          {speed ? 'Pausa' : 'Reproducir'}
        </button>
        <input
          aria-label="Posición"
          type="range"
          min={0}
          max={frames.length - 1}
          value={at}
          onChange={(e) => {
            rate(0)
            seek(+e.target.value)
          }}
        />
        <button
          onClick={() => {
            seek(index)
            rate(0.5)
          }}
        >
          Final ×0.5
        </button>
        <button onClick={exit}>Volver</button>
      </div>
    </Battle>
  )
}

type Props = {
  agent: Agent
  local?: Match
  remote?: { room: RoomState; client: Client; ids: string[] }
  exit: () => void
  again: () => void
  reload: () => Promise<void>
  save: (a: Agent) => Promise<void>
  notify: (s: string) => void
}
export function Session({ agent, local, remote, exit, again, reload, save, notify }: Props) {
  const { arena, quality, reduced } = usePrefs()
  const me = remote?.room.you ?? agent.id
  const f: Fight = local?.fight ?? remote!.room.fight!
  const current = useRef(f)
  current.current = f
  const frames = useRef<Frame[]>([])
  const [record, setRecord] = useState<RecordFight>()
  const [watch, setWatch] = useState(false)
  const [advice, setAdvice] = useState('')
  const [review, setReview] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const [failed, setFailed] = useState(false)
  const [clock, update] = useState(0)
  const completed = useRef(false)
  const hitIds = useRef(new Map<string, number>())
  const life = useRef(new AbortController())
  const orderGeneration = useRef(0)
  useEffect(() => () => life.current.abort(), [])
  useEffect(() => {
    if (!local) return
    let stamp = performance.now(),
      lag = 0
    const timer = setInterval(() => {
      const now = performance.now()
      lag += Math.min(1000, now - stamp) * 0.03
      stamp = now
      while (lag >= 1 && f.phase !== 'end') {
        step(f)
        lag--
      }
      update(f.tick)
      if (f.phase === 'end') clearInterval(timer)
    }, 1000 / 30)
    return () => clearInterval(timer)
  }, [local])
  const mine = f.fighters.find((x) => x.id === me)
  const phase = f.phase,
    round = f.round
  useEffect(() => {
    if (phase !== 'fight') return
    sound('bell')
    if (!local || !mine || agent.model === 'Integrado' || round > 3) return
    const generation = orderGeneration.current
    const timer = setTimeout(async () => {
      const ctx = JSON.stringify({
        tactic: mine.tactic,
        fighters: f.fighters.map(({ id, hp, energy, team, damage }) => ({
          own: id === me,
          hp,
          energy,
          team,
          damage,
        })),
      })
      const next = await resolve(
        agent,
        'Adapta la estrategia al asalto actual.',
        ctx,
        notify,
        life.current.signal,
        mine.tactic,
      )
      if (
        !life.current.signal.aborted &&
        generation === orderGeneration.current &&
        f.round === round &&
        f.phase === 'fight' &&
        mine.hp > 0
      )
        mine.tactic = next
    }, 8000)
    return () => clearTimeout(timer)
  }, [phase, round])
  useEffect(() => {
    for (const a of f.fighters) {
      if (a.hitId > (hitIds.current.get(a.id) ?? 0)) sound('hit', a.x)
      hitIds.current.set(a.id, a.hitId)
    }
    if (f.tick - (frames.current.at(-1)?.tick ?? -4) >= 3 || phase === 'end')
      frames.current.push(capture(f))
    if (phase !== 'end' || completed.current) return
    completed.current = true
    const entry: RecordFight = {
      id: f.id,
      result: structuredClone(f),
      me,
      agentId: agent.id,
      date: Date.now(),
      arena,
      frames: frames.current,
      ranked: local?.ranked ?? (!remote?.room.private && !!mine),
    }
    setRecord(entry)
    if (!mine) return
    setAdvice(
      mine.energy < 35
        ? 'Ahorra energía y contraataca cuando el rival se canse.'
        : mine.hitId > mine.hits
          ? 'Mantén la distancia y castiga con patadas.'
          : 'Presiona con puños cuando esté herido.',
    )
    const owners = local?.owners ?? new Map<string, string>()
    if (remote)
      for (const member of remote.room.members) {
        const id = remote.ids[member.slot]
        if (id && member.ownerId === me && member.role === 'player') owners.set(member.id, id)
      }
    void finishMatch(entry, owners)
      .then(reload)
      .catch(() => setFailed(true))
  }, [clock, f.tick, phase])
  async function order(text: string) {
    const generation = ++orderGeneration.current
    const { id, phase, round } = f
    const next = await resolve(
      agent,
      text,
      'Orden del entrenador. Vida ' + mine?.hp + ' Energía ' + mine?.energy,
      notify,
      life.current.signal,
    )
    if (life.current.signal.aborted || generation !== orderGeneration.current) return
    const active = current.current
    if (active.id !== id || active.phase !== phase || active.round !== round)
      return notify('Cambió el asalto. Vuelve a enviar la orden.')
    if (remote) remote.client.coach(next, phase, round)
    else if (!coach(current.current, me, next)) notify('La orden ya no está disponible.')
  }
  if (watch && record) return <Replay record={record} exit={() => setWatch(false)} finalOnly />
  const room = remote?.room
  const host = room?.hostId === me
  return (
    <Battle
      fight={f}
      me={me}
      arena={arena}
      quality={quality}
      reduced={reduced}
      onOrder={mine ? order : undefined}
      exit={exit}
    >
      {record && (
        <div className="stack">
          {failed && <p role="alert">No se pudo guardar el resultado en este dispositivo.</p>}
          {room?.champion && <h3>Campeón · {room.members.find((m) => m.id === room.champion)?.name}</h3>}
          {review && (
            <div className="box stack">
              <label>
                Recomendación después de {mine?.hitId} impactos recibidos
                <textarea maxLength={160} value={advice} onChange={(e) => setAdvice(e.target.value)} />
              </label>
              <div className="row">
                <button
                  disabled={!advice.trim() || agent.memory.length >= 8}
                  onClick={async () => {
                    await save({ ...agent, memory: [...agent.memory, advice.trim()] })
                    setReview(false)
                    setAccepted(true)
                  }}
                >
                  Incorporar al agente
                </button>
                <button onClick={() => setReview(false)}>Descartar</button>
                {agent.memory.length >= 8 && <p>Libera un espacio en la memoria del gimnasio.</p>}
              </div>
            </div>
          )}
          <div className="row">
            {local && (
              <button className="primary" onClick={again}>
                Revancha
              </button>
            )}
            {host && room?.mode === 'tournament' && !room.champion ? (
              <button className="primary" onClick={() => remote!.client.start()}>
                Siguiente cruce
              </button>
            ) : host ? (
              <button className="primary" onClick={() => remote!.client.back()}>
                Volver a la sala
              </button>
            ) : room ? (
              <p>Espera al anfitrión</p>
            ) : null}
            {mine && !accepted && !review && (
              <button onClick={() => setReview(true)}>Analizar pelea</button>
            )}
            <button onClick={() => setWatch(true)}>Repetir final</button>
          </div>
        </div>
      )}
    </Battle>
  )
}
