import { z } from 'zod'
import { squadSize } from './types'
import { resolveAbility, specialtyFor } from '../game/abilities'
import { attributes, MAX_LEVEL, personalities, sanitizeTactic } from '../game/index'
import type { Fight, Tactic } from '../game/index'
import type { Member, RoomState, Listing } from './types'

export const mode = z.enum([
  'gym2',
  'gym3',
  'gym4',
  '1v1',
  '2v2',
  '3v3',
  '4v4',
  'ffa',
  'ranked',
  'tournament',
])
export const code = z.string().regex(/^[A-Z2-9]{8}$/)
const tactic = z
  .strictObject({
    style: z.enum(['balanced', 'pressure', 'counter', 'defensive', 'evasive', 'grappler']),
    focus: z.enum(['mixed', 'punch', 'kick', 'grapple']),
    target: z.enum(['nearest', 'weakest', 'protect']),
    conserve: z.boolean(),
    trigger: z.enum(['none', 'tired', 'hurt', 'lowEnergy']),
    response: z.enum(['balanced', 'pressure', 'counter', 'defensive', 'evasive', 'grappler']),
  })
  .transform(sanitizeTactic)
const ability = z
  .string()
  .max(50)
  .refine((value) => resolveAbility(value, sanitizeTactic(null), MAX_LEVEL) === value)
  .transform((value) => resolveAbility(value, sanitizeTactic(null), MAX_LEVEL))
const specialty = z
  .string()
  .max(32)
  .refine((value) => specialtyFor(value, MAX_LEVEL) === value)
  .optional()
const profile = z.strictObject({
  id: z.uuid().optional(),
  allowHandoff: z.boolean().optional(),
  personality: z.enum(personalities).optional(),
  ability: ability.optional(),
  specialty,
  secondary: specialty,
  name: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[^\p{Cc}\p{Cf}]+$/u),
  color: z.string().regex(/^#[a-f\d]{6}$/i),
  level: z.int().min(1).max(MAX_LEVEL),
  variant: z.int().min(0).max(255).optional(),
  tactic,
})
const squad = z.array(profile).min(1).max(3).optional()
const options = z.strictObject({
  mode,
  private: z.boolean().optional(),
  instant: z.boolean().optional(),
  rules: z
    .strictObject({
      rounds: z.int().min(1).max(5).optional(),
      duration: z.int().min(10).max(180).optional(),
      rest: z.int().min(0).max(60).optional(),
      pure: z.boolean().optional(),
      competitive: z.boolean().optional(),
      lateJoin: z.enum(['off', 'instant', 'round']).optional(),
    })
    .optional(),
})
const command = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('list') }),
  z.strictObject({ kind: z.literal('create'), profile, squad, options }),
  z.strictObject({ kind: z.literal('quick'), profile, squad, mode }),
  z.strictObject({
    kind: z.literal('join'),
    profile,
    squad,
    code,
    role: z.enum(['player', 'spectator']),
  }),
  z.strictObject({ kind: z.literal('resume'), code, token: z.uuid(), fallback: z.uuid().optional() }),
  z.strictObject({ kind: z.literal('configure'), options }),
  z.strictObject({ kind: z.literal('ready'), tactics: z.array(tactic).min(1).max(4).optional() }),
  z.strictObject({
    kind: z.literal('coach'),
    tactic,
    phase: z.enum(['intro', 'fight', 'break', 'end']),
    round: z.int().positive(),
  }),
  z.strictObject({ kind: z.literal('start') }),
  z.strictObject({ kind: z.literal('back') }),
  z.strictObject({ kind: z.literal('leave') }),
])
export type Command = z.input<typeof command>
export const packet = z.strictObject({
  v: z.literal(1),
  seq: z.int().positive(),
  match: z.string().max(128),
  command,
})
export type Handoff = {
  state: RoomState
  seats: { id: string; tactic: Tactic; fallback: string; ttl: number }[]
}
export type Reply =
  | { kind: 'roster'; size: number }
  | { kind: 'state'; state: RoomState; token?: string; fallback?: string; backup?: Handoff }
  | { kind: 'list'; rooms: Listing[] }
  | { kind: 'error'; message: string }
export type Frame = Reply & { v: 1; seq: number; match: string }
export function randomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => chars[n % 32]).join('')
}

// A casual host controls the result, but cannot supply arbitrary objects to
// the renderer or unbounded arrays to the successor's simulation.
const id = z.uuid()
const bounded = z.number().min(-1e9).max(1e9)
const team = z.int().min(0).max(7)
const rules = options.shape.rules.unwrap().required()
const member = profile.omit({ tactic: true }).extend({
  id,
  team,
  ownerId: id,
  slot: z.int().min(0).max(3),
  role: z.enum(['player', 'spectator']),
  ready: z.boolean(),
  online: z.boolean(),
  waiting: z.boolean(),
  wins: z.int().nonnegative(),
})
const entrant = z.strictObject({ ...profile.shape, id, team })
const fighter = entrant.extend({
  x: bounded,
  z: bounded,
  yaw: bounded,
  hp: bounded,
  energy: bounded,
  damage: bounded,
  hitId: bounded,
  lastDamage: bounded,
  action: z.enum([
    'idle',
    'walk',
    'punch',
    'kick',
    'guard',
    'dodge',
    'hit',
    'ko',
    'special',
    'victory',
    'grapple',
  ]),
  actionFrame: bounded,
  actionFrames: bounded,
  orders: bounded,
  cooldown: bounded,
  hits: bounded,
  targetId: z.string().max(36),
  skill: ability,
  buffSeconds: bounded,
  usingUltimate: z.boolean(),
  ultimateUsed: z.boolean(),
  skillCooldown: bounded,
  stun: bounded,
  wait: bounded,
  counter: bounded,
  side: bounded,
  stats: z.strictObject({
    Fuerza: z.int().nonnegative(),
    Velocidad: z.int().nonnegative(),
    Defensa: z.int().nonnegative(),
    Resistencia: z.int().nonnegative(),
    Agilidad: z.int().nonnegative(),
    Técnica: z.int().nonnegative(),
  }),
  exhausted: z.boolean(),
})
const fight = z.strictObject({
  id,
  phase: z.enum(['intro', 'fight', 'break', 'end']),
  round: bounded,
  seconds: bounded,
  fighters: z.array(fighter).min(2).max(8),
  events: z.array(z.strictObject({ text: z.string().max(300), time: bounded })).max(40),
  winner: team.nullable(),
  reason: z.string().max(120),
  rules,
  tick: z.int().nonnegative(),
  seed: z.int(),
  pending: z.array(entrant).max(8),
})
const peerState = z.strictObject({
  code,
  mode,
  host: z.string().max(32),
  players: z.int().min(0).max(8),
  capacity: z.int().min(2).max(8),
  spectators: z.int().min(0).max(4),
  phase: z.enum(['lobby', 'prep', 'fight', 'result']),
  transport: z.literal('peer'),
  generation: z.int().positive(),
  you: id,
  hostId: z.union([id, z.literal('')]),
  members: z.array(member).max(12),
  private: z.boolean(),
  instant: z.boolean(),
  rules,
  remaining: z.int().min(0).max(60),
  fight: fight.nullable(),
  bracket: z.array(z.never()).max(0),
  champion: z.null(),
})
const checkpoint = z.strictObject({
  state: peerState,
  seats: z.array(z.strictObject({ id, tactic, fallback: id, ttl: z.int().min(0).max(30000) })).max(12),
})
export function validPeerFrame(frame: Frame) {
  if (frame.kind === 'roster') return [2, 3, 4].includes(frame.size)
  if (frame.kind === 'error') return typeof frame.message === 'string' && frame.message.length < 256
  if (frame.kind !== 'state' || !peerState.safeParse(frame.state).success) return false
  const { state, backup } = frame
  if (
    state.mode === 'ranked' ||
    state.mode === 'tournament' ||
    state.rules.competitive ||
    !!state.fight !== (state.phase === 'fight' || state.phase === 'result')
  )
    return false
  if (!validRoster(state)) return false
  if (backup) {
    if (
      !checkpoint.safeParse(backup).success ||
      backup.seats.length !== state.members.length ||
      new Set(backup.seats.map((s) => s.id)).size !== backup.seats.length ||
      !backup.seats.every((s) => state.members.some((m) => m.id === s.id)) ||
      JSON.stringify({
        ...backup.state,
        fight: backup.state.fight && redact(backup.state.fight, state.members, state.you),
      }) !== JSON.stringify(state)
    )
      return false
  }
  return (
    (!frame.token || id.safeParse(frame.token).success) &&
    (!frame.fallback || id.safeParse(frame.fallback).success)
  )
}

function validRoster(state: RoomState) {
  const size = squadSize(state.mode)
  const players = state.members.filter((m) => m.role === 'player')
  if (
    players.length !== state.players ||
    state.members.length !== players.length + state.spectators ||
    new Set(state.members.map((m) => m.id)).size !== state.members.length ||
    !state.members.some((m) => m.id === state.you && m.slot === 0)
  )
    return false
  if (size > 1 && (state.capacity !== 2 * size || players.length > state.capacity)) return false
  for (const m of state.members) {
    const group = state.members.filter((a) => a.ownerId === m.ownerId)
    if (
      group.length !== (m.role === 'player' ? size : 1) ||
      !group.some((a) => a.slot === 0 && a.id === m.ownerId) ||
      group.some(
        (a) =>
          a.team !== m.team ||
          a.role !== m.role ||
          a.online !== m.online ||
          a.ready !== m.ready ||
          a.waiting !== m.waiting ||
          a.slot >= group.length,
      ) ||
      new Set(group.map((a) => a.slot)).size !== group.length
    )
      return false
    if (
      size > 1 &&
      m.role === 'player' &&
      (m.team > 1 || players.some((a) => a.team === m.team && a.ownerId !== m.ownerId))
    )
      return false
  }
  if (!state.fight) return true
  if (size > 1 && (state.fight.fighters.length !== 2 * size || state.fight.pending.length)) return false
  const entries = [...state.fight.fighters, ...state.fight.pending]
  return (
    new Set(entries.map((e) => e.id)).size === entries.length &&
    entries.every((e) => players.some((m) => m.id === e.id && m.team === e.team))
  )
}

export function redact(fight: Fight, members: Member[], owner: string): Fight {
  const owned = new Set(members.filter((m) => m.ownerId === owner).map((m) => m.id))
  const tactic = sanitizeTactic(null)
  return {
    ...fight,
    fighters: fight.fighters.map((f) =>
      owned.has(f.id) ? f : { ...f, tactic, stats: attributes(f.level, tactic) },
    ),
    pending: fight.pending.map((f) => (owned.has(f.id) ? f : { ...f, tactic })),
  }
}
