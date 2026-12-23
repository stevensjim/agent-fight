import Dexie, { type Table } from 'dexie'
import type { Fight, Fighter } from '../game'
import { initialRoster, type Agent } from './agent'

export type Frame = Pick<Fight, 'phase' | 'seconds' | 'tick' | 'round'> & {
  poses: Pick<
    Fighter,
    | 'hp'
    | 'energy'
    | 'x'
    | 'z'
    | 'yaw'
    | 'action'
    | 'actionFrame'
    | 'actionFrames'
    | 'tactic'
    | 'targetId'
    | 'exhausted'
    | 'skillCooldown'
    | 'orders'
    | 'cooldown'
    | 'hitId'
    | 'lastDamage'
    | 'damage'
    | 'hits'
    | 'id'
  >[]
}
export type RecordFight = {
  id: string
  date: number
  arena: number
  result: Fight
  frames: Frame[]
  me: string
  credited?: string[]
  ranked: boolean
  agentId: string
}
const db = new Dexie('AgentFight') as Dexie & {
  agents: Table<Agent, string>
  matches: Table<RecordFight, string>
}
db.version(1).stores({ agents: 'id', matches: 'id,date' })
db.on('populate', () => {
  void db.agents.bulkAdd(initialRoster())
})
export const roster = () => db.agents.toArray()
export const historyList = () => db.matches.orderBy('date').reverse().limit(25).toArray()
export const saveAgent = (agent: Agent) =>
  db.transaction('rw', db.agents, async () => {
    const current = await db.agents.get(agent.id)
    const { wins, losses, level } = current ?? { wins: 0, losses: 0, level: 1 }
    await db.agents.put({ ...agent, wins, losses, level })
  })
export function capture(f: Fight): Frame {
  const { phase, tick, seconds, round } = f
  return {
    phase,
    tick,
    seconds,
    round,
    poses: f.fighters.map(
      ({
        hp,
        energy,
        x,
        z,
        yaw,
        action,
        actionFrame,
        actionFrames,
        tactic,
        targetId,
        exhausted,
        skillCooldown,
        orders,
        cooldown,
        hitId,
        lastDamage,
        damage,
        hits,
        id,
      }) => ({
        hp,
        energy,
        x,
        z,
        yaw,
        action,
        actionFrame,
        actionFrames,
        tactic,
        targetId,
        exhausted,
        skillCooldown,
        orders,
        cooldown,
        hitId,
        lastDamage,
        damage,
        hits,
        id,
      }),
    ),
  }
}
export function playback(record: RecordFight, frame: Frame): Fight {
  const { poses, ...state } = frame
  return {
    ...record.result,
    ...state,
    winner: frame.phase === 'end' ? record.result.winner : null,
    events: record.result.events.filter((e) => e.time <= state.tick / 30),
    fighters: poses.map((p) => ({ ...record.result.fighters.find((x) => x.id === p.id)!, ...p })),
  }
}
// Atomically claim the result before updating records, including from another tab.
export function finishMatch(record: RecordFight, owners: Map<string, string>) {
  return db.transaction('rw', db.agents, db.matches, async () => {
    const { result: f, id } = record
    if (f.phase !== 'end' || id !== f.id) return false
    const saved = await db.matches.get(id)
    // Older records already settled before per-agent receipts were introduced.
    if (saved && (!saved.credited || !saved.ranked || saved.result.winner !== f.winner)) return false
    if (!saved) {
      await db.matches.add({ ...record, credited: [] })
      // Keep old result IDs for idempotency, but bound the cost of replay storage.
      const previous = await db.matches.orderBy('date').reverse().offset(12).limit(1).first()
      if (previous?.frames.length) await db.matches.update(previous.id, { frames: [] })
    }
    if (record.ranked && f.winner !== null) {
      const credited = new Set(saved?.credited)
      for (const fighter of (saved?.result ?? f).fighters) {
        const agentId = owners.get(fighter.id)
        if (!agentId || credited.has(agentId)) continue
        const agent = await db.agents.get(agentId)
        if (!agent) continue
        credited.add(agentId)
        await db.agents.update(
          agentId,
          fighter.team === f.winner
            ? { level: agent.level + 1, wins: agent.wins + 1 }
            : { losses: agent.losses + 1 },
        )
      }
      if (saved && credited.size === saved.credited?.length) return false
      await db.matches.update(id, { credited: [...credited] })
    }
    return !saved || record.ranked
  })
}
