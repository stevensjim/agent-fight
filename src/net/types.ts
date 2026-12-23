import type { Entrant, Fight, Rules, Tactic } from '../game/index'

export type Transport = 'peer' | 'server'
export type Mode =
  'gym2' | 'gym3' | 'gym4' | '1v1' | '2v2' | '3v3' | '4v4' | 'ffa' | 'ranked' | 'tournament'
export type Role = 'player' | 'spectator'
export type Profile = Pick<
  Entrant,
  | 'name'
  | 'color'
  | 'level'
  | 'tactic'
  | 'variant'
  | 'ability'
  | 'specialty'
  | 'secondary'
  | 'personality'
> & { id?: string; allowHandoff?: boolean }
export const squadSize = (mode: Mode) =>
  mode === 'gym2' ? 2 : mode === 'gym3' ? 3 : mode === 'gym4' ? 4 : 1
export type Options = {
  mode: Mode
  private?: boolean
  instant?: boolean
  rules?: Partial<Rules>
}
export type Listing = {
  code: string
  mode: Mode
  host: string
  players: number
  capacity: number
  spectators: number
  phase: 'lobby' | 'prep' | 'fight' | 'result'
}
export type Member = Omit<Entrant, 'tactic'> & {
  allowHandoff?: boolean
  ownerId: string
  slot: number
  role: Role
  online: boolean
  ready: boolean
  waiting: boolean
  wins: number
}
export type RoomState = Listing & {
  transport: Transport
  generation: number
  you: string
  hostId: string
  members: Member[]
  private: boolean
  instant: boolean
  rules: Rules
  remaining: number
  fight: Fight | null
  bracket: string[][]
  champion: string | null
}
export interface Client {
  list(): Promise<Listing[]>
  create(profile: Profile, options: Options): void
  join(code: string, profile: Profile, role?: Role): void
  quick(profile: Profile, mode: Mode): void
  configure(options: Options): void
  start(): void // lobby -> prep, or advance tournament from result
  ready(tactics?: Tactic[]): void // all ready or 60 seconds -> fight
  coach(tactic: Tactic, phase: Fight['phase'], round: number): void
  back(): void // host returns everyone from result to lobby
  leave(): void
}
