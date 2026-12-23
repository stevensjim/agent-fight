import type { IncomingMessage, ServerResponse } from 'node:http'
import { cloud, completion, extract, validId } from '../src/ai/protocol'

export async function handleAI(req: IncomingMessage, res: ServerResponse): Promise<void> {
  function send(status: number, value: unknown = {}) {
    res.writeHead(status, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    res.end(JSON.stringify(value))
  }
  const decision = req.url === '/api/decide'
  if (!decision && req.url !== '/api/models') return send(404)
  if (req.method !== 'POST') return send(405)
  const { host, origin, authorization } = req.headers
  if (
    !host ||
    !origin ||
    !(
      origin === 'https://' + host ||
      (origin === 'http://' + host && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host))
    )
  )
    return send(403)
  if (req.headers['content-type'] !== 'application/json') return send(415)
  if (!authorization || !/^Bearer [!-~]{8,1024}$/.test(authorization)) return send(401)
  let body
  try {
    const chunks: Buffer[] = []
    let total = 0
    for await (const chunk of req) {
      total += chunk.length
      if (total > 32768) return send(413)
      chunks.push(chunk)
    }
    body = JSON.parse(Buffer.concat(chunks).toString())
  } catch {
    return send(400)
  }
  if (typeof body?.provider !== 'string' || !Object.hasOwn(cloud, body.provider)) return send(400)
  if (
    decision &&
    (!validId(body.model) ||
      typeof body.prompt !== 'string' ||
      body.prompt.length > 2000 ||
      typeof body.context !== 'string' ||
      body.context.length > 2000)
  )
    return send(400)
  const base = cloud[body.provider as keyof typeof cloud]
  const cancel = new AbortController()
  res.once('close', () => cancel.abort())
  const signal = AbortSignal.any([cancel.signal, AbortSignal.timeout(15000)])
  try {
    const upstream = await fetch(base + (decision ? '/chat/completions' : '/models'), {
      method: decision ? 'POST' : 'GET',
      headers: { authorization, 'Content-Type': 'application/json' },
      body: decision ? completion(body) : undefined,
      signal,
      redirect: 'error',
      cache: 'no-store',
    })
    if (!upstream.ok) {
      await upstream.body?.cancel()
      return send([400, 401, 402, 403, 404, 429].includes(upstream.status) ? upstream.status : 502)
    }
    send(200, await extract(upstream, decision, authorization.slice(7)))
  } catch {
    if (!res.destroyed) send(signal.aborted ? 504 : 502)
  }
}
