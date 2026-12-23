import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { Readable } from 'node:stream'
import { EventEmitter } from 'node:events'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleAI } from '../../server/ai'
import { connect, decide, disconnect, models } from './index'
import { unlock, saved } from './vault'

const key = 'personal-test-secret'
const tactic = {
  style: 'pressure',
  focus: 'kick',
  target: 'nearest',
  conserve: false,
  trigger: 'none',
  response: 'balanced',
}
const origin = 'https://arena.example'
async function proxy(url: string, init: RequestInit, source = origin) {
  const req = Object.assign(Readable.from([Buffer.from(String(init.body))]), {
    url,
    method: init.method,
    headers: { host: 'arena.example', origin: source, ...Object.fromEntries(new Headers(init.headers)) },
  })
  let status = 0,
    body = ''
  const res = Object.assign(new EventEmitter(), {
    writeHead(code: number) {
      status = code
    },
    end(data: string) {
      body = data
    },
  })
  await handleAI(req as unknown as IncomingMessage, res as unknown as ServerResponse)
  return new Response(body, { status })
}
function simulate(content: unknown = tactic, status = 200) {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.startsWith('/api/')) return proxy(url, init)
    if (
      !url.startsWith('https://api.groq.com/openai/v1/') ||
      new Headers(init.headers).get('authorization') !== 'Bearer ' + key
    )
      return new Response(null, { status: 403 })
    if (status !== 200) return new Response(key, { status })
    return Response.json(
      url.endsWith('/models')
        ? { data: [{ id: 'openai/gpt-oss-20b' }, { id: 'paid-only' }, { id: key }] }
        : { choices: [{ message: { content: JSON.stringify(content) } }] },
    )
  })
}
beforeEach(() => {
  vi.stubGlobal('fetch', async () => new Response(null, { status: 500 }))
})
afterEach(() => {
  disconnect('Groq')
  disconnect('Ollama')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
it('keeps secrets out of model choices and tactics and forgets encrypted credentials', async () => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    setItem: store.set.bind(store),
    getItem: store.get.bind(store),
    removeItem: store.delete.bind(store),
  })
  simulate()
  await connect('Groq', key, 'my password')
  expect(models()).toEqual(['Integrado', 'Groq · openai/gpt-oss-20b'])
  expect(await decide('Groq · openai/gpt-oss-20b', 'kick', '')).toEqual(tactic)
  expect([...store.values()].join()).not.toContain(key)
  await expect(unlock('Groq', 'bad password')).rejects.toThrow()
  expect(await unlock('Groq', 'my password')).toBe(key)
  disconnect('Groq', true)
  expect(saved('Groq')).toBe(false)
  await expect(decide('Groq · openai/gpt-oss-20b', '', '')).rejects.toThrow()
})
it('rejects a tactic that attempts to set damage', async () => {
  simulate({ ...tactic, damage: 999 })
  await connect('Groq', key)
  await expect(decide('Groq · openai/gpt-oss-20b', '', '')).rejects.toThrow()
})
it('does not expose upstream error text on expired credentials', async () => {
  simulate(null, 401)
  await expect(connect('Groq', key)).rejects.toThrow(/Acceso denegado/)
  expect(models()).toEqual(['Integrado'])
})
it('uses local models without sending cloud credentials', async () => {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (!url.startsWith('http://127.0.0.1:11434/v1/') || new Headers(init.headers).has('authorization'))
      return new Response(null, { status: 403 })
    return Response.json({ data: [{ id: 'robot:latest' }] })
  })
  await connect('Ollama', key)
  expect(models()).toContain('Ollama · robot:latest')
})
const init = {
  method: 'POST',
  headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
  body: JSON.stringify({ provider: 'Groq' }),
}
it('blocks cross-origin requests', async () => {
  expect((await proxy('/api/models', init, 'https://other.example')).status).toBe(403)
})
it('refuses missing personal credentials', async () => {
  expect(
    (await proxy('/api/models', { ...init, headers: { 'content-type': 'application/json' } })).status,
  ).toBe(401)
})
it('keeps loopback services unreachable through the server', async () => {
  expect(
    (await proxy('/api/models', { ...init, body: JSON.stringify({ provider: 'Ollama' }) })).status,
  ).toBe(400)
})
it('cools down after quota exhaustion even if the provider recovers immediately', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2020, 0, 1))
  simulate(null, 429)
  await expect(connect('Groq', key)).rejects.toThrow(/Cuota/)
  simulate()
  await expect(connect('Groq', key)).rejects.toThrow(/Cuota/)
})
