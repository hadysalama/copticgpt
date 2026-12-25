// scripts/precache.mjs prefixes this file with the complete asset list and its content hash.
const shell = '/index.html'
const versions = async () => (await caches.keys()).filter((key) => /^coptic-[0-9a-f]{16}$/.test(key))

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      // Vercel may serve index.html at / or redirect the explicit filename.
      // Cache the canonical response under one stable offline key.
      const home = await fetch(new URL('/', self.location.origin), { cache: 'reload', credentials: 'omit' })
      if (
        !home.ok ||
        new URL(home.url).origin !== self.location.origin ||
        !home.headers.get('content-type')?.includes('text/html') ||
        !(await home.clone().text()).includes(entry)
      ) {
        throw Error('The app shell does not match this release.')
      }
      const cache = await caches.open(cacheId)
      // The shell is written last and marks a completed release. A failed
      // reinstall of an existing release must leave the usable copy intact.
      const installed = await cache.match(shell)
      try {
        await cache.addAll(
          assets
            .filter((path) => path !== shell)
            .map(
              (path) =>
                new Request(new URL(path, self.location.origin), {
                  cache: 'reload',
                  redirect: 'error',
                }),
            ),
        )
        await cache.put(shell, home)
      } catch (error) {
        if (!installed) await caches.delete(cacheId).catch(() => {})
        throw error
      }
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Keep the previous build's lazy chunks for tabs that are still running it.
      const obsolete = (await versions()).filter((key) => key !== cacheId)
      if ((await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).length) {
        // A killed download can leave an empty cache newer than the last
        // successful install. Keep the newest *complete* predecessor.
        for (let i = obsolete.length - 1; i >= 0; --i) {
          if (await caches.match(shell, { cacheName: obsolete[i] })) {
            obsolete.splice(i, 1)
            break
          }
        }
      }
      await Promise.all(obsolete.map((key) => caches.delete(key)))
      await self.clients.claim()
      // Do not navigate existing clients. They may have a conversation in progress.
    })(),
  )
})

self.addEventListener('message', (event) => {
  const port = event.ports[0]
  if (event.data !== 'COPTIC_SHELL_STATUS' || !port) return
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheId)
      const stored = new Set((await cache.keys()).map((request) => new URL(request.url).pathname))
      port.postMessage({ entry, ready: assets.every((path) => stored.has(path)) })
    })(),
  )
})

async function loadPage(request) {
  let response
  try {
    response = await fetch(request, { cache: 'no-store' })
    if (response.status < 500) return response
  } catch {
    // A disconnected client can keep using the last fully installed build.
  }
  const cached = await caches.open(cacheId).then((cache) => cache.match(shell))
  return cached || response || Response.error()
}

async function loadAsset(request, path) {
  if (assets.includes(path)) {
    const cached = await caches.open(cacheId).then((cache) => cache.match(path))
    if (cached) return cached
  } else {
    // A long-lived tab may still request an older content-hashed bundle.
    for (const key of await versions()) {
      if (key === cacheId) continue
      const cached = await caches.open(key).then((cache) => cache.match(path))
      if (cached) return cached
    }
  }
  return fetch(request)
}

// The speech and search packs are independent. Serve only exact, previously
// installed files from the matching cache, without any network fallback.
async function runtimePart(path, manifest, cacheName) {
  const asset = manifest[path]
  if (!asset) return Response.error()
  const cache = await caches.open(cacheName)
  const response = await cache.match(path)
  if (!response || response.headers.get('X-Coptic-Hash') !== asset.hash) return Response.error()
  if (/\.(m?js|wasm)$/.test(path)) {
    const data = await response.arrayBuffer()
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
    const actual = Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join('')
    if (data.byteLength !== asset.size || actual !== asset.hash) return Response.error()
    return new Response(data, {
      headers: {
        'Content-Type': path.endsWith('.wasm') ? 'application/wasm' : 'text/javascript',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    })
  }
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/runtime/voice-v1/') && !url.search) {
    event.respondWith(runtimePart(url.pathname, voiceFiles, 'coptic-voice-v1'))
  } else if (url.pathname.startsWith('/runtime/semantic-v1/')) {
    event.respondWith(
      url.search ? Response.error() : runtimePart(url.pathname, semanticFiles, 'coptic-semantic-v1'),
    )
  } else if (url.pathname.startsWith('/runtime/litert-0.21.0/') && !url.search) {
    // Only the explicit installer may access the network for optional LiteRT assets.
    event.respondWith(
      caches
        .open('coptic-litert-0.21.0')
        .then(async (cache) => (await cache.match(url.pathname)) || Response.error()),
    )
  } else if (url.pathname === '/' || url.pathname === shell) {
    event.respondWith(loadPage(request))
  } else if (assets.includes(url.pathname) || url.pathname.startsWith('/assets/')) {
    event.respondWith(loadAsset(request, url.pathname))
  }
  // No API requests, provider calls, chat content or user data enter this cache.
})
