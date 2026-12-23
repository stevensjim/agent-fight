import type { Server } from 'node:http'
import { WebSocketServer, WebSocket } from 'ws'
import { Authority } from '../src/net/authority'

export function attachRooms(server: Server) {
  const authority = new Authority('server')
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false })
  const alive = new WeakSet<WebSocket>()
  server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/match') {
      socket.destroy()
      return
    }
    const origin = req.headers.origin,
      host = req.headers.host
    if (
      !host ||
      !origin ||
      !(
        origin === 'https://' + host ||
        (origin === 'http://' + host && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host))
      ) ||
      wss.clients.size >= 512
    ) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const link = authority.connect(
        (frame) => {
          if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 256 * 1024)
            ws.send(JSON.stringify(frame))
        },
        () => ws.close(4001, 'Sesión sustituida'),
      )
      alive.add(ws)
      ws.on('pong', () => alive.add(ws))
      ws.on('message', (data, binary) => {
        if (binary) {
          ws.close(1003)
          return
        }
        authority.receive(link, data.toString())
        if (link.closed) ws.close()
      })
      ws.on('close', () => authority.disconnect(link))
      ws.on('error', () => ws.terminate())
    })
  })
  const clock = setInterval(() => authority.tick(), 1000 / 30).unref()
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.delete(ws)) ws.terminate()
      else ws.ping()
    }
  }, 10000).unref()
  server.once('close', () => {
    clearInterval(clock)
    clearInterval(heartbeat)
    for (const ws of wss.clients) ws.terminate()
    wss.close()
  })
}
