import type { Ability } from './abilities'
export type Style = 'balanced' | 'pressure' | 'counter' | 'defensive' | 'evasive' | 'grappler'
export type Tactic = {
  style: Style
  focus: 'mixed' | 'punch' | 'kick' | 'grapple'
  target: 'nearest' | 'weakest' | 'protect'
  conserve: boolean
  trigger: 'none' | 'tired' | 'hurt' | 'lowEnergy'
  response: Style
}
export const personalities = ['Calculador', 'Provocador', 'Sereno', 'Explosivo', 'Honorable'] as const
export type Personality = (typeof personalities)[number]
export type Entrant = {
  personality?: Personality
  id: string
  name: string
  color: string
  team: number
  level: number
  variant?: number
  ability?: Ability
  specialty?: string
  secondary?: string
  tactic: Tactic
}
export type Rules = {
  rounds: number
  duration: number
  rest: number
  pure: boolean
  competitive: boolean
  lateJoin?: 'off' | 'instant' | 'round'
}
export type Action =
  | 'idle'
  | 'walk'
  | 'punch'
  | 'kick'
  | 'guard'
  | 'dodge'
  | 'hit'
  | 'ko'
  | 'special'
  | 'victory'
  | 'grapple'
export type Fighter = Entrant & {
  trainingBag?: boolean
  x: number
  z: number
  yaw: number
  hp: number
  energy: number
  damage: number
  hitId: number
  lastDamage: number
  action: Action
  actionFrame: number
  actionFrames: number
  orders: number
  cooldown: number
  hits: number
  targetId: string
  skill: Ability
  buffSeconds: number
  usingUltimate: boolean
  ultimateUsed: boolean
  skillCooldown: number
  stun: number
  wait: number
  counter: number
  side: number
  stats: Record<string, number>
  exhausted: boolean
}
export type Fight = {
  id: string
  phase: 'intro' | 'fight' | 'break' | 'end'
  round: number
  seconds: number
  fighters: Fighter[]
  events: { text: string; time: number }[]
  winner: number | null
  reason: string
  rules: Rules
  tick: number
  seed: number
  pending: Entrant[]
}
