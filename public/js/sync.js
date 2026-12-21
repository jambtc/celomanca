// Offline newsstand, phone side: registers the service worker, keeps a copy of the followed series
// and queues the purchases made without network, sending them when it is back.
// The copy lives in localStorage on this phone only; signing out removes it (here and with the
// Clear-Site-Data header sent by the server). Cover photos saved without network wait in
// photo-queue.js and leave after the purchases.

import { clearPhotos, flushPhotos } from './photo-queue.js'

const DATA = 'celomanca:newsstand:v1'
const QUEUE = 'celomanca:queue:v1'
// Same name as in sw.js.
const COVERS = 'celomanca-covers'
const signedIn = () => document.body?.dataset.signedIn === '1'

function read(name) {
  try {
    return JSON.parse(localStorage.getItem(name))
  } catch {
    return null
  }
}

function write(name, value) {
  try {
    localStorage.setItem(name, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function loadData() {
  const data = read(DATA)
  return data && data.format === 1 && Array.isArray(data.series) ? data : null
}

/** Purchases still to send, only those of the account the copy belongs to. */
export function loadQueue() {
  const queue = read(QUEUE)
  const data = loadData()
  return Array.isArray(queue) ? queue.filter((item) => !data || item.user === data.user) : []
}

export function clearLocal() {
  try {
    localStorage.removeItem(DATA)
    localStorage.removeItem(QUEUE)
  } catch {
    // Storage unavailable: nothing to clear.
  }
  clearPhotos()
}

function localDay() {
  const now = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** "L'ho comprato" without network: dated today, sent later. The purchase, or null if the phone cannot store it. */
export function enqueue(user, series, key) {
  const queue = read(QUEUE)
  const item = { ref: crypto.randomUUID(), user, series, key, on: localDay() }
  return write(QUEUE, [...(Array.isArray(queue) ? queue : []), item]) ? item : null
}

/** Purchases first (a photo of an offline purchase needs it on the server), then the photos. */
export async function flushAll() {
  const sent = await flush()
  const photos = await flushPhotos(loadData()?.user ?? null, new Set(loadQueue().map((item) => item.ref)))
  return { sent, photos }
}

let flushing = null

/**
 * Sends the queue one purchase at a time. A sent or refused purchase leaves the queue; a network
 * failure or an expired session stops and keeps the rest for later. The server ignores repeats.
 */
export function flush() {
  flushing ??= (async () => {
    let sent = 0
    for (const item of loadQueue()) {
      let response
      try {
        response = await fetch('/edicola/acquisti', {
          method: 'POST',
          headers: { Accept: 'application/json' },
          body: new URLSearchParams({ series: String(item.series), key: item.key, ref: item.ref, on: item.on }),
          credentials: 'same-origin',
        })
      } catch {
        break
      }
      if (response.status === 401 || response.status === 403 || response.status === 429 || response.status >= 500) break
      const rest = (read(QUEUE) || []).filter((queued) => queued.ref !== item.ref)
      write(QUEUE, rest)
      if (response.ok) sent++
    }
    return sent
  })().finally(() => {
    flushing = null
  })
  return flushing
}

/** Fresh copy from the server; a copy of another account is replaced together with its queue. */
export async function refresh() {
  let response
  try {
    response = await fetch('/edicola/dati', { headers: { Accept: 'application/json' }, credentials: 'same-origin' })
  } catch {
    return null
  }
  if (!response.ok) return null
  const data = await response.json()
  if (data.format !== 1) return null
  const old = loadData()
  if (old && old.user !== data.user) {
    write(QUEUE, [])
    clearPhotos()
  }
  write(DATA, data)
  keepCovers(data).catch(() => {})
  return data
}

/**
 * Keeps on the phone the thumbnails of the covers in the copy, for the offline answer, and removes
 * those no longer in it (deleted or replaced photos). Stops at the first network failure.
 */
async function keepCovers(data) {
  if (!('caches' in window)) return
  const wanted = new Set()
  for (const series of data.series) {
    for (const entry of Object.values(series.entries)) for (const src of entry.p || []) wanted.add(new URL(src, window.location.origin).href)
  }
  const cache = await caches.open(COVERS)
  for (const request of await cache.keys()) if (!wanted.has(request.url)) await cache.delete(request)
  for (const url of wanted) {
    if (await cache.match(url)) continue
    const response = await fetch(url, { credentials: 'same-origin' })
    if (!response.ok) break
    await cache.put(url, response)
  }
}

async function onSignedInPage() {
  if (!navigator.onLine) return
  const { sent, photos } = await flushAll()
  await refresh()
  // The page was drawn before those purchases and photos arrived: draw it again, once; not over a
  // photo being edited.
  const editing = document.getElementById('photo-edit')?.hidden === false
  if (sent + photos > 0 && !document.getElementById('offline-text') && !editing) window.location.reload()
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {})
}

const msg = new URLSearchParams(window.location.search).get('msg')
if (msg === 'signed_out' || msg === 'account_deleted') clearLocal()

if (signedIn()) {
  onSignedInPage()
  window.addEventListener('online', onSignedInPage)
}

// Signing out: send what is still queued (briefly), then drop the copy before leaving.
document.addEventListener('submit', async (event) => {
  const form = event.target
  if (!(form instanceof HTMLFormElement) || new URL(form.action, window.location.href).pathname !== '/esci' || form.dataset.leaving) return
  event.preventDefault()
  form.dataset.leaving = '1'
  await Promise.race([flushAll(), new Promise((resolve) => setTimeout(resolve, 3000))])
  clearLocal()
  form.submit()
})
