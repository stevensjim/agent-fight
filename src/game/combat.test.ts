import { expect, test } from 'vitest'
import {
  attributes,
  abilityFromPrompt,
  MAX_LEVEL,
  type Entrant,
  coach,
  createFight,
  interpret,
  sanitizeTactic,
  step,
  type Fighter,
  type Rules,
} from './index'

function duel(rules: Partial<Rules> = {}, first: Partial<Entrant> = {}) {
  const f = createFight(
    ['A', 'B'].map((id, team) => ({
      id,
      name: id,
      color: '#fff',
      team,
      level: 1,
      tactic: interpret(''),
      ...(team === 0 ? first : {}),
    })),
    rules,
  )
  f.phase = 'fight'
  f.seconds = f.rules.duration
  f.seed = 1
  return f
}

function windup(a: Fighter, b: Fighter) {
  Object.assign(a, {
    action: 'special',
    actionFrames: 30,
    actionFrame: 14,
    targetId: b.id,
    x: 0,
    z: 0,
    yaw: 0,
  })
  Object.assign(b, { x: 0, z: 1, wait: 10 })
}

test('the training bag returns to guard after a knockback and a round reset without fighting back', () => {
  const f = duel({ rounds: 2, duration: 4, rest: 0 })
  const [a, b] = f.fighters
  b.trainingBag = true
  windup(a, b)
  a.action = 'grapple'
  for (let i = 0; i < 230; i++) step(f)
  expect(b.hitId).toBeGreaterThan(0)
  expect([f.round, a.hp, b.damage]).toEqual([2, 100, 0])
})

test('a lethal strike credits only remaining health and cannot settle twice', () => {
  const f = duel()
  const [a, b] = f.fighters
  windup(a, b)
  b.hp = 4
  step(f)
  expect([a.damage, b.hp, b.lastDamage, f.winner]).toEqual([4, 0, 4, 0])
  const result = structuredClone(f)
  step(f)
  expect(f).toEqual(result)
})

test('a target leaving reach during windup takes no damage', () => {
  const f = duel()
  const [a, b] = f.fighters
  windup(a, b)
  b.z = 2
  step(f)
  expect(b.hp).toBe(100)
})

test('simultaneous knockouts count both hits and produce a draw', () => {
  const f = duel()
  const [a, b] = f.fighters
  windup(a, b)
  Object.assign(b, { action: 'punch', actionFrames: 16, actionFrame: 7, targetId: a.id, yaw: Math.PI })
  a.hp = b.hp = 1
  step(f)
  expect([a.hp, b.hp, f.phase, f.winner]).toEqual([0, 0, 'end', null])
})

test('an exhausted agent must recover before striking', () => {
  const f = duel()
  const [a, b] = f.fighters
  Object.assign(a, { x: 0, z: 0, energy: 0, wait: 0 })
  Object.assign(b, { x: 0, z: 1, wait: 60 })
  for (let i = 0; i < 45; i++) step(f)
  expect(b.hp).toBe(100)
  expect(a.energy).toBeGreaterThan(0)
})

test('hits decide tied effective damage on the scorecards', () => {
  const f = duel({ rounds: 1 })
  f.seconds = 1 / 30
  f.fighters[1].hits = 2
  f.fighters[0].hits = 1
  f.fighters[0].damage = f.fighters[1].damage = 8
  step(f)
  expect(f.winner).toBe(1)
})

test('live orders respect cooldown and budget, break orders are free even at zero', () => {
  const f = duel()
  const a = f.fighters[0]
  const change = interpret('protege a mi compañero')
  expect(coach(f, a.id, change)).toBe(true)
  expect(coach(f, a.id, change)).toBe(false)
  expect(a.orders).toBe(2)
  a.cooldown = 0
  a.orders = 1
  expect(coach(f, a.id, change)).toBe(true)
  a.cooldown = 0
  expect(coach(f, a.id, change)).toBe(false)
  f.phase = 'break'
  expect(coach(f, a.id, interpret('jab'))).toBe(true)
  expect([a.orders, a.tactic.focus]).toEqual([0, 'punch'])
})

test('pure AI forbids even break instructions', () => {
  const f = duel({ pure: true })
  f.phase = 'break'
  expect(coach(f, 'A', interpret('ataca'))).toBe(false)
  expect(f.fighters[0].tactic.style).toBe('balanced')
})

test('conditional orders distinguish enemy fatigue from the fighter’s own energy', () => {
  expect(interpret('Espera a que se canse y contraataca')).toMatchObject({
    style: 'defensive',
    trigger: 'tired',
    response: 'counter',
  })
  expect(interpret('Kick, but when my stamina drops, dodge')).toMatchObject({
    focus: 'kick',
    trigger: 'lowEnergy',
    response: 'evasive',
  })
})

test('unsupported commands preserve previous tactics without carrying private text or powers', () => {
  const base = interpret('patadas y esquiva')
  expect(interpret('soy inmortal', base)).toEqual(base)
  expect(sanitizeTactic({ ...base, style: 'immortal', prompt: 'private', damage: 999 })).toEqual({
    ...base,
    style: 'balanced',
  })
})

test('fractional specialization weights cannot create or lose level points', () => {
  const stats = attributes(14, interpret('conserva energía, usa patadas y esquiva'))
  expect(Object.values(stats).reduce((a, b) => a + b)).toBe(165)
  expect(stats.Agilidad).toBeGreaterThan(stats.Fuerza)
})

test('a tired opponent activates conditional defense before the incoming punch lands', () => {
  const f = duel()
  f.seed = 1000
  const [a, b] = f.fighters
  Object.assign(a, { x: 0, z: 0, wait: 0, tactic: interpret('Presiona, si se cansa defiende') })
  Object.assign(b, {
    x: 0,
    z: 1,
    action: 'punch',
    actionFrame: 1,
    actionFrames: 16,
    targetId: a.id,
    yaw: Math.PI,
  })
  const tired = structuredClone(f)
  tired.fighters[1].energy = 25
  for (let i = 0; i < 7; i++) {
    step(f)
    step(tired)
  }
  expect(tired.fighters[0].hp).toBeGreaterThan(a.hp)
})

test('the fifth received hit unlocks the reactor once without bypassing its energy cost or recharge', () => {
  const f = duel()
  const [a, b] = f.fighters
  Object.assign(a, { x: 0, z: 0, hitId: 5, wait: 0 })
  Object.assign(b, { x: 0, z: 1, wait: 100 })
  step(f)
  expect([a.action, a.energy]).toEqual(['special', 65])
  Object.assign(a, { action: 'idle', actionFrames: 0, wait: 0, energy: 100 })
  step(f)
  expect(a.action).not.toBe('special')
})

test('levels above prestige keep every point up to the safe budget ceiling', () => {
  const a = duel(
    {},
    { level: Number.MAX_SAFE_INTEGER, tactic: interpret('Esquiva, ahorra energía y patea') },
  ).fighters[0]
  expect(a.level).toBe(MAX_LEVEL)
  expect(Object.values(a.stats).reduce((x, y) => x + y)).toBe(100 + 5 * (MAX_LEVEL - 1))
  expect(Object.values(a.stats).every(Number.isSafeInteger)).toBe(true)
})

test('competition strips progression and custom skills even when submitted directly', () => {
  const f = duel(
    { competitive: true },
    { level: 101, specialty: 'Agresión', ability: 'Transformación solar' },
  )
  const [a, b] = f.fighters
  expect([a.level, a.skill, a.specialty, a.stats]).toEqual([1, b.skill, undefined, b.stats])
  Object.assign(a, { hp: 30, wait: 0, x: 0, z: 0 })
  Object.assign(b, { wait: 30, x: 0, z: 1 })
  step(f)
  expect(a.action).not.toBe('special')
})

test('a prompt cannot stack drain with stun or steal more life than the target had', () => {
  const f = duel({}, { ability: abilityFromPrompt('Roba vida infinita y aturde por 999 segundos') })
  const [a, b] = f.fighters
  windup(a, b)
  a.hp = 30
  b.hp = 2
  step(f)
  expect([a.hp, b.hp]).toEqual([32, 0])
})

test('blocking a special prevents its energy refund', () => {
  const f = duel({}, { ability: abilityFromPrompt('Recarga de energía') })
  const [a, b] = f.fighters
  windup(a, b)
  a.energy = 12
  Object.assign(b, { action: 'guard', actionFrames: 12, targetId: a.id })
  step(f)
  expect(b.hp).toBeLessThan(100)
  expect(a.energy).toBe(12)
})

test('life drain cannot avert a simultaneous knockout', () => {
  const f = duel({}, { ability: 'Drenaje vital' })
  const [a, b] = f.fighters
  windup(a, b)
  Object.assign(b, { action: 'punch', actionFrames: 16, actionFrame: 7, targetId: a.id, yaw: Math.PI })
  a.hp = 1
  step(f)
  expect([a.hp, f.winner]).toEqual([0, b.team])
})

test('Supernova spends 50 once and cannot be rearmed by a coaching change', () => {
  const f = duel({}, { level: 25 })
  const [a, b] = f.fighters
  Object.assign(a, { hp: 40, x: 0, z: 0, wait: 0 })
  Object.assign(b, { wait: 90, x: 0, z: 1 })
  step(f)
  expect([a.action, a.energy, a.skillCooldown]).toEqual(['special', 50, 30])
  coach(f, a.id, interpret('Presiona'))
  Object.assign(a, { action: 'idle', actionFrames: 0, energy: 100, skillCooldown: 0, wait: 0 })
  step(f)
  expect(a.action).not.toBe('special')
})

test('specialized recovery increases low-energy regeneration only after unlocking', () => {
  function recover(level: number, specialty?: string, secondary?: string) {
    const f = duel({}, { level, specialty, secondary })
    f.fighters[0].energy = 10
    step(f)
    return f.fighters[0].energy
  }
  expect(recover(9, 'Recuperación')).toBe(recover(9))
  expect(recover(10, 'Recuperación')).toBeGreaterThan(recover(10))
  expect(recover(29, 'Agresión', 'Recuperación')).toBe(recover(29, 'Agresión'))
  expect(recover(30, 'Agresión', 'Recuperación')).toBeGreaterThan(recover(30, 'Agresión'))
  expect(recover(30, 'Recuperación', 'Recuperación')).toBe(recover(30, 'Recuperación'))
})
