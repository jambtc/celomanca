// Service worker: keeps the files of the app and the offline newsstand page (no personal data),
// so the newsstand opens without network. Personal pages and /edicola/dati are never cached here:
// the copy of the collection lives in localStorage (js/sync.js).

const CACHE = 'celomanca-v8'
// Thumbnails of my covers, for the offline answer. Filled and pruned by js/sync.js; the address of a
// thumbnail changes with each new photo, so a stored one is never stale. Signing out empties it.
const COVERS = 'celomanca-covers'
const SHELL = '/senza-rete'
// A page that does not answer within this time is treated as offline.
const NAVIGATION_TIMEOUT_MS = 5000

const PRECACHE = [
  SHELL,
  '/css/site.css',
  '/js/core.js',
  '/js/sync.js',
  '/js/offline.js',
  '/js/keypad.js',
  '/js/photo-core.js',
  '/js/photo-detect.js',
  '/js/photo-text.js',
  '/js/photo-read.js',
  '/js/photo-queue.js',
  '/js/photo.js',
  '/js/photo-page.js',
  '/js/covers.js',
  '/js/browse.js',
  '/manifest.webmanifest',
  '/img/logo.svg',
  '/img/marks/circle-a.svg',
  '/img/marks/circle-b.svg',
  '/img/marks/circle-c.svg',
  '/img/marks/underline.svg',
  '/img/marks/strike.svg',
  '/fonts/kalam-400-latin.woff2',
  '/fonts/kalam-700-latin.woff2',
  '/fonts/atkinson-hyperlegible-400-latin.woff2',
  '/fonts/atkinson-hyperlegible-700-latin.woff2',
  '/vendor/tabler-icons/tabler-icons.min.css',
  // Only the icon font files with the icons the app uses.
  '/vendor/tabler-icons/fonts/tabler-icons.core.woff2',
  '/vendor/tabler-icons/fonts/tabler-icons.text.woff2',
  '/vendor/tabler-icons/fonts/tabler-icons.math.woff2',
  '/vendor/tabler-icons/fonts/tabler-icons.document.woff2',
  '/vendor/tabler-icons/fonts/tabler-icons.devices-1.woff2',
]

const STATIC = /^\/(css|js|fonts|img|vendor)\/|^\/manifest\.webmanifest$/
// The reader of the cover photo weighs megabytes: left to the browser cache, never fetched again here
// in the background on each use.
const READER = /^\/vendor\/tesseract\//

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload', credentials: 'omit' }))))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE && name !== COVERS).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  )
})

/** Network first; without an answer in time, the offline newsstand page. */
async function navigate(request) {
  const network = fetch(request)
  network.catch(() => {})
  const timeout = new Promise((resolve) => setTimeout(resolve, NAVIGATION_TIMEOUT_MS, null))
  try {
    const response = await Promise.race([network, timeout])
    if (response) return response
  } catch {
    // Offline: fall through to the stored page.
  }
  const shell = await caches.match(SHELL)
  return shell ?? network
}

/** Files: from the cache at once, refreshed in the background for the next time. */
async function staticFile(request) {
  const cache = await caches.open(CACHE)
  const cached = await cache.match(request, { ignoreSearch: true })
  const network = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone())
      return response
    })
    .catch(() => cached)
  return cached ?? network
}

/** My cover thumbnails: from the phone when stored there, otherwise from the network. */
async function coverThumb(request) {
  const stored = await (await caches.open(COVERS)).match(request)
  if (stored) return stored
  try {
    return await fetch(request)
  } catch {
    return new Response(null, { status: 504 })
  }
}

const THUMB = /^\/foto\/\d+\/thumb$/

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (request.mode === 'navigate') event.respondWith(navigate(request))
  else if (READER.test(url.pathname)) return
  else if (STATIC.test(url.pathname)) event.respondWith(staticFile(request))
  else if (THUMB.test(url.pathname)) event.respondWith(coverThumb(request))
})
