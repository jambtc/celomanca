// The newsstand without network: series, keypad and answer from the copy kept on this phone.
// "L'ho comprato" joins the queue in sync.js and is sent when the network is back; its cover photo
// can be taken here too and waits on the phone (photo-queue.js) until that purchase has arrived.
import { actionButton, bindKeys, displayKey, fill, icon, nextToBuy, parseKey, showAnswer, showMissing, urlKey, withQueued } from './core.js'
import { startPhoto } from './photo.js'
import { countPhotos, photoId, queuedPhotos, queuePhoto } from './photo-queue.js'
import { enqueue, flushAll, loadData, loadQueue, refresh } from './sync.js'

document.documentElement.classList.remove('no-js')

const MISSING_SHOWN = 6
const text = JSON.parse(document.getElementById('offline-text').textContent)
const $ = (id) => document.getElementById(id)
const status = $('offline-status')
const empty = $('offline-empty')
const pick = $('offline-pick')
const list = $('offline-series')
const lookup = $('offline-lookup')
const answer = $('lookup-answer')
const row = $('missing-row')
const form = lookup.querySelector('form.lookup')
const input = form.querySelector('input[name="n"]')
const tag = form.querySelector('.series-tag')
const back = $('offline-back')
const photoSection = $('offline-photo')
const photoSubject = $('offline-photo-subject')
const photoBack = $('offline-photo-back')
const photoData = JSON.parse($('photo-data').textContent)
const locale = document.documentElement.lang || 'it'

let data = null
let current = null
// The purchase whose photo is being taken, and the number to show again afterwards.
let photoFor = null

const view = () => withQueued(current, loadQueue())

function showStatus() {
  const lines = []
  const at = new Date(data.at)
  lines.push(
    fill(text.dataFrom, {
      day: at.toLocaleDateString(locale, { day: 'numeric', month: 'long' }),
      time: at.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
    }),
  )
  const waiting = loadQueue().length
  if (waiting === 1) lines.push(text.pendingOne)
  else if (waiting > 1) lines.push(fill(text.pendingMany, { n: waiting }))
  const span = status.querySelector('span')
  span.textContent = lines.join(' ')
  status.hidden = false
  countPhotos(data.user).then((photos) => {
    if (photos === 0) return
    span.textContent = [...lines, photos === 1 ? text.photoPendingOne : fill(text.photoPendingMany, { n: photos })].join(' ')
  })
}

/** The last purchase of this number still waiting on the phone: its photo can be taken. */
function queuedPurchase(key) {
  const wanted = urlKey(key)
  return loadQueue().filter((item) => item.series === current.id && item.key === wanted).at(-1) ?? null
}

/** The answer for a number, with "Add the photo" while its purchase waits on the phone. */
function answerFor(key) {
  showAnswer(answer, text, view(), key, action)
  const purchase = key ? queuedPurchase(key) : null
  if (!purchase) return
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'btn btn-big btn-primary'
  const label = document.createTextNode(text.addPhoto)
  button.append(icon('ti-camera'), label)
  button.addEventListener('click', () => openPhoto(purchase, key))
  // The next step after buying it: above "Add version".
  answer.insertBefore(button, answer.querySelector('button'))
  queuedPhotos().then((photos) => {
    if (photos.some((photo) => photo.id === photoId({ kind: 'purchase', ref: purchase.ref }))) label.textContent = text.changePhoto
  })
}

async function sendNow() {
  // The page may be here because the network was slow, not absent: try at once.
  if (!navigator.onLine) return
  const { sent } = await flushAll()
  if (sent > 0 && (await refresh())) {
    data = loadData()
    current = data.series.find((series) => series.id === current.id) ?? current
  }
  showStatus()
}

function action(key, state) {
  const button = actionButton(text, state)
  button.type = 'button'
  button.addEventListener('click', async () => {
    if (!enqueue(data.user, current.id, urlKey(key))) return
    answerFor(key)
    showMissing(row, text, view(), MISSING_SHOWN)
    input.placeholder = String(nextToBuy(view()))
    showStatus()
    await sendNow()
  })
  return button
}

function openPhoto(purchase, key) {
  photoFor = { purchase, key }
  lookup.hidden = true
  photoSection.hidden = false
  photoSubject.textContent = fill(text.photoSubject, { series: current.name, number: displayKey(key) })
  editor.reset({ title: '', price: '' })
  window.scrollTo(0, 0)
}

function closePhoto() {
  if (!photoFor) return
  const { key } = photoFor
  photoFor = null
  editor.reset()
  photoSection.hidden = true
  lookup.hidden = false
  answerFor(key)
  showStatus()
}

async function keepPhoto(photo, say) {
  const { purchase } = photoFor
  const result = await queuePhoto({ kind: 'purchase', user: data.user, series: purchase.series, key: purchase.key, ref: purchase.ref, ...photo })
  if (result !== 'queued') return say(result === 'full' ? photoData.text.queueFull : photoData.text.failed, true)
  closePhoto()
  await sendNow()
}

const editor = startPhoto({ data: photoData, send: keepPhoto })

function openSeries(series, value) {
  current = series
  pick.hidden = true
  lookup.hidden = false
  back.hidden = data.series.length < 2
  tag.textContent = series.name
  document.title = document.title.replace(/^[^·]+/, `${series.name} `)
  showMissing(row, text, view(), MISSING_SHOWN)
  input.placeholder = String(nextToBuy(view()))
  input.value = value
  const key = parseKey(value)
  if (key) answerFor(key)
}

function showPicker() {
  current = null
  lookup.hidden = true
  pick.hidden = false
  list.replaceChildren()
  if (data.series.length === 0) {
    const note = document.createElement('p')
    note.textContent = text.noFollowed
    list.append(note)
    return
  }
  for (const series of data.series) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'btn btn-big btn-block'
    button.textContent = series.name
    button.addEventListener('click', () => {
      history.replaceState(null, '', `/edicola/${series.id}`)
      openSeries(series, '')
    })
    list.append(button)
  }
}

function start() {
  data = loadData()
  if (!data) return
  empty.hidden = true
  showStatus()
  // Served in place of /edicola/12?n=481: open that series and that number.
  const match = /^\/edicola\/(\d+)$/.exec(window.location.pathname)
  const wanted = match ? data.series.find((series) => series.id === Number(match[1])) : null
  const series = wanted ?? (data.series.length === 1 ? data.series[0] : null)
  if (series) openSeries(series, new URLSearchParams(window.location.search).get('n') ?? '')
  else showPicker()
}

bindKeys(form, input)
form.addEventListener('submit', (event) => {
  event.preventDefault()
  if (!current) return
  answerFor(parseKey(input.value))
  history.replaceState(null, '', `/edicola/${current.id}?n=${encodeURIComponent(input.value.trim())}`)
})
back.addEventListener('click', (event) => {
  event.preventDefault()
  history.replaceState(null, '', '/edicola')
  showPicker()
})
photoBack.addEventListener('click', (event) => {
  event.preventDefault()
  closePhoto()
})

start()
