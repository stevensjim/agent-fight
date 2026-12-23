self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(key).then((cache) => cache.addAll(assets)))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k !== key && k.startsWith('agent-fight-')) await caches.delete(k)
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const req = event.request
  const url = new URL(req.url)
  if (url.origin !== self.location.origin || req.method !== 'GET' || !assets.includes(url.pathname))
    return
  event.respondWith(
    caches
      .open(key)
      .then((cache) => cache.match(url.pathname))
      .then((hit) => hit || fetch(req)),
  )
})
