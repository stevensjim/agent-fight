import { squadSize } from './types'
import { Authority } from './authority'
import { sanitizeTactic } from '../game/index'
import { code, randomCode, validPeerFrame } from './protocol'
import type { Command, Frame, Handoff } from './protocol'
import type { Client, Listing, Mode, Options, Profile, Role, RoomState, Transport } from './types'
import type { Tactic, Fight } from '../game/index'
import { advertise, dial, discover, listings, openPeer, peerId } from './peer'

function socket(): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(
      (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/match',
    )
    const timer = setTimeout(fail, 8000)
    function fail() {
      clearTimeout(timer)
      ws.close()
      reject(new Error('Servidor no disponible'))
    }
    ws.onerror = fail
    ws.onopen = () => {
      clearTimeout(timer)
      ws.onerror = null
      resolve(ws)
    }
  })
}
const encode = (command: Command, seq: number, match = '') =>
  JSON.stringify({ v: 1, seq, match, command })
function publicProfile({
  id,
  name,
  color,
  level,
  variant,
  tactic,
  ability,
  specialty,
  secondary,
  personality,
  allowHandoff,
}: Profile) {
  return {
    id,
    allowHandoff,
    personality,
    name,
    color,
    level,
    variant,
    ability,
    specialty: specialty || undefined,
    secondary: secondary || undefined,
    tactic: sanitizeTactic(tactic),
  }
}
type Entry = Extract<Command, { kind: 'join' | 'create' | 'quick' | 'resume' }>

export class Network implements Client {
  private owned?: string
  private pendingJoin?: Extract<Command, { kind: 'join' }>
  private hosting = false
  private generation = 0
  private seq = 0
  private last = 0
  private match = ''
  private checkpoint?: Handoff
  private epoch = 0
  private session?: { code: string; token: string; fallback?: string }
  private send?: (raw: string) => void
  private close?: () => void
  private retry?: ReturnType<typeof setTimeout>
  private deadline = 0
  private admission?: ReturnType<typeof setTimeout>
  constructor(
    readonly transport: Transport,
    private onState: (s: RoomState) => void,
    private onError: (msg: string) => void,
    private squad: Profile[] = [],
  ) {}
  async list(): Promise<Listing[]> {
    try {
      if (this.transport === 'peer') return await discover()
      const ws = await socket()
      try {
        return await new Promise<Listing[]>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Directorio no disponible')), 5000)
          ws.onmessage = (e) => {
            clearTimeout(timer)
            try {
              resolve(listings.parse(JSON.parse(e.data).rooms))
            } catch {
              reject(new Error('Directorio incompatible'))
            }
          }
          ws.send(encode({ kind: 'list' }, 1))
        })
      } finally {
        ws.close()
      }
    } catch {
      this.onError('No se pudo consultar el directorio')
      return []
    }
  }
  create(profile: Profile, options: Options) {
    this.enter({
      kind: 'create',
      profile: publicProfile(profile),
      options,
      squad: this.roster(squadSize(options.mode)),
    })
  }
  join(key: string, profile: Profile, role: Role = 'player') {
    this.enter({
      kind: 'join',
      code: key.trim().toUpperCase(),
      profile: publicProfile(
        role === 'spectator' ? { ...profile, tactic: sanitizeTactic(null) } : profile,
      ),
      role,
    })
  }
  quick(profile: Profile, mode: Mode) {
    this.enter({
      kind: 'quick',
      profile: publicProfile(profile),
      mode,
      squad: this.roster(squadSize(mode)),
    })
  }
  private roster(size: number) {
    return size > 1 ? this.squad.slice(0, size - 1).map(publicProfile) : undefined
  }
  configure(options: Options) {
    this.command({ kind: 'configure', options })
  }
  start() {
    this.command({ kind: 'start' })
  }
  ready(tactics?: Tactic[]) {
    this.command({ kind: 'ready', tactics: tactics?.map(sanitizeTactic) })
  }
  coach(tactic: Tactic, phase: Fight['phase'], round: number) {
    this.command({ kind: 'coach', tactic: sanitizeTactic(tactic), phase, round })
  }
  back() {
    this.command({ kind: 'back' })
  }
  leave() {
    this.generation++
    clearTimeout(this.retry)
    if (!this.hosting) this.command({ kind: 'leave' })
    this.cleanup()
    this.session = undefined
    this.owned = undefined
    this.checkpoint = undefined
    this.epoch = 0
    this.deadline = 0
  }
  private cleanup() {
    clearTimeout(this.admission)
    this.hosting = false
    this.send = undefined
    const close = this.close
    this.close = undefined
    close?.()
    this.match = ''
    this.seq = this.last = 0
  }
  private command(command: Command) {
    // Keep persistent gym IDs local. Equal IDs still collide in the admission packet.
    if ('profile' in command) {
      const aliases = new Map<string, string>()
      for (const profile of [command.profile, ...(command.squad ?? [])]) {
        const key = profile.id?.toLowerCase()
        if (key && command.squad && !aliases.has(key)) aliases.set(key, crypto.randomUUID())
      }
      const alias = (p: typeof command.profile) => ({
        ...p,
        id: p.id && aliases.get(p.id.toLowerCase()),
      })
      this.send?.(
        encode(
          { ...command, profile: alias(command.profile), squad: command.squad?.map(alias) },
          ++this.seq,
          this.match,
        ),
      )
      return
    }
    this.send?.(encode(command, ++this.seq, this.match))
  }
  private enter(entry: Entry) {
    this.leave()
    this.pendingJoin = entry.kind === 'join' && entry.role === 'player' ? entry : undefined
    void this.open(entry, this.generation)
  }
  private lost(generation: number) {
    if (generation !== this.generation) return
    this.generation++
    this.cleanup()
    if (this.session) {
      this.deadline ||= Date.now() + 30000
      if (Date.now() < this.deadline) {
        const resume = { kind: 'resume' as const, ...this.session }
        const id = this.generation
        this.retry = setTimeout(() => void this.open(resume, id), 1000)
        return
      }
    }
    this.onError('Conexión perdida. Vuelve a entrar en la sala.')
  }
  private receive(value: unknown, generation: number) {
    if (generation !== this.generation) return
    let frame: Frame
    try {
      frame = typeof value === 'string' ? JSON.parse(value) : (value as Frame)
    } catch {
      return
    }
    if (!frame || frame.v !== 1 || !Number.isSafeInteger(frame.seq) || frame.seq <= this.last) return
    if (this.transport === 'peer' && !this.hosting && !validPeerFrame(frame)) {
      this.leave()
      this.onError('Conexión perdida. Estado de sala no válido.')
      return
    }
    this.last = frame.seq
    if (frame.kind === 'roster' && this.pendingJoin && [2, 3, 4].includes(frame.size)) {
      const join = this.pendingJoin
      this.pendingJoin = undefined
      const squad = this.roster(frame.size)
      if (squad?.length !== frame.size - 1) {
        this.leave()
        this.onError('Necesitas ' + frame.size + ' agentes distintos para entrar en esta sala.')
      } else if (
        !window.confirm(
          'La sala pide un equipo de ' +
            frame.size +
            '. ¿Compartir el perfil y las tácticas de ' +
            squad.map((p) => p.name).join(', ') +
            ' con la autoridad de esta sala?',
        )
      ) {
        this.leave()
        this.onError('Entrada cancelada. No se enviaron más agentes.')
      } else this.command({ ...join, squad })
      return
    }
    this.pendingJoin = undefined
    if (frame.kind === 'error') {
      if (!this.match) this.leave()
      this.onError(frame.message)
      return
    }
    if (frame.kind !== 'state') return
    const state = frame.state
    if (
      !state ||
      !code.safeParse(state.code).success ||
      state.transport !== this.transport ||
      !Array.isArray(state.members) ||
      state.members.length > 12 ||
      !state.members.some((m) => m?.id === state.you) ||
      frame.match !== (state.fight?.id ?? state.code) ||
      (this.session && state.code !== this.session.code)
    )
      return
    const owned = JSON.stringify(
      state.members
        .filter((m) => m.ownerId === state.you)
        .sort((a, b) => a.slot - b.slot)
        .map((m) => [m.id, m.role, m.slot]),
    )
    if (this.owned !== undefined && owned !== this.owned) {
      this.leave()
      this.onError('Conexión perdida. Cambió la plantilla de tu sesión.')
      return
    }
    this.owned = owned
    if (state.generation < this.epoch) {
      this.leave()
      this.onError('Conexión perdida. Dos autoridades incompatibles. Partida anulada.')
      return
    }
    clearTimeout(this.admission)
    // A crashed tab can leave a WebRTC channel apparently open for over a minute.
    if (this.transport === 'peer' && !this.hosting)
      this.admission = setTimeout(() => this.lost(generation), 6500)
    this.epoch = state.generation
    this.checkpoint = frame.backup ? structuredClone(frame.backup) : undefined
    this.match = frame.match
    this.deadline = 0
    if (frame.token) this.session = { code: state.code, token: frame.token, fallback: frame.fallback }
    this.onState(state)
  }
  private async open(entry: Entry, generation: number): Promise<void> {
    const stale = () => generation !== this.generation
    const lost = () => this.lost(generation)
    try {
      if (this.transport === 'server') {
        const ws = await socket()
        if (stale()) {
          ws.close()
          return
        }
        ws.onmessage = (e) => this.receive(e.data, generation)
        ws.onclose = (e) => {
          if (stale()) return
          if (e.code === 4001) {
            this.leave()
            this.onError('Sesión caducada')
            return
          }
          lost()
        }
        this.send = (raw) => {
          if (ws.readyState === WebSocket.OPEN) ws.send(raw)
        }
        this.close = () => ws.close()
      } else {
        if (entry.kind === 'quick') {
          const target = (await discover()).find(
            (r) => r.mode === entry.mode && r.phase === 'lobby' && r.players < r.capacity,
          )
          if (stale()) return
          return this.open(
            target
              ? {
                  kind: 'join',
                  profile: entry.profile,
                  squad: entry.squad,
                  code: target.code,
                  role: 'player',
                }
              : {
                  kind: 'create',
                  profile: entry.profile,
                  squad: entry.squad,
                  options: { mode: entry.mode },
                },
            generation,
          )
        }
        const key = entry.kind === 'create' ? randomCode() : entry.code
        if (!code.safeParse(key).success) throw new Error('Código incorrecto')
        let takeover = entry.kind === 'resume' ? this.checkpoint : undefined
        const peer = await openPeer(entry.kind === 'create' || takeover ? peerId(key) : undefined).catch(
          (e) => {
            if (!takeover || e.type !== 'unavailable-id') throw e
            takeover = undefined
            return openPeer()
          },
        )
        if (stale()) {
          peer.destroy()
          return
        }
        this.close = () => peer.destroy()
        if (entry.kind === 'create' || takeover) {
          peer.on('disconnected', () => {
            if (!stale() && !peer.destroyed) lost()
          })
          this.hosting = true
          const authority = new Authority('peer', key)
          if (takeover) authority.restore(takeover)
          const local = authority.connect((frame) => this.receive(structuredClone(frame), generation))
          this.send = (raw) => authority.receive(local, raw)
          peer.on('connection', (conn) => {
            const link = authority.connect(
              (frame) => {
                if (conn.open && conn.dataChannel.bufferedAmount < 256 * 1024)
                  conn.send(JSON.stringify(frame))
              },
              () => conn.close(),
            )
            conn.on('data', (raw) => {
              authority.receive(link, raw)
              if (link.closed) conn.close()
            })
            conn.on('close', () => authority.disconnect(link))
            conn.on('error', () => conn.close())
          })
          const timer = setInterval(() => authority.tick(), 1000 / 30)
          const stop = advertise(peer, () => authority.list()[0])
          this.close = () => {
            clearInterval(timer)
            stop()
            peer.destroy()
          }
        } else {
          peer.on('disconnected', () => {
            if (!stale() && !peer.destroyed) peer.reconnect()
          })
          const conn = await dial(peer, peerId(key))
          if (stale()) {
            peer.destroy()
            return
          }
          conn.on('data', (raw) => {
            if (typeof raw === 'string' && raw.length <= 65536) this.receive(raw, generation)
          })
          conn.on('error', lost)
          conn.on('close', lost)
          this.send = (raw) => {
            if (conn.open) conn.send(raw)
          }
        }
      }
      this.admission = setTimeout(lost, 8000)
      this.command(entry)
    } catch (error) {
      if (stale()) return
      if (this.session) {
        lost()
        return
      }
      this.leave()
      this.onError(error instanceof Error ? error.message : 'No se pudo conectar')
    }
  }
}
