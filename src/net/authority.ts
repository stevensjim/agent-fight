import { squadSize } from './types'
import { addFighter, coach, createFight, step } from '../game/index'
import type { Fight, Rules, Tactic, Entrant } from '../game/index'
import { redact, packet, randomCode } from './protocol'
import type { Frame, Reply, Handoff } from './protocol'
import type { Transport, Listing, Member, Options, Profile, Role, RoomState, Mode } from './types'

type Seat = {
  member: Member
  tactic: Tactic
  habitual: Tactic
  token: string
  fallback: string
  expires: number
  link?: Link
}
type Link = {
  invalidate?: () => void
  send: (frame: Frame) => void
  room?: Room
  seat?: Seat
  seq: number
  out: number
  window: number
  count: number
  closed: boolean
}
const competitive = (mode: Mode) => mode === 'ranked' || mode === 'tournament'
const capacity = (mode: Mode) =>
  squadSize(mode) > 1
    ? 2 * squadSize(mode)
    : mode === 'ffa' || mode === 'tournament'
      ? 8
      : mode === 'ranked'
        ? 2
        : 2 * Number(mode[0])
function reply(link: Link, data: Reply) {
  const match = data.kind === 'state' ? (data.state.fight?.id ?? data.state.code) : ''
  link.send({ ...data, v: 1, seq: ++link.out, match })
}
function reject(link: Link, message = 'Acción no permitida') {
  reply(link, { kind: 'error', message })
}
function entrant(seat: Seat): Entrant {
  const { id, name, team, color, level, variant, ability, specialty, secondary, personality } =
    seat.member
  return {
    id,
    name,
    team,
    color,
    level,
    variant,
    ability,
    specialty,
    secondary,
    personality,
    tactic: seat.tactic,
  }
}

const colors = ['#ef3636', '#3485ff', '#ffac32', '#2ed5cb', '#e85abc', '#9d79ff', '#aace33', '#f6e269']
function validSquad(mode: Mode, profile: Profile, squad: Profile[] = []) {
  const roster = [profile, ...squad]
  return (
    roster.length === squadSize(mode) &&
    (!squad.length ||
      (roster.every((p) => p.id) &&
        new Set(roster.map((p) => p.id!.toLowerCase())).size === roster.length))
  )
}
class Room {
  generation = 1
  seats: Seat[] = []
  hostId = ''
  phase: Listing['phase'] = 'lobby'
  fight: Fight | null = null
  rules!: Rules
  deadline = 0
  bracket: string[][] = []
  champion: string | null = null
  winners: string[] = []
  history: { at: number; state: RoomState }[] = []
  lastSample = -Infinity
  lastStep = 0
  constructor(
    readonly transport: Transport,
    readonly code: string,
    public options: Options,
  ) {
    this.configure(options)
  }
  get players() {
    return this.seats.filter((s) => s.member.role === 'player')
  }
  get mode() {
    return this.options.mode
  }
  get locked() {
    return this.mode === 'tournament' && this.phase !== 'lobby'
  }
  configure(options: Options) {
    this.options = options
    const custom = options.private && !competitive(this.mode) ? options.rules : undefined
    this.rules = {
      rounds: custom?.rounds ?? 3,
      duration: custom?.duration ?? 60,
      rest: custom?.rest ?? 20,
      pure: custom?.pure ?? false,
      competitive: competitive(this.mode),
      lateJoin:
        this.mode === 'ffa' && options.instant
          ? 'instant'
          : ['3v3', '4v4'].includes(this.mode)
            ? 'round'
            : 'off',
    }
  }
  listing(): Listing {
    const players = this.players
    return {
      code: this.code,
      mode: this.mode,
      phase: this.phase,
      players: players.length,
      capacity: capacity(this.mode),
      host: players.find((s) => s.member.id === this.hostId)?.member.name ?? '—',
      spectators: this.seats.length - players.length,
    }
  }
  snapshot(now: number): RoomState {
    return {
      ...this.listing(),
      transport: this.transport,
      generation: this.generation,
      you: '',
      hostId: this.hostId,
      members: this.seats.map((s) => s.member),
      private: !!this.options.private,
      instant: this.rules.lateJoin === 'instant',
      rules: this.rules,
      remaining: this.phase === 'prep' ? Math.max(0, Math.ceil((this.deadline - now) / 1000)) : 0,
      fight: this.fight,
      bracket: this.bracket,
      champion: this.champion,
    }
  }
  publish(now: number, newLink?: Link) {
    const live = this.snapshot(now)
    if (now - this.lastSample >= 100) {
      this.history.push({ at: now, state: structuredClone(live) })
      this.lastSample = now
    }
    while (this.history.length > 1 && this.history[1]!.at <= now - 4000) this.history.shift()
    const successor =
      this.transport === 'peer' &&
      this.players.every((s) => s.member.slot !== 0 || s.member.allowHandoff)
        ? this.players.find((s) => s.link && s.member.id !== this.hostId)
        : undefined
    for (const { member, link, token, fallback } of this.seats) {
      if (!link) continue
      let state = live
      if (member.role === 'spectator') {
        const past = this.history[0]!.state
        const members = [
          ...past.members.filter((m) => m.role === 'player'),
          ...live.members.filter((m) => m.role === 'spectator'),
        ]
        state = { ...past, members, spectators: live.spectators }
      }
      const personal = {
        ...state,
        you: member.id,
        fight: state.fight && redact(state.fight, state.members, member.id),
      }
      const backup =
        successor?.link === link
          ? {
              state: { ...state, you: member.id },
              seats: this.seats.map((s) => ({
                id: s.member.id,
                tactic: s.tactic,
                fallback: s.fallback,
                ttl: s.member.online ? 30000 : Math.max(0, s.expires - now),
              })),
            }
          : undefined
      reply(link, {
        kind: 'state',
        state: personal,
        token: link === newLink ? token : undefined,
        fallback: this.transport === 'peer' && link === newLink ? fallback : undefined,
        backup,
      })
    }
  }
  bind(link: Link, seat: Seat, now: number) {
    if (seat.link) {
      seat.link.closed = true
      seat.link.invalidate?.()
    }
    seat.token = crypto.randomUUID()
    seat.fallback = crypto.randomUUID()
    seat.link = link
    for (const s of this.seats) if (s.member.ownerId === seat.member.id) s.member.online = true
    link.seat = seat
    link.room = this
    this.publish(now, link)
  }
  join(link: Link, profile: Profile, role: Role, now: number, squad: Profile[] = []) {
    if (role === 'player' && squadSize(this.mode) > 1 && !squad.length)
      return reply(link, { kind: 'roster', size: squadSize(this.mode) })
    if (role === 'player' ? !validSquad(this.mode, profile, squad) : squad.length)
      return reject(link, 'Plantilla de gimnasio no válida')
    const players = this.players
    if (
      role === 'player'
        ? this.locked || players.length >= capacity(this.mode)
        : this.seats.length - players.length >= 4
    )
      return reject(link, 'Sin plazas disponibles')
    const teams = players.map((s) => s.member.team)
    let team = teams.filter((t) => t === 0).length <= teams.filter((t) => t === 1).length ? 0 : 1
    if (role === 'player' && (this.mode === 'ffa' || this.mode === 'tournament')) {
      team = 0
      while (teams.includes(team)) team++
    }
    const ownerId = crypto.randomUUID()
    const used = new Set(players.map((s) => s.member.color))
    const group = [profile, ...squad].map(({ id: _localId, tactic, ...appearance }, slot) => {
      const color = role === 'spectator' ? appearance.color : colors.find((c) => !used.has(c))!
      used.add(color)
      const member: Member = {
        ...appearance,
        team,
        role,
        id: slot === 0 ? ownerId : crypto.randomUUID(),
        ownerId,
        slot,
        color,
        ability: competitive(this.mode) ? 'Puño del Reactor' : appearance.ability,
        specialty: competitive(this.mode) ? undefined : appearance.specialty,
        secondary: competitive(this.mode) ? undefined : appearance.secondary,
        online: true,
        ready: false,
        wins: 0,
        level: competitive(this.mode) ? 1 : appearance.level,
        waiting: role === 'player' && this.phase !== 'lobby',
      }
      const seat = {
        member,
        tactic,
        habitual: tactic,
        token: '',
        fallback: crypto.randomUUID(),
        expires: 0,
      }
      if (role === 'player' && !this.hostId) this.hostId = member.id
      if (member.waiting && this.phase === 'fight' && this.fight && this.rules.lateJoin !== 'off') {
        addFighter(this.fight, entrant(seat))
        member.waiting = !this.fight.fighters.some((f) => f.id === member.id)
      }
      return seat
    })
    this.seats.push(...group)
    this.bind(link, group[0]!, now)
  }
  start(now: number) {
    const players = this.players
    if (this.phase === 'lobby') {
      if (players.some((s) => !s.member.online)) return false
      if (this.mode === 'tournament') {
        if (![4, 8].includes(players.length)) return false
        this.bracket = []
        for (let i = 0; i < players.length; i += 2)
          this.bracket.push(players.slice(i, i + 2).map((s) => s.member.id))
        this.winners = []
      } else if (this.mode === 'ffa') {
        if (players.length < 3) return false
      } else if (this.mode === '3v3' || this.mode === '4v4') {
        if (players.length < 4 || players.length % 2 !== 0) return false
        // Departures can leave equal-size lobbies with unequal teams.
        if (players.filter((s) => s.member.team === 0).length !== players.length / 2)
          players.forEach(({ member }, i) => {
            member.team = i % 2
          })
      } else if (players.length !== capacity(this.mode)) return false
    } else if (!this.locked || this.phase !== 'result' || this.champion) return false
    this.phase = 'prep'
    this.deadline = now + 60000
    this.fight = null
    for (const seat of players) {
      const { member } = seat
      seat.tactic = seat.habitual
      member.ready = false
      member.waiting = this.locked && !this.bracket[0]?.includes(member.id)
    }
    return true
  }
  begin(now: number) {
    const entrants = this.players.filter((s) => !s.member.waiting).map(entrant)
    if (entrants.length === 2)
      entrants.forEach((e, i) => {
        e.color = colors[i]!
      })
    this.fight = createFight(entrants, this.rules)
    this.phase = 'fight'
    this.lastStep = now
  }
  finish() {
    this.phase = 'result'
    const winning = this.fight!.fighters.filter((f) => f.team === this.fight!.winner)
    for (const { member } of this.players) if (winning.some((f) => f.id === member.id)) member.wins++
    if (!this.locked || !winning.length) return // replay drawn pair
    this.winners.push(winning[0]!.id)
    this.bracket.shift()
    if (!this.bracket.length) {
      if (this.winners.length === 1) this.champion = this.winners[0]!
      else
        for (let i = 0; i < this.winners.length; i += 2) this.bracket.push(this.winners.slice(i, i + 2))
      this.winners = []
    }
  }
  back() {
    this.phase = 'lobby'
    this.fight = null
    this.bracket = []
    this.champion = null
    for (const { member } of this.players) member.ready = member.waiting = false
  }
  tick(now: number) {
    const before = this.seats.length,
      oldHost = this.hostId
    this.seats = this.seats.filter(
      (s) =>
        s.member.online ||
        s.expires > now ||
        (s.member.role === 'player' &&
          (this.locked || this.phase === 'fight' || this.phase === 'prep' || this.phase === 'result')),
    )
    if (!this.players.some((s) => s.member.id === this.hostId && (s.link || s.expires > now)))
      this.hostId = this.players.find((s) => s.link)?.member.id ?? ''
    const second =
      this.phase === 'prep' &&
      Math.ceil((this.deadline - now) / 1000) !== this.history.at(-1)?.state.remaining
    if (this.phase === 'prep' && now >= this.deadline) this.begin(now)
    if (this.phase === 'fight' && this.fight) {
      for (let i = 0; i < 15 && now - this.lastStep >= 1000 / 30; i++) {
        step(this.fight)
        this.lastStep += 1000 / 30
        if (this.fight.phase === 'end') {
          this.finish()
          this.publish(now)
          return
        }
      }
      for (const { member } of this.players)
        if (this.fight.fighters.some((f) => f.id === member.id)) member.waiting = false
    }
    if (
      (this.transport === 'peer' && now - this.lastSample >= 2000) ||
      oldHost !== this.hostId ||
      second ||
      before !== this.seats.length ||
      (now - this.lastSample >= 100 &&
        (this.phase === 'fight' || this.seats.length > this.players.length || this.phase === 'prep'))
    )
      this.publish(now)
  }
}

export class Authority {
  private rooms = new Map<string, Room>()
  constructor(
    private transport: Transport,
    private fixedCode?: string,
  ) {}
  // The successor must claim the original signalling ID first. The old
  // credentials never leave the issuing host. Only the one-use fallback
  // credentials from its most recent checkpoint are accepted after transfer.
  restore({ state, seats }: Handoff, now = Date.now()) {
    if (
      this.transport !== 'peer' ||
      this.rooms.size ||
      state.code !== this.fixedCode ||
      competitive(state.mode)
    )
      throw new Error('Relevo no válido')
    const room = new Room('peer', state.code, {
      mode: state.mode,
      private: state.private,
      instant: state.instant,
      rules: state.rules,
    })
    room.generation = state.generation + 1
    room.hostId = state.you
    room.phase = state.phase
    room.deadline = now + state.remaining * 1000
    room.fight = state.fight
    room.lastStep = now
    room.seats = seats.map(({ id, tactic, fallback, ttl }) => {
      const member = state.members.find((m) => m.id === id)
      if (!member) throw new Error('Participante no válido')
      return {
        member: { ...member, online: false },
        tactic,
        habitual: tactic,
        token: fallback,
        fallback: crypto.randomUUID(),
        expires: now + ttl,
      }
    })
    room.history.push({
      at: now - 4000,
      state: {
        ...state,
        generation: room.generation,
        phase: 'lobby',
        fight: null,
        members: [],
        players: 0,
      },
    })
    this.rooms.set(state.code, room)
  }
  connect(send: Link['send'], invalidate?: () => void): Link {
    return { send, invalidate, seq: 0, out: 0, window: 0, count: 0, closed: false }
  }
  list() {
    return [...this.rooms.values()]
      .filter((r) => !r.options.private && r.players.some((s) => s.link))
      .map((r) => r.listing())
  }
  disconnect(link: Link, now = Date.now(), leave = false) {
    if (link.closed) return
    link.closed = true
    const seat = link.seat,
      room = link.room
    if (!seat || !room) return
    seat.link = undefined
    for (const s of room.seats)
      if (s.member.ownerId === seat.member.id) {
        s.member.online = false
        s.expires = leave ? now : now + 30000
      }
    room.tick(now)
    room.publish(now)
  }
  tick(now = Date.now()) {
    for (const [key, r] of this.rooms) {
      r.tick(now)
      if (!r.seats.some((s) => s.link || s.expires > now)) this.rooms.delete(key)
    }
  }
  receive(link: Link, raw: unknown, now = Date.now()) {
    if (link.closed) return
    if (now - link.window >= 1000) {
      link.window = now
      link.count = 0
    }
    if (++link.count > 20) return
    if (typeof raw !== 'string' || raw.length > 4096) return reject(link)
    let value: unknown
    try {
      value = JSON.parse(raw)
    } catch {
      return reject(link)
    }
    const parsed = packet.safeParse(value)
    if (!parsed.success || parsed.data.seq <= link.seq) return reject(link)
    const { seq, command: c, match } = parsed.data
    link.seq = seq
    const room = link.room,
      seat = link.seat
    if (c.kind === 'list' && this.transport === 'server')
      return reply(link, { kind: 'list', rooms: this.list() })
    if (!room || !seat) {
      if (match) return reject(link)
      if (c.kind === 'resume') {
        const target = this.rooms.get(c.code)
        const saved = target?.seats.find(
          (s) =>
            s.member.slot === 0 &&
            (s.token === c.token || (this.transport === 'peer' && s.token === c.fallback)) &&
            (s.link || s.expires > now),
        )
        if (!target || !saved) return reject(link, 'Sesión caducada')
        return target.bind(link, saved, now)
      }
      if (c.kind === 'join') {
        const target = this.rooms.get(c.code)
        if (!target) return reject(link, 'Sala no disponible')
        return target.join(link, c.profile, c.role, now, c.squad)
      }
      if (c.kind !== 'create' && c.kind !== 'quick') return reject(link)
      const options = c.kind === 'create' ? c.options : { mode: c.mode }
      if (!validSquad(options.mode, c.profile, c.squad))
        return reject(link, 'Plantilla de gimnasio no válida')
      if (competitive(options.mode) && this.transport !== 'server')
        return reject(link, 'Requiere servidor')
      if (c.kind === 'quick') {
        const existing = [...this.rooms.values()].find(
          (r) =>
            !r.options.private &&
            r.mode === c.mode &&
            r.phase === 'lobby' &&
            r.players.some((s) => s.link) &&
            r.players.length < capacity(c.mode),
        )
        if (existing) return existing.join(link, c.profile, 'player', now, c.squad)
      }
      const key = this.fixedCode ?? randomCode()
      if (this.rooms.size >= (this.fixedCode ? 1 : 128) || this.rooms.has(key))
        return reject(link, 'Servidor lleno')
      const target = new Room(this.transport, key, options)
      this.rooms.set(key, target)
      return target.join(link, c.profile, 'player', now, c.squad)
    }
    if (c.kind === 'leave') return this.disconnect(link, now, true)
    if (match !== (room.fight?.id ?? room.code) || seat.member.role !== 'player') return reject(link)
    if (c.kind === 'ready' && room.phase === 'prep' && !seat.member.waiting && !seat.member.ready) {
      const owned = room.players.filter((s) => s.member.ownerId === seat.member.id)
      if (c.tactics && c.tactics.length !== owned.length) return reject(link)
      for (const s of owned) {
        s.tactic = c.tactics?.[s.member.slot] ?? s.habitual
        s.member.ready = true
      }
      if (room.players.every((s) => s.member.ready || s.member.waiting)) room.begin(now)
    } else if (c.kind === 'coach' && room.phase === 'fight' && room.fight && !seat.member.waiting) {
      if (c.phase !== room.fight.phase || c.round !== room.fight.round)
        return reject(link, 'La orden ha caducado')
      if (!coach(room.fight, seat.member.id, c.tactic)) return reject(link, 'Orden no disponible')
    } else if (room.hostId !== seat.member.id) return reject(link)
    else if (c.kind === 'start') {
      if (!room.start(now)) return reject(link, 'Faltan participantes o el cruce no está disponible')
    } else if (c.kind === 'back' && room.phase === 'result' && (!room.locked || room.champion))
      room.back()
    else if (
      c.kind === 'configure' &&
      room.phase === 'lobby' &&
      c.options.mode === room.mode &&
      !!c.options.private === !!room.options.private
    )
      room.configure(c.options)
    else return reject(link)
    room.publish(now)
  }
}
