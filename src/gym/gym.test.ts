import 'fake-indexeddb/auto'
import { expect, test } from 'vitest'
import { createFight, interpret } from '../game'
import { capture, finishMatch, historyList, playback, roster, saveAgent } from './store'

async function match(ranked: boolean) {
  const [a, b] = await roster()
  const result = createFight(
    [a!, b!].map(({ id, name, color, level }, team) => ({
      id,
      name,
      color,
      level,
      team,
      tactic: interpret(''),
    })),
  )
  const frames = [capture(result)]
  result.fighters[0]!.tactic = interpret('Patada')
  result.phase = 'end'
  result.winner = 0
  result.fighters[1]!.hp = 0
  return {
    entry: {
      id: result.id,
      ranked,
      result,
      frames,
      arena: 0,
      date: 1798031000000,
      me: a!.id,
      agentId: a!.id,
    },
    owners: new Map([
      [a!.id, a!.id],
      [b!.id, b!.id],
    ]),
    before: a!,
  }
}
test('two tabs completing the same fight credit the winner once and a stale editor cannot roll it back', async () => {
  const { entry, owners, before } = await match(true)
  const loser = (await roster())[1]!
  const [one, two] = [...owners].map((pair) => new Map([pair]))
  await Promise.all([finishMatch(entry, one!), finishMatch(entry, two!)])
  await finishMatch(entry, owners)
  expect((await roster()).find((a) => a.id === loser.id)?.losses).toBe(loser.losses + 1)
  await saveAgent({ ...before, personality: 'Honorable' })
  const after = (await roster()).find((a) => a.id === before.id)!
  expect([after.level, after.wins]).toEqual([before.level + 1, before.wins + 1])
  expect((await historyList()).filter((r) => r.id === entry.id)).toHaveLength(1)
})
test('reviewing a training session restores the earlier health without changing its final result or rank', async () => {
  const { entry, owners, before } = await match(false)
  await finishMatch(entry, owners)
  const record = (await historyList()).find((r) => r.id === entry.id)!
  const replay = playback(record, record.frames[0]!)
  expect(replay.fighters[1]!.hp).toBe(100)
  expect(replay.fighters[0]!.tactic.focus).toBe('mixed')
  expect(record.result.fighters[0]!.tactic.focus).toBe('kick')
  expect(record.result.fighters[1]!.hp).toBe(0)
  expect((await roster()).find((a) => a.id === before.id)?.level).toBe(before.level)
})
