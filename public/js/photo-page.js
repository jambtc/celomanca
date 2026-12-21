// The photo page of one version: the prepared cover is sent at once; without network it waits on
// this phone (photo-queue.js) and leaves by itself when the network is back.

import { startPhoto } from './photo.js'
import { photoForm, queuePhoto } from './photo-queue.js'
import { loadData } from './sync.js'

const data = JSON.parse(document.getElementById('photo-data').textContent)
const text = data.text

async function keep(photo, say) {
  const result = await queuePhoto({ kind: 'version', url: data.action, user: loadData()?.user ?? null, ...photo })
  if (result === 'queued') {
    editor.reset()
    say(text.queuedPhoto)
  } else say(result === 'full' ? text.queueFull : text.failed, true)
}

async function send(photo, say) {
  if (!navigator.onLine) return keep(photo, say)
  say(text.sending)
  let response
  try {
    response = await fetch(data.action, { method: 'POST', body: photoForm(photo), headers: { Accept: 'application/json' }, credentials: 'same-origin' })
  } catch {
    // The network went away while sending.
    return keep(photo, say)
  }
  if (response.status === 401) return say(text.signedOut, true)
  if (response.status === 400) return say(text.badFields, true)
  const result = response.ok ? await response.json().catch(() => null) : null
  if (!result || typeof result.redirect !== 'string' || !result.redirect.startsWith('/')) return say(text.failed, true)
  window.location.assign(result.redirect)
}

const editor = startPhoto({ data, send })
