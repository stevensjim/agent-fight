import { createServer } from 'node:http'
import { Duplex } from 'node:stream'
import { attachRooms } from './rooms'
import { expect, it, vi } from 'vitest'
import { Authority } from '../src/net/authority'
import { interpret, MAX_LEVEL } from '../src/game/index'
import { validPeerFrame, type Frame } from '../src/net/protocol'
import type { Options, RoomState, Transport } from '../src/net/types'

const profile = { name: 'Arena', level: 100, color: '#112233', tactic: interpret('patada') }
function setup(options: Options = { mode: '1v1' }, transport: Transport = 'server') {
  let now = 100000
  const authority = new Authority(transport)
  function client() {
    let seq = 0,
      state: RoomState | undefined,
      token = '',
      error = false,
      last: Frame | undefined
    const link = authority.connect((frame: Frame) => {
      last = structuredClone(frame)
      if (frame.kind === 'state') {
        state = structuredClone(frame.state)
        if (frame.token) token = frame.token
      }
      if (frame.kind === 'error') error = true
    })
    return {
      send(command: unknown, n = ++seq, match = state?.fight?.id ?? state?.code ?? '') {
        error = false
        authority.receive(link, JSON.stringify({ v: 1, seq: n, match, command }), now)
        return !error
      },
      get state() {
        return state!
      },
      get frame() {
        return last!
      },
      get token() {
        return token
      },
      disconnect() {
        authority.disconnect(link, now)
      },
    }
  }
  const host = client()
  host.send({ kind: 'create', profile, options })
  function join(role = 'player') {
    const guest = client()
    guest.send({ kind: 'join', role, profile, code: host.state.code })
    return guest
  }
  function advance(ms: number) {
    const end = now + ms
    while (now < end) {
      now = Math.min(end, now + 250)
      authority.tick(now)
    }
  }
  return { authority, host, client, join, advance }
}

it('quick play skips private and full rooms, then reuses a compatible public lobby', () => {
  const { authority, client } = setup({ mode: '1v1', private: true })
  expect(authority.list()).toEqual([])
  const a = client(),
    b = client(),
    c = client()
  for (const user of [a, b, c]) user.send({ kind: 'quick', mode: '1v1', profile })
  expect(a.state.code).toBe(b.state.code)
  expect(a.state.players).toBe(2)
  expect(c.state.code).not.toBe(a.state.code)
  expect(authority.list()).toHaveLength(2)
})

it('keeps spectator slots separate, delays the fight four seconds and rejects coaching', () => {
  const { host, join, advance } = setup()
  const guest = join(),
    viewer = join('spectator')
  for (let i = 0; i < 3; i++) join('spectator')
  expect(join('spectator').state).toBeUndefined()
  expect(join().state).toBeUndefined()
  host.send({ kind: 'start' })
  host.send({ kind: 'ready' })
  guest.send({ kind: 'ready' })
  expect(host.state.fight?.fighters.map((f) => f.color)).toEqual(['#ef3636', '#3485ff'])
  expect(host.state.fight?.fighters.map((f) => f.tactic.focus)).toEqual(['kick', 'mixed'])
  advance(3750)
  expect(viewer.state.fight).toBeNull()
  advance(750)
  expect(viewer.state.fight?.fighters.every((f) => f.tactic.focus === 'mixed')).toBe(true)
  expect(viewer.state.fight?.tick).toBeLessThan(30)
  expect(viewer.send({ kind: 'coach', phase: 'fight', round: 1, tactic: profile.tactic })).toBe(false)
})

it('rejects non-host start, duplicate admission, forged outcomes, stale matches and replayed commands', () => {
  const { host, join, advance } = setup()
  const guest = join()
  expect(guest.send({ kind: 'start' })).toBe(false)
  expect(guest.send({ kind: 'join', code: host.state.code, profile, role: 'player' })).toBe(false)
  host.send({ kind: 'start' })
  expect(guest.send({ kind: 'ready', winner: 0, damage: 55, seconds: 0 })).toBe(false)
  expect(guest.send({ kind: 'ready' }, 1)).toBe(false)
  expect(guest.state.members.some((m) => m.ready)).toBe(false)
  advance(60000)
  expect(host.state.phase).toBe('fight')
  advance(4000)
  expect(
    guest.send({ kind: 'coach', phase: 'fight', round: 1, tactic: profile.tactic }, 10, 'old'),
  ).toBe(false)
  expect(
    guest.send(
      { kind: 'coach', phase: 'fight', round: 1, tactic: profile.tactic, id: host.state.you },
      11,
    ),
  ).toBe(false)
  expect(guest.send({ kind: 'coach', phase: 'break', round: 1, tactic: profile.tactic }, 12)).toBe(false)
  expect(guest.send({ kind: 'coach', phase: 'fight', round: 2, tactic: profile.tactic }, 13)).toBe(false)
  expect(guest.send({ kind: 'coach', phase: 'fight', round: 1, tactic: profile.tactic }, 14)).toBe(true)
  expect(guest.state.fight?.fighters.map((f) => f.orders)).toEqual([3, 2])
  expect(guest.state.fight?.winner).toBeNull()
})

it('rotates the seat credential, invalidates the prior connection and expires the reservation', () => {
  const { host, join, client, advance } = setup()
  const original = join(),
    next = client()
  const resume = { kind: 'resume', token: original.token, code: host.state.code }
  expect(next.send(resume)).toBe(true)
  expect(next.state.you).toBe(original.state.you)
  expect(client().send(resume)).toBe(false)
  host.send({ kind: 'start' })
  original.send({ kind: 'ready' })
  expect(host.state.members.some((m) => m.ready)).toBe(false)
  next.disconnect()
  advance(30000)
  expect(client().send({ ...resume, token: next.token })).toBe(false)
})

it('adds a late FFA entrant to the current simulation only when enabled', () => {
  const { host, join, advance } = setup({ mode: 'ffa', instant: true }, 'peer')
  join()
  join()
  host.send({ kind: 'start' })
  advance(60000)
  const late = join()
  expect(host.state.fight?.fighters.some((f) => f.id === late.state.you)).toBe(true)
})

it('normalizes tournament entrants, freezes registration and advances one pairing per result', () => {
  const { host, join, advance } = setup({ mode: 'tournament', private: true, rules: { duration: 10 } })
  join()
  join()
  join()
  host.send({ kind: 'start' })
  expect(join().state).toBeUndefined()
  expect(host.state.rules.duration).toBe(60)
  expect(host.state.members.every((m) => m.level === 1)).toBe(true)
  const second = host.state.bracket[1]
  // The simulation derives its initial seed from the fight ID.
  const ids = vi.spyOn(crypto, 'randomUUID')
  try {
    for (let i = 1; i <= 3; i++) {
      ids.mockReturnValueOnce(`00000001-0000-4000-a000-00000000000${i}`)
      advance(60000)
      expect(host.state.fight?.fighters).toHaveLength(2)
      advance(230000)
      expect(host.state.phase).toBe('result')
      expect(host.state.fight?.winner).not.toBeNull()
      if (i === 1) expect(host.state.bracket).toEqual([second])
      expect(host.send({ kind: 'result', winner: 0 })).toBe(false)
      advance(1000)
      expect(host.state.members.reduce((n, m) => n + m.wins, 0)).toBe(i)
      if (i < 3) expect(host.send({ kind: 'start' })).toBe(true)
    }
    expect(host.state.bracket).toHaveLength(0)
    expect(host.state.members.find((m) => m.id === host.state.champion)?.wins).toBe(2)
    expect(host.send({ kind: 'start' })).toBe(false)
  } finally {
    ids.mockRestore()
  }
})

it('withholds the private checkpoint when a player has not opted into peer handoff', () => {
  const { host, client, advance } = setup({ mode: '1v1' }, 'peer')
  const guest = client()
  guest.send({
    kind: 'join',
    role: 'player',
    profile: { ...profile, allowHandoff: true },
    code: host.state.code,
  })
  host.send({ kind: 'start' })
  advance(60000)
  expect(guest.frame.kind).toBe('state')
  expect('backup' in guest.frame && guest.frame.backup).toBeFalsy()
  expect(guest.state.fight?.fighters[0]?.tactic.focus).toBe('mixed')
})
it('refuses to reuse a public code as a private invitation', () => {
  const { host, authority } = setup()
  expect(host.send({ kind: 'configure', options: { mode: '1v1', private: true } })).toBe(false)
  expect(authority.list()[0]?.code).toBe(host.state.code)
})

it('restores a peer fight on its designated successor without sharing active reconnect tokens', () => {
  const first = new Authority('peer', 'ABCDEFGH')
  const trusted = { ...profile, allowHandoff: true }
  const packets: Frame[] = []
  const a = first.connect(() => {}),
    b = first.connect((frame) => packets.push(structuredClone(frame)))
  const send = (cmd: unknown, seq: number, match = '') =>
    JSON.stringify({ v: 1, seq, match, command: cmd })
  first.receive(a, send({ kind: 'create', profile: trusted, options: { mode: '1v1' } }, 1), 100000)
  first.receive(b, send({ kind: 'join', role: 'player', profile: trusted, code: 'ABCDEFGH' }, 1), 100000)
  first.receive(a, send({ kind: 'start' }, 2, 'ABCDEFGH'), 100000)
  first.tick(160000)
  first.tick(160250)
  const initial = packets[0],
    latest = packets.at(-1)
  if (initial?.kind !== 'state' || latest?.kind !== 'state' || !latest.backup)
    throw new Error('Missing checkpoint')
  expect(JSON.stringify(latest.backup)).not.toContain(initial.token!)
  expect(latest.state.fight?.fighters[0]?.tactic.focus).toBe('mixed')
  expect(latest.backup.state.fight?.fighters[0]?.tactic.focus).toBe('kick')
  expect(packets.every(validPeerFrame)).toBe(true)
  const replacement = new Authority('peer', 'ABCDEFGH')
  replacement.restore(latest.backup, 160500)
  const replies: Frame[] = []
  const successor = replacement.connect((frame) => replies.push(structuredClone(frame)))
  replacement.receive(
    successor,
    send({ kind: 'resume', token: initial.token, fallback: initial.fallback, code: 'ABCDEFGH' }, 1),
    160500,
  )
  const resumed = replies[0]
  if (resumed?.kind !== 'state') throw new Error('Could not reclaim seat')
  expect(resumed.state.generation).toBe(2)
  expect(resumed.state.hostId).toBe(initial.state.you)
  expect(resumed.state.fight).toEqual(latest.state.fight)
})

it('only admits same-origin WebSocket upgrades', () => {
  const server = createServer()
  attachRooms(server)
  function handshake(origin: string) {
    let response = ''
    const socket = new Duplex({
      read() {},
      write(chunk, _encoding, done) {
        response += chunk.toString()
        done()
      },
    })
    const headers = {
      host: 'arena.test',
      origin,
      upgrade: 'websocket',
      'sec-websocket-version': '13',
      'sec-websocket-key': Buffer.alloc(16).toString('base64'),
    }
    server.emit('upgrade', { url: '/match', method: 'GET', headers }, socket, Buffer.alloc(0))
    socket.destroy()
    return response.split(' ')[1]
  }
  try {
    expect(handshake('https://arena.test.evil')).toBe('403')
    expect(handshake('https://arena.test')).toBe('101')
  } finally {
    server.emit('close')
  }
})

it('holds a late team recruit until the following round and denies non-host rule changes', () => {
  const { host, join, advance } = setup({ mode: '3v3', private: true, rules: { duration: 10, rest: 0 } })
  const other = join()
  join()
  join()
  expect(
    other.send({ kind: 'configure', options: { mode: '3v3', private: true, rules: { duration: 180 } } }),
  ).toBe(false)
  host.send({ kind: 'start' })
  advance(60000)
  const recruit = join()
  expect(recruit.state.members.find((m) => m.id === recruit.state.you)?.waiting).toBe(true)
  expect(host.state.fight?.fighters).toHaveLength(4)
  advance(14000)
  expect(recruit.state.fight?.fighters.some((f) => f.id === recruit.state.you)).toBe(true)
  expect(recruit.state.members.find((m) => m.id === recruit.state.you)?.waiting).toBe(false)
})

function gymRoster() {
  const agent = () => ({
    ...profile,
    id: crypto.randomUUID(),
    level: MAX_LEVEL,
    ability: 'Furia roja' as const,
  })
  return { profile: agent(), squad: [agent(), agent(), agent()] }
}

it('keeps a full gym together across reconnect, one team order and primary-only coaching', () => {
  const { client, advance } = setup({ mode: '1v1' }, 'peer')
  const owner = client(),
    opponent = client()
  owner.send({ kind: 'create', options: { mode: 'gym4' }, ...gymRoster() })
  const code = owner.state.code
  const rival = gymRoster()
  opponent.send({ kind: 'join', code, role: 'player', profile: rival.profile })
  expect(opponent.frame.kind).toBe('roster')
  expect(owner.state.players).toBe(4)
  opponent.send({ kind: 'join', code, role: 'player', ...rival })
  expect(client().send({ kind: 'join', code, role: 'player', ...gymRoster() })).toBe(false)
  expect(new Set(owner.state.members.map((m) => m.color)).size).toBe(8)
  const own = owner.state.members.filter((m) => m.ownerId === owner.state.you)
  expect(own.map((m) => m.slot)).toEqual([0, 1, 2, 3])
  expect(own.every((m) => m.team === 0)).toBe(true)
  owner.disconnect()
  expect(opponent.state.members.filter((m) => !m.online)).toHaveLength(4)
  const resumed = client()
  resumed.send({ kind: 'resume', code, token: owner.token })
  expect(resumed.state.members.filter((m) => m.ownerId === resumed.state.you)).toEqual(own)
  resumed.send({ kind: 'start' })
  const order = interpret('contraataque')
  const tactics = [order, interpret('patadas'), interpret('defiende'), interpret('llave')]
  expect(resumed.send({ kind: 'ready', tactics: [order] })).toBe(false)
  resumed.send({ kind: 'ready', tactics })
  expect(opponent.state.members.filter((m) => m.ready).map((m) => m.id)).toEqual(own.map((m) => m.id))
  opponent.send({ kind: 'ready' })
  expect(validPeerFrame(JSON.parse(JSON.stringify(opponent.frame)))).toBe(true)
  expect(
    resumed.state.fight?.fighters
      .slice(0, 4)
      .every((f) => f.level === MAX_LEVEL && f.skill === 'Furia roja'),
  ).toBe(true)
  expect(resumed.state.fight?.fighters.slice(0, 4).map((f) => f.tactic)).toEqual(tactics)
  expect(opponent.state.fight?.fighters.slice(4).every((f) => f.tactic.focus === 'kick')).toBe(true)
  const forged = structuredClone(resumed.frame)
  if (forged.kind !== 'state') throw new Error('Missing fight')
  forged.state.members[1]!.slot = 0
  expect(validPeerFrame(forged)).toBe(false)
  advance(3500)
  expect(resumed.send({ kind: 'coach', phase: 'fight', round: 1, tactic: profile.tactic })).toBe(true)
  expect(resumed.state.fight?.fighters.map((f) => f.orders)).toEqual([2, 3, 3, 3, 3, 3, 3, 3])
})

it('rejects partial, duplicate and forged gym entries before creating a room', () => {
  const { client, authority } = setup({ mode: '1v1', private: true })
  const { profile: primary, squad } = gymRoster()
  const quick = { kind: 'quick', mode: 'gym3', profile: primary }
  for (const entries of [
    [primary, squad[0]],
    squad,
    [squad[0]],
    [squad[0], { ...squad[1], id: undefined }],
    [squad[0], { ...squad[1], ownerId: primary.id }],
    [squad[0], { ...squad[1], ability: 'Supernova' }],
    [squad[0], { ...squad[1], level: MAX_LEVEL + 1 }],
  ]) {
    expect(client().send({ ...quick, squad: entries })).toBe(false)
  }
  expect(authority.list()).toEqual([])
  const a = client(),
    b = client()
  a.send({ ...quick, squad: squad.slice(0, 2) })
  b.send({ ...quick, squad: squad.slice(0, 2) })
  expect(a.state.players).toBe(6)
  expect(b.state.code).toBe(a.state.code)
})

it('does not disclose any other gym member when the owner declines a roster request', async () => {
  const { Network } = await import('../src/net/network')
  const { profile: primary, squad } = gymRoster()
  const sent: string[] = []
  let received!: () => void
  const done = new Promise<void>((resolve) => {
    received = resolve
  })
  class Socket {
    static OPEN = 1
    readyState = 1
    onopen?: () => void
    onmessage?: (e: { data: string }) => void
    constructor() {
      queueMicrotask(() => this.onopen?.())
    }
    send(data: string) {
      sent.push(data)
      if (sent.length === 1)
        queueMicrotask(() => {
          this.onmessage?.({
            data: JSON.stringify({ v: 1, seq: 1, match: '', kind: 'roster', size: 4 }),
          })
          received()
        })
    }
    close() {
      this.readyState = 3
    }
  }
  vi.stubGlobal('location', { protocol: 'https:', host: 'arena.test' })
  vi.stubGlobal('window', { confirm: () => false })
  vi.stubGlobal('WebSocket', Socket)
  const client = new Network(
    'server',
    () => {},
    () => {},
    squad,
  )
  try {
    client.join('ABCDEFGH', primary)
    await done
    expect(sent.map((raw) => JSON.parse(raw).command).filter((c) => c.squad)).toEqual([])
    expect(sent.join()).not.toContain(primary.id)
  } finally {
    client.leave()
    vi.unstubAllGlobals()
  }
})
