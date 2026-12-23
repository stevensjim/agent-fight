import type { Peer, DataConnection } from 'peerjs'
import { z } from 'zod'
import { code, mode } from './protocol'
import type { Listing } from './types'

const listing = z.strictObject({
  code,
  mode,
  host: z.string().max(32),
  players: z.int().min(1).max(8),
  capacity: z.int().min(2).max(8),
  spectators: z.int().min(0).max(4),
  phase: z.enum(['lobby', 'prep', 'fight', 'result']),
})
export const listings = z.array(listing).max(128)
const directoryId = 'agent-fight-v1-directory'
export const peerId = (key: string) => 'agent-fight-v1-' + key
export async function openPeer(id?: string): Promise<Peer> {
  const { Peer } = await import('peerjs')
  return new Promise((resolve, reject) => {
    const address = import.meta.env.VITE_PEER_SERVER_URL
    const endpoint = address ? new URL(address) : null
    const options = endpoint
      ? {
          host: endpoint.hostname,
          port: Number(endpoint.port || (endpoint.protocol === 'https:' ? 443 : 80)),
          secure: endpoint.protocol === 'https:',
          path: endpoint.pathname,
        }
      : {}
    const peer = id ? new Peer(id, options) : new Peer(options)
    const timer = setTimeout(() => fail(new Error('Señalización no disponible')), 10000)
    function fail(error: Error) {
      clearTimeout(timer)
      peer.destroy()
      reject(error)
    }
    peer.once('error', fail)
    peer.once('open', () => {
      clearTimeout(timer)
      peer.off('error', fail)
      resolve(peer)
    })
  })
}
export function dial(peer: Peer, target: string): Promise<DataConnection> {
  return new Promise((resolve, reject) => {
    const conn = peer.connect(target, { reliable: true, serialization: 'binary' })
    if (!conn) {
      reject(new Error('Conexión no disponible'))
      return
    }
    const timer = setTimeout(fail, 8000)
    function fail() {
      cleanup()
      conn.close()
      reject(new Error('Sala no disponible'))
    }
    function cleanup() {
      clearTimeout(timer)
      peer.off('error', fail)
      conn.off('error', fail)
      conn.off('close', fail)
    }
    peer.on('error', fail)
    conn.once('error', fail)
    conn.once('close', fail)
    conn.once('open', () => {
      cleanup()
      resolve(conn)
    })
  })
}

// A public host holds the discovery ID for as long as it is reachable.
// Other hosts advertise over a live channel and elect again on disconnect.
async function claim() {
  try {
    return await openPeer(directoryId)
  } catch (e) {
    if ((e as { type?: string }).type === 'unavailable-id') return null
    throw e
  }
}
export async function discover(): Promise<Listing[]> {
  const empty = await claim()
  if (empty) {
    empty.destroy()
    return []
  }
  const peer = await openPeer()
  try {
    const conn = await dial(peer, directoryId)
    return await new Promise<Listing[]>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Directorio no disponible')), 5000)
      conn.once('data', (raw) => {
        clearTimeout(timer)
        const result = listings.safeParse(raw)
        if (result.success) resolve(result.data)
        else reject(new Error('Directorio incompatible'))
      })
      conn.send('list')
    })
  } finally {
    peer.destroy()
  }
}

export function advertise(host: Peer, get: () => Listing | undefined) {
  let closed = false,
    busy = false,
    owner: Peer | null = null,
    channel: DataConnection | undefined
  const rooms = new Map<string, Listing>()
  async function update() {
    if (closed || busy) return
    const current = get()
    if (!current) {
      owner?.destroy()
      owner = null
      channel?.close()
      channel = undefined
      rooms.clear()
      return
    }
    if (owner && !owner.destroyed && !owner.disconnected) return
    if (channel?.open) {
      channel.send(current)
      return
    }
    busy = true
    try {
      owner?.destroy()
      owner = await claim()
      if (closed || !get()) {
        owner?.destroy()
        return
      }
      if (!owner) {
        const conn = await dial(host, directoryId)
        if (closed || !get()) {
          conn.close()
          return
        }
        channel = conn
        channel.on('error', () => conn.close())
        channel.send(get())
        return
      }
      const directory = owner
      directory.on('connection', (conn) => {
        conn.on('error', () => conn.close())
        conn.on('data', (data) => {
          const local = get()
          if (data === 'list') {
            conn.send(local ? [local, ...rooms.values()] : [])
            return
          }
          const parsed = listing.safeParse(data)
          if (
            !parsed.success ||
            conn.peer !== peerId(parsed.data.code) ||
            (!rooms.has(conn.peer) && rooms.size >= 127)
          ) {
            conn.close()
            return
          }
          rooms.set(conn.peer, parsed.data)
        })
        conn.on('close', () => rooms.delete(conn.peer))
      })
    } catch {
      channel = undefined
    } finally {
      busy = false
    }
  }
  queueMicrotask(update)
  const timer = setInterval(update, 2500)
  return () => {
    closed = true
    clearInterval(timer)
    owner?.destroy()
    channel?.close()
  }
}
