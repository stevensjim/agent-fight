import { createServer } from 'node:http'
import { attachRooms } from './rooms'
import { handleAI } from './ai'

const server = createServer((req, res) => {
  if (req.url?.startsWith('/api/')) {
    void handleAI(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(502)
      res.end()
    })
  } else if (req.url === '/healthz') {
    res.end('ok')
  } else {
    res.writeHead(404).end()
  }
})
attachRooms(server)
server.listen(Number(process.env.MATCH_PORT ?? 8787), '127.0.0.1')
