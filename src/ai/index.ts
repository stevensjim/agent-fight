import { interpret, sanitizeTactic, type Tactic } from '../game'
import { cloud, local, completion, extract, validId, type Decision, type Provider } from './protocol'
import { erase, save } from './vault'

// Chat-capable models on Groq's Free Plan list, checked 2026-12-23.
// Listing a model does not establish the billing tier of the caller.
const groqFree = new Set(['openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b'])
const sessions = new Map<Provider, { key: string; ids: string[] }>()
const cooldown = new Map<Provider, number>()
const label = (provider: Provider, id: string) => provider + ' · ' + id

export function models(): string[] {
  return [
    'Integrado',
    ...Array.from(sessions, ([provider, { ids }]) => ids.map((id) => label(provider, id))).flat(),
  ]
}
export function connected(provider: Provider) {
  return sessions.get(provider)?.ids ?? []
}
export function disconnect(provider: Provider, forget = false) {
  sessions.delete(provider)
  if (forget) erase(provider)
}

async function request(provider: Provider, key: string, decision?: Decision, signal?: AbortSignal) {
  const remote = Object.hasOwn(cloud, provider)
  if (remote && !/^[!-~]{8,1024}$/.test(key)) throw Error('Introduce una clave personal válida.')
  if (
    remote &&
    typeof location !== 'undefined' &&
    location.protocol !== 'https:' &&
    !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  )
    throw Error('Se requiere HTTPS o localhost.')
  if ((cooldown.get(provider) ?? 0) > Date.now()) throw Error('Cuota agotada. Espera un minuto.')
  const url = remote
    ? decision
      ? '/api/decide'
      : '/api/models'
    : local[provider as keyof typeof local] + (decision ? '/chat/completions' : '/models')
  const timeout = AbortSignal.timeout(16000)
  const response = await fetch(url, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    method: remote || decision ? 'POST' : 'GET',
    cache: 'no-store',
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: remote ? 'same-origin' : 'no-referrer',
    headers: remote
      ? { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }
      : decision
        ? { 'Content-Type': 'application/json' }
        : {},
    body: remote
      ? JSON.stringify({ provider, ...decision })
      : decision
        ? completion(decision)
        : undefined,
  }).catch(() => {
    throw Error('No se pudo conectar. Verifica el servicio y los permisos de origen.')
  })
  if (response.status === 429) {
    cooldown.set(provider, Date.now() + 60000)
    throw Error('Cuota agotada. Espera un minuto.')
  }
  if ([401, 403].includes(response.status))
    throw Error('Acceso denegado. Revisa la clave y los permisos.')
  if (response.status === 402) throw Error('Saldo insuficiente.')
  if (!response.ok) throw Error('Proveedor no disponible.')
  try {
    return remote ? await response.json() : await extract(response, !!decision)
  } catch {
    throw Error('Respuesta incompatible.')
  }
}

export async function connect(provider: Provider, key = '', password?: string) {
  if (!Object.hasOwn(cloud, provider)) key = ''
  const result = await request(provider, key)
  const ids = Array.isArray(result?.models)
    ? [
        ...new Set<string>(
          result.models.filter(
            (id: unknown) => validId(id) && (provider !== 'Groq' || groqFree.has(id)),
          ),
        ),
      ]
    : []
  if (!ids.length) throw Error('No hay modelos disponibles.')
  if (password !== undefined && key) await save(provider, key, password)
  sessions.set(provider, { key, ids })
  return ids
}

export async function decide(
  model: string,
  prompt: string,
  context: string,
  signal?: AbortSignal,
): Promise<Tactic> {
  signal?.throwIfAborted()
  if (model === 'Integrado') return interpret(prompt)
  for (const [provider, session] of sessions) {
    const id = session.ids.find((value) => label(provider, value) === model)
    if (!id) continue
    const result = await request(
      provider,
      session.key,
      { model: id, prompt: prompt.slice(0, 2000), context: context.slice(0, 2000) },
      signal,
    )
    signal?.throwIfAborted()
    if (session !== sessions.get(provider)) throw Error('Sesión cerrada.')
    try {
      const value = JSON.parse(result.content.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, ''))
      const tactic = sanitizeTactic(value)
      if (Object.keys(value).length === 6 && Object.entries(tactic).every(([k, v]) => v === value[k]))
        return tactic
    } catch {}
    throw Error('Táctica incompatible.')
  }
  throw Error('Modelo desconectado.')
}
