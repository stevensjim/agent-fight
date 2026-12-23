import { expect, test } from 'vitest'
import { addFighter, createFight, interpret, step, type Entrant } from './index'

function agent(id: number, team = id): Entrant {
  return {
    id: String(id),
    name: 'Unit ' + id,
    color: '#000',
    level: 1,
    team,
    tactic: interpret('protege a mi compañero'),
  }
}
const teams = [agent(0, 0), agent(1, 0), agent(2, 1), agent(3, 1)]

test('even a stale strike targeting an ally cannot deal damage', () => {
  const f = createFight(teams)
  f.phase = 'fight'
  const [a, b] = f.fighters
  Object.assign(a, {
    x: 0,
    z: 0,
    yaw: 0,
    action: 'punch',
    actionFrame: 7,
    actionFrames: 16,
    targetId: b.id,
  })
  Object.assign(b, { x: 0, z: 1, wait: 5 })
  step(f)
  expect(b.hp).toBe(100)
  expect(a.damage).toBe(0)
})

test('only the last surviving team wins even if its strongest agent fell', () => {
  const f = createFight(teams)
  f.phase = 'fight'
  const [a, b, c, d] = f.fighters
  a.hp = c.hp = 0
  a.damage = 90
  step(f)
  expect(f.phase).toBe('fight')
  b.hp = 0
  step(f)
  expect(f.winner).toBe(d.team)
})

test('queued teammates join once at the next round and rest never revives eliminated allies', () => {
  const f = createFight(teams, { lateJoin: 'round', rest: 1 })
  f.phase = 'fight'
  f.seconds = 1 / 30
  f.fighters[0].hp = 0
  f.fighters[1].hp = 60
  f.fighters[1].energy = 4
  expect(addFighter(f, agent(4, 0))).toBe(true)
  expect(addFighter(f, agent(4, 0))).toBe(false)
  step(f)
  expect(f.fighters).toHaveLength(4)
  for (let i = 0; i < 30; i++) step(f)
  expect(f.fighters.map((a) => a.hp)).toEqual([0, 70, 100, 100, 100])
  expect(f.fighters[1].energy).toBe(100)
})

test('free-for-all admits a new independent fighter immediately but stops at eight seats', () => {
  const f = createFight(
    [0, 1, 2, 3, 4, 5, 6].map((i) => agent(i)),
    { lateJoin: 'instant' },
  )
  f.phase = 'fight'
  expect(addFighter(f, agent(7))).toBe(true)
  expect(addFighter(f, agent(8))).toBe(false)
  expect(f.fighters.map((a) => a.id)).toContain('7')
})

test('competition rejects late admission even when instant entry was configured', () => {
  const f = createFight([agent(0), agent(1), agent(2)], { lateJoin: 'instant', competitive: true })
  expect(addFighter(f, agent(3))).toBe(false)
  expect(f.fighters).toHaveLength(3)
})

test('cooperative hits heal the living teammate without reviving a fallen one', () => {
  const f = createFight([
    { ...agent(0, 0), ability: 'Enlace cooperativo' },
    agent(1, 0),
    agent(2, 0),
    agent(3, 1),
  ])
  f.phase = 'fight'
  const [a, b, c, d] = f.fighters
  b.hp = 0
  c.hp = 45
  Object.assign(a, {
    action: 'special',
    actionFrames: 30,
    actionFrame: 14,
    targetId: d.id,
    x: 0,
    z: 0,
    yaw: 0,
  })
  Object.assign(d, { x: 0, z: 1, wait: 10 })
  step(f)
  expect([b.hp, c.hp]).toEqual([0, 51])
})
