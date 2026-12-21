// Cover photos that could not be sent (no network), kept on this phone until the network is back.
// Already cropped and reduced: only what the server would receive. They live in IndexedDB (the
// purchases queue in localStorage is too small for images); signing out deletes them.
// Pure helpers first (unit tested), then the storage.

const DB = 'celomanca-photos'
const STORE = 'photos'
export const MAX_QUEUED = 10

const VERSION_URL = /^\/serie\/\d+\/numeri\/[0-9a-z-]{1,16}\/versioni\/\d+\/foto$/
const REF = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
export const PURCHASE_PHOTO_URL = '/edicola/acquisti/foto'

/**
 * Where a queued photo goes: the photo address of its version, or the photo of a purchase made
 * offline (found by the purchase reference). Null for anything else, which is never sent.
 */
export function targetOf(item) {
  if (item?.kind === 'version' && typeof item.url === 'string' && VERSION_URL.test(item.url)) return item.url
  if (item?.kind === 'purchase' && typeof item.ref === 'string' && REF.test(item.ref) && Number.isInteger(item.series) && typeof item.key === 'string') return PURCHASE_PHOTO_URL
  return null
}

/** One photo per version or per purchase: a newer one replaces the one still waiting. */
export const photoId = (item) => (item.kind === 'purchase' ? `p:${item.ref}` : `v:${item.url}`)

/**
 * What a server answer means for a queued photo: sent; stop and keep it for later (signed out,
 * too many requests, server trouble); or drop it (refused, or its version is gone).
 */
export function outcome(status) {
  if (status >= 200 && status < 300) return 'sent'
  if (status === 401 || status === 403 || status === 408 || status === 429 || status >= 500) return 'stop'
  return 'drop'
}

/** The form the server reads: the two images, title and price only when written. */
export function photoForm(photo, extra = {}) {
  const form = new FormData()
  for (const [name, value] of Object.entries(extra)) form.append(name, String(value))
  const type = photo.extension === 'webp' ? 'image/webp' : 'image/jpeg'
  for (const size of ['cover', 'thumb']) {
    const value = photo[size]
    form.append(size, value instanceof Blob ? value : new Blob([value], { type }), `${size}.${photo.extension}`)
  }
  if (photo.title) form.append('title', photo.title)
  if (photo.price) form.append('price', photo.price)
  return form
}

// ---------- storage ----------

const available = () => typeof indexedDB !== 'undefined'

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/** One transaction; `work` gets the store and a function to set the result. */
async function transaction(mode, work) {
  const db = await openDb()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      let result
      tx.oncomplete = () => resolve(result)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
      work(tx.objectStore(STORE), (value) => {
        result = value
      })
    })
  } finally {
    db.close()
  }
}

/**
 * Keeps a photo for later: 'queued', 'full' (MAX_QUEUED already waiting) or 'failed' (no storage).
 * Images are stored as bytes: older Safari versions lose Blobs kept in IndexedDB.
 */
export async function queuePhoto(photo) {
  if (!available() || !targetOf(photo)) return 'failed'
  try {
    const item = { ...photo, user: photo.user ?? null, id: photoId(photo), at: Date.now(), cover: await photo.cover.arrayBuffer(), thumb: await photo.thumb.arrayBuffer() }
    return await transaction('readwrite', (store, done) => {
      const known = store.getAllKeys()
      known.onsuccess = () => {
        const replacing = known.result.includes(item.id)
        if (!replacing && known.result.length >= MAX_QUEUED) return done('full')
        store.put(item)
        done('queued')
      }
    })
  } catch {
    return 'failed'
  }
}

export async function queuedPhotos() {
  if (!available()) return []
  try {
    return await transaction('readonly', (store, done) => {
      const all = store.getAll()
      all.onsuccess = () => done(all.result)
    })
  } catch {
    return []
  }
}

/** Photos waiting for this account (a photo saved before the copy existed counts too). */
export async function countPhotos(user) {
  return (await queuedPhotos()).filter((item) => item.user === null || user === null || item.user === user).length
}

async function forget(id) {
  await transaction('readwrite', (store) => {
    store.delete(id)
  })
}

/** Signing out or another account on this phone: nothing of the old one stays. */
export function clearPhotos() {
  if (!available()) return
  try {
    indexedDB.deleteDatabase(DB)
  } catch {
    // Nothing stored.
  }
}

let flushing = null

/**
 * Sends the photos one at a time, after their purchases (`waiting`: references still in the purchases
 * queue). Photos of another account are dropped; a network failure or an expired session stops and
 * keeps the rest. Answers how many were sent.
 */
export function flushPhotos(user, waiting = new Set()) {
  flushing ??= (async () => {
    let sent = 0
    for (const item of await queuedPhotos()) {
      const url = targetOf(item)
      if (!url || (item.user !== null && user !== null && item.user !== user)) {
        await forget(item.id)
        continue
      }
      if (item.kind === 'purchase' && waiting.has(item.ref)) continue
      const extra = item.kind === 'purchase' ? { series: item.series, key: item.key, ref: item.ref } : {}
      let response
      try {
        response = await fetch(url, { method: 'POST', body: photoForm(item, extra), headers: { Accept: 'application/json' }, credentials: 'same-origin' })
      } catch {
        break
      }
      const result = outcome(response.status)
      if (result === 'stop') break
      await forget(item.id)
      if (result === 'sent') sent++
    }
    return sent
  })()
    .catch(() => 0)
    .finally(() => {
      flushing = null
    })
  return flushing
}
