import type { Action, Entrant, Fight, Fighter, Rules, Style, Tactic } from './types'
import {
  activeBuff,
  bonus,
  onSpecialHit,
  resolveAbility,
  specialtyFor,
  techniqueFor,
  ultimate,
} from './abilities'
import { attributes, integer, sanitizeTactic, MAX_LEVEL } from './tactics'

const fps = 30
const round = (v: number) => Math.round(v * 1000) / 1000
const decrement = (seconds: number) => Math.max(0, Math.round(seconds * fps) - 1) / fps
function random(f: Fight) {
  f.seed = (Math.imul(f.seed, 1664525) + 1013904223) >>> 0
  return f.seed / 4294967296
}
function log(f: Fight, text: string) {
  f.events.unshift({ text, time: f.tick / fps })
  if (f.events.length > 40) f.events.pop()
}
function normalize(e: Entrant, competitive = false): Entrant {
  const level = competitive ? 1 : integer(e.level, 1, MAX_LEVEL)
  const tactic = sanitizeTactic(e.tactic)
  return {
    id: e.id,
    personality: e.personality,
    name: e.name.slice(0, 32),
    color: e.color,
    team: integer(e.team, 0, 7),
    level,
    ability: competitive ? 'Puño del Reactor' : resolveAbility(e.ability, tactic, level),
    specialty: specialtyFor(e.specialty, level),
    secondary: level >= 30 && e.secondary !== e.specialty ? specialtyFor(e.secondary, level) : undefined,
    variant: integer(e.variant ?? 0, 0, 255),
    tactic,
  }
}
function fighter(e: Entrant): Fighter {
  return {
    ...e,
    x: 0,
    z: 0,
    yaw: 0,
    hp: 100,
    energy: 100,
    damage: 0,
    hitId: 0,
    lastDamage: 0,
    action: 'idle',
    actionFrame: 0,
    actionFrames: 0,
    orders: 3,
    cooldown: 0,
    hits: 0,
    targetId: '',
    skill: resolveAbility(e.ability, e.tactic, e.level),
    buffSeconds: 0,
    usingUltimate: false,
    ultimateUsed: false,
    skillCooldown: 0,
    stun: 0,
    wait: 0,
    counter: 0,
    side: 1,
    stats: attributes(e.level, e.tactic),
    exhausted: false,
  }
}
function pose(a: Fighter, action: Action, frames = 0) {
  if (action !== 'special') a.usingUltimate = false
  a.action = action
  a.actionFrame = 0
  a.actionFrames = frames
}
function distance(a: Fighter, b: Fighter) {
  return Math.hypot(b.x - a.x, b.z - a.z)
}
function place(a: Fighter, angle: number, radius = 3.4) {
  a.x = round(radius * Math.sin(angle))
  a.z = round(radius * Math.cos(angle))
  a.yaw = Math.atan2(-a.x, -a.z)
}
function lineUp(f: Fight) {
  const live = f.fighters.filter((a) => a.hp > 0)
  const teams = [...new Set(live.map((a) => a.team))]
  teams.forEach((team, i) => {
    const group = live.filter((a) => a.team === team)
    group.forEach((a, j) => {
      place(a, -Math.PI / 2 + (2 * Math.PI * i) / teams.length + (j - (group.length - 1) / 2) * 0.38)
      pose(a, 'idle')
      a.wait = Math.floor(random(f) * 12)
      a.side = random(f) < 0.5 ? -1 : 1
      a.counter = 0
      a.stun = 0
      a.targetId = ''
    })
  })
}
export function createFight(entrants: Entrant[], rules: Partial<Rules> = {}): Fight {
  if (
    entrants.length < 2 ||
    entrants.length > 8 ||
    new Set(entrants.map((e) => e.id)).size !== entrants.length
  )
    throw new Error('Se requieren de dos a ocho agentes distintos')
  const fighters = entrants.map((e) => normalize(e, rules.competitive === true)).map(fighter)
  if (new Set(fighters.map((a) => a.team)).size < 2) throw new Error('Falta un rival')
  const id = crypto.randomUUID()
  const f: Fight = {
    id,
    phase: 'intro',
    round: 1,
    seconds: 3,
    fighters,
    events: [],
    winner: null,
    reason: '',
    rules: {
      rounds: integer(rules.rounds ?? 3, 1, 10, 3),
      duration: integer(rules.duration ?? 60, 1, 300, 60),
      rest: integer(rules.rest ?? 20, 0, 120, 20),
      pure: rules.pure === true,
      competitive: rules.competitive === true,
      lateJoin: rules.lateJoin === 'round' || rules.lateJoin === 'instant' ? rules.lateJoin : 'off',
    },
    tick: 0,
    seed: parseInt(id.slice(0, 8), 16),
    pending: [],
  }
  lineUp(f)
  return f
}
export function coach(f: Fight, id: string, tactic: Tactic): boolean {
  const a = f.fighters.find((a) => a.id === id)
  if (!a || !a.hp || f.rules.pure || f.phase === 'end' || f.phase === 'intro') return false
  if (f.phase === 'fight') {
    if (!a.orders || a.cooldown > 0) return false
    a.orders--
    a.cooldown = 15
  }
  a.tactic = sanitizeTactic(tactic)
  return true
}
export function addFighter(f: Fight, entrant: Entrant): boolean {
  const all = [...f.fighters, ...f.pending]
  if (
    f.phase === 'end' ||
    f.rules.competitive ||
    all.length >= 8 ||
    all.some((a) => a.id === entrant.id)
  )
    return false
  const e = normalize(entrant)
  const teams = new Set(all.map((a) => a.team))
  if (
    f.rules.lateJoin === 'round' &&
    teams.size === 2 &&
    all.length >= 4 &&
    f.round < f.rules.rounds &&
    teams.has(e.team) &&
    all.filter((a) => a.team === e.team).length < 4
  ) {
    f.pending.push(e)
    return true
  }
  if (f.rules.lateJoin !== 'instant' || teams.size !== all.length || teams.has(e.team) || teams.size < 3)
    return false
  const a = fighter(e)
  // Take the clearest slot on the perimeter, away from strikes in progress.
  let best = -1,
    angle = 0
  for (let i = 0; i < 16; i++) {
    place(a, (i * Math.PI) / 8, 4.65)
    const space = Math.min(...f.fighters.map((b) => distance(a, b)))
    if (space > best) {
      best = space
      angle = (i * Math.PI) / 8
    }
  }
  place(a, angle, 4.65)
  f.fighters.push(a)
  log(f, e.name + ' entra en la arena')
  return true
}

type Strike = 'punch' | 'kick' | 'special' | 'grapple'
const moves = {
  punch: { reach: 1.32, frames: 16, cost: 10, power: 4.1 },
  kick: { reach: 1.76, frames: 26, cost: 16, power: 6.2 },
  grapple: { reach: 1.19, frames: 34, cost: 20, power: 6 },
}
function technique(a: Fighter, attack: Strike) {
  return attack === 'special' ? techniqueFor(a.usingUltimate ? ultimate : a.skill) : moves[attack]
}
function isStrike(action: Action): action is Strike {
  return action === 'special' || Object.hasOwn(moves, action)
}
function stat(a: Fighter, key: string) {
  const points = a.stats[key]!
  return points / (points + 26)
}
function strategy(a: Fighter, b: Fighter): Style {
  const t = a.tactic
  if (
    (t.trigger === 'tired' && b.energy < 40) ||
    (t.trigger === 'hurt' && a.hp < 40) ||
    (t.trigger === 'lowEnergy' && a.energy < 35)
  )
    return t.response
  return t.style
}
function opponent(f: Fight, a: Fighter) {
  const protecting = a.tactic.target === 'protect'
  let best = Infinity,
    target: Fighter | undefined
  for (const b of f.fighters) {
    if (b.hp <= 0 || b.team === a.team) continue
    let score = distance(a, b)
    if (a.tactic.target === 'weakest') score += b.hp * 0.045
    if (
      protecting &&
      f.fighters.some((c) => c !== a && c.team === a.team && c.hp && c.id === b.targetId)
    )
      score -= 3
    if (b.id === a.targetId) score -= 0.65
    if (isStrike(b.action) && b.targetId === a.id) score -= 1.5
    if (score < best) {
      best = score
      target = b
    }
  }
  return target
}
function move(a: Fighter, forward: number, strafe = 0) {
  const x = Math.sin(a.yaw),
    z = Math.cos(a.yaw)
  a.x += x * forward + z * strafe
  a.z += z * forward - x * strafe
}
function constrain(a: Fighter) {
  // Eight half planes, leaving room for the body inside the fence.
  const extent = Math.max(Math.abs(a.x), Math.abs(a.z), (Math.abs(a.x) + Math.abs(a.z)) / Math.SQRT2)
  const scale = Math.min(1, 5.12 / extent)
  a.x = round(a.x * scale)
  a.z = round(a.z * scale)
}
function separate(live: Fighter[]) {
  for (const [i, a] of live.entries()) {
    for (let j = i + 1; j < live.length; j++) {
      const b = live[j]!
      const d = distance(a, b)
      if (d >= 0.84) continue
      const push = (0.84 - d) / 2
      const x = d ? (a.x - b.x) / d : 1,
        z = d ? (a.z - b.z) / d : 0
      a.x += x * push
      a.z += z * push
      b.x -= x * push
      b.z -= z * push
    }
  }
  live.forEach(constrain)
}
function decide(f: Fight, a: Fighter, b: Fighter) {
  a.targetId = b.id
  a.yaw = Math.atan2(b.x - a.x, b.z - a.z)
  if (a.trainingBag) {
    pose(a, 'guard')
    return
  }
  const d = distance(a, b),
    style = strategy(a, b)
  const patient = style === 'counter' || style === 'defensive'
  const evasive = style === 'evasive'
  const grappler = style === 'grappler' || a.tactic.focus === 'grapple'
  const threat =
    isStrike(b.action) &&
    b.targetId === a.id &&
    b.actionFrame < Math.floor(b.actionFrames / 2) &&
    d < 1.95
  if (threat && a.energy >= 4 && b.actionFrame === 2) {
    const chance =
      (patient ? 0.65 : evasive ? 0.58 : style === 'pressure' ? 0.16 : 0.33) +
      stat(a, 'Técnica') * 0.15 +
      bonus(a, 'Evasión')
    if (random(f) < chance) {
      const dodge = a.energy >= 9 && (evasive || b.action === 'grapple' || random(f) < 0.25)
      pose(a, dodge ? 'dodge' : 'guard', Math.floor(b.actionFrames / 2) + 3)
      a.energy -= dodge ? 9 : 4
      a.counter = style === 'counter' ? 34 : 16
      a.wait = a.actionFrames
      return
    }
  }
  const reserve = a.tactic.conserve ? 30 : 10
  if (a.energy < reserve) a.exhausted = true
  if (a.energy >= reserve + 18) a.exhausted = false
  const ready = !a.exhausted && a.wait === 0
  const wantsKick = a.tactic.focus === 'kick'
  const reach = grappler ? 1.01 : wantsKick ? 1.58 : 1.26
  if (ready && d <= reach) {
    let attack: Strike = 'punch'
    const roll = random(f)
    const finish =
      a.level >= 25 &&
      !a.ultimateUsed &&
      techniqueFor(ultimate).ready(a) &&
      a.energy >= techniqueFor(ultimate).cost
    const special = techniqueFor(finish ? ultimate : a.skill)
    if (!a.skillCooldown && special.ready(a) && a.energy >= special.cost && d <= special.reach) {
      attack = 'special'
      a.usingUltimate = finish
    } else if (d <= 1.04 && a.energy >= 20 && (grappler || b.action === 'guard' || roll < 0.1))
      attack = 'grapple'
    else if (
      a.energy >= 16 &&
      (d > 1.32 || roll < (wantsKick ? 0.87 : a.tactic.focus === 'punch' ? 0.08 : 0.35))
    )
      attack = 'kick'
    const m = technique(a, attack)
    if (a.energy >= m.cost && d <= m.reach) {
      const frames = 2 * Math.round((m.frames * (1.08 - stat(a, 'Velocidad') * 0.24)) / 2)
      pose(a, attack, frames)
      a.energy = round(a.energy - m.cost)
      a.wait = frames + Math.floor((style === 'pressure' ? 9 : patient ? 27 : 18) + random(f) * 24)
      if (attack === 'special') {
        a.skillCooldown = special.cooldown
        if (finish) a.ultimateUsed = true
        log(f, a.name + ' · ' + (finish ? ultimate : a.skill))
      }
      return
    }
  }
  const desired = ready ? reach - 0.12 : a.exhausted ? 2.4 : patient || evasive ? 1.78 : 1.25
  const speed =
    ((1.6 + stat(a, 'Agilidad') * 1.45) *
      (1 + bonus(a, 'Persecución') + (activeBuff(a, 'Impulso veloz') ? 0.25 : 0))) /
    fps
  if (f.tick % 45 === 0 && random(f) < 0.45) a.side *= -1
  const advance = Math.min(1, Math.max(-0.68, (d - desired) * 3))
  move(a, advance * speed, a.side * speed * (d > 2.4 ? 0.15 : evasive ? 0.66 : 0.32))
  a.action = Math.abs(advance) < 0.2 && patient ? 'guard' : 'walk'
  a.actionFrame = 0
  a.actionFrames = 0
}

type Contact = {
  a: Fighter
  b: Fighter
  attack: Strike
  blocked: boolean
  counter: boolean
  finisher: boolean
}
function advance(a: Fighter) {
  a.cooldown = decrement(a.cooldown)
  a.skillCooldown = decrement(a.skillCooldown)
  a.buffSeconds = decrement(a.buffSeconds)
  a.wait = Math.max(0, a.wait - 1)
  a.counter = Math.max(0, a.counter - 1)
  a.stun = Math.max(0, a.stun - 0.012)
  if (!isStrike(a.action) && a.action !== 'dodge') {
    const regen = (a.level >= 5 ? 8 : 7) + stat(a, 'Resistencia') * 6
    const recovery = bonus(a, 'Resistencia') + (a.energy < 35 ? 2 * bonus(a, 'Recuperación') : 0)
    a.energy = Math.min(100, round(a.energy + (regen * (1 + recovery)) / fps))
  }
  if (a.actionFrames && ++a.actionFrame >= a.actionFrames) pose(a, 'idle')
}
function contact(f: Fight, a: Fighter): Contact | undefined {
  const attack = a.action
  if (!isStrike(attack) || a.actionFrame !== a.actionFrames / 2) return
  const b = f.fighters.find((b) => b.id === a.targetId)
  if (!b || b.team === a.team || !b.hp || b.action === 'dodge') return
  const d = distance(a, b)
  const facing = (b.x - a.x) * Math.sin(a.yaw) + (b.z - a.z) * Math.cos(a.yaw)
  if (d > technique(a, attack).reach || facing < d * 0.56) return
  return {
    a,
    b,
    attack,
    blocked: b.action === 'guard' && attack !== 'grapple' && b.targetId === a.id,
    counter: a.counter > 0,
    finisher: attack === 'special' && a.usingUltimate,
  }
}
const names = { punch: 'Directo', kick: 'Patada', grapple: 'Llave' }
function impact(
  f: Fight,
  { a, b, attack, blocked, counter, finisher }: Contact,
  effects: (() => void)[],
) {
  if (!b.hp) return ''
  const m = finisher ? techniqueFor(ultimate) : technique(a, attack)
  const boost = attack === 'special' ? 1.25 : counter ? 1.16 : 1
  const specialty =
    attack === 'grapple'
      ? bonus(a, 'Ruptura') + (a.level >= 15 ? 0.1 : 0)
      : counter
        ? bonus(a, 'Táctica')
        : bonus(a, 'Agresión')
  const protection = activeBuff(b, 'Guardia de acero') ? 0.3 : bonus(b, 'Protección')
  const power =
    (1 + specialty) *
    (1 - protection) *
    m.power *
    (0.9 + stat(a, 'Fuerza') * 0.65) *
    (1 - stat(b, 'Defensa') * 0.36) *
    boost
  const submit = attack === 'grapple' && b.hp <= 18 && (b.energy < 24 || b.hp <= power)
  const strike = Math.min(b.hp, Math.max(1, Math.round(power * (blocked ? 0.22 : 1))))
  b.stun += blocked ? 0 : strike / 5
  const stoppage = !blocked && b.hp > strike && b.hp - strike <= 12 && b.stun >= 7
  const damage = submit || stoppage ? b.hp : strike
  a.damage += damage
  a.hits++
  b.hp -= damage
  b.lastDamage = damage
  b.hitId++
  const special = attack === 'special' ? (finisher ? ultimate : a.skill) : undefined
  if (special && !finisher && !blocked) effects.push(() => onSpecialHit(a, f.fighters, damage))
  const label = attack === 'special' ? special : names[attack]
  log(
    f,
    a.name +
      ' · ' +
      (counter ? 'Contra · ' : '') +
      label +
      (blocked ? ' bloqueado' : '') +
      ' −' +
      damage +
      ' · ' +
      b.name,
  )
  if (b.hp <= 0) {
    const reason = submit ? 'Sumisión' : stoppage ? 'KO técnico' : 'KO'
    b.hp = 0
    pose(b, 'ko')
    log(f, reason + ' · ' + b.name)
    return reason
  }
  if (!blocked) {
    const impulse =
      attack === 'grapple'
        ? -0.12
        : special === 'Onda de choque'
          ? 1.5
          : attack === 'special'
            ? 0.5
            : 0.18
    b.x += Math.sin(a.yaw) * impulse
    b.z += Math.cos(a.yaw) * impulse
    if (!isStrike(b.action) || attack === 'special' || attack === 'grapple')
      pose(b, 'hit', special === 'Pulso aturdidor' ? 18 : 7)
  }
  return ''
}

function finish(f: Fight, winner: number | null, reason: string) {
  f.phase = 'end'
  f.winner = winner
  f.reason = reason
  f.seconds = 0
  for (const a of f.fighters) if (a.hp) pose(a, a.team === winner ? 'victory' : 'idle')
  log(f, reason)
}
function score(f: Fight, teams: Set<number>) {
  const ranking = [...teams]
    .map((team) => {
      const members = f.fighters.filter((a) => a.team === team)
      return {
        team,
        damage: members.reduce((s, a) => s + a.damage, 0),
        hits: members.reduce((s, a) => s + a.hits, 0),
      }
    })
    .sort((a, b) => b.damage - a.damage || b.hits - a.hits)
  const first = ranking[0]!,
    second = ranking[1]!
  if (first.damage === second.damage && first.hits === second.hits) finish(f, null, 'Empate')
  else finish(f, first.team, 'Decisión por puntos')
}
function beginRound(f: Fight) {
  if (f.phase === 'break') {
    f.round++
    for (const e of f.pending) f.fighters.push(fighter(e))
    f.pending = []
    lineUp(f)
  }
  f.phase = 'fight'
  f.seconds = f.rules.duration
  log(f, 'Asalto ' + f.round)
  const speaker = f.fighters.find((a, i) => i === (f.round - 1) % f.fighters.length && a.hp > 0)
  if (speaker?.personality) {
    const phrases = {
      Calculador: 'Ya vi cómo te mueves.',
      Provocador: '¿Eso es todo?',
      Sereno: 'Un golpe a la vez.',
      Explosivo: '¡Que tiemble la lona!',
      Honorable: 'Que gane el mejor.',
    }
    log(f, speaker.name + ' · «' + phrases[speaker.personality] + '»')
  }
}
export function step(f: Fight): void {
  if (f.phase === 'end') return
  f.tick++
  f.seconds = decrement(f.seconds)
  const live = f.fighters.filter((a) => a.hp > 0)
  if (f.phase !== 'fight') {
    for (const a of live) {
      a.cooldown = decrement(a.cooldown)
      a.skillCooldown = decrement(a.skillCooldown)
    }
    if (!f.seconds) beginRound(f)
    return
  }
  for (const a of live) advance(a)
  for (const a of live) {
    if (!a.actionFrames) {
      const b = opponent(f, a)
      if (b) decide(f, a, b)
    } else if (a.action === 'dodge') move(a, -0.023, a.side * 0.049)
    else if (isStrike(a.action) && a.actionFrame <= a.actionFrames / 2) {
      const b = live.find((b) => b.id === a.targetId)
      if (b && distance(a, b) > 0.95) move(a, 0.025)
    }
  }
  separate(live)
  // Capture all contacts before committing any damage, including mutual knockouts.
  const contacts = live.map((a) => contact(f, a))
  let reason = ''
  const effects: (() => void)[] = []
  for (const hit of contacts) if (hit) reason = impact(f, hit, effects) || reason
  // Healing and buffs cannot change the outcome of simultaneous hits.
  for (const apply of effects) apply()
  if (contacts.some(Boolean)) separate(live.filter((a) => a.hp > 0))
  const teams = new Set(live.filter((a) => a.hp > 0).map((a) => a.team))
  if (teams.size === 0) finish(f, null, 'Empate')
  else if (teams.size === 1)
    finish(f, [...teams][0]!, f.fighters.length > 2 ? 'Eliminación' : reason || 'KO')
  else if (!f.seconds) {
    if (f.round === f.rules.rounds) return score(f, teams)
    f.phase = 'break'
    f.seconds = f.rules.rest
    log(f, 'Descanso')
    for (const a of live)
      if (a.hp) {
        a.hp = Math.min(100, a.hp + 10)
        a.energy = 100
        a.buffSeconds = 0
        a.exhausted = false
        pose(a, 'idle')
      }
    if (!f.seconds) beginRound(f)
  }
}
