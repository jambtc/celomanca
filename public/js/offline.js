// The newsstand without network: series, keypad and answer from the copy kept on this phone.
// "L'ho comprato" joins the queue in sync.js and is sent when the network is back.
import { actionButton, bindKeys, fill, parseKey, showAnswer, showMissing, urlKey, withQueued } from './core.js'
import { enqueue, flush, loadData, loadQueue, refresh } from './sync.js'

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
const locale = document.documentElement.lang || 'it'

let data = null
let current = null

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
  status.querySelector('span').textContent = lines.join(' ')
  status.hidden = false
}

function action(key, state) {
  const button = actionButton(text, state)
  button.type = 'button'
  button.addEventListener('click', async () => {
    if (!enqueue(data.user, current.id, urlKey(key))) return
    showAnswer(answer, text, view(), key, action)
    showMissing(row, text, view(), MISSING_SHOWN)
    showStatus()
    // The page may be here because the network was slow, not absent: try at once.
    if (navigator.onLine && (await flush()) > 0 && (await refresh())) {
      data = loadData()
      current = data.series.find((series) => series.id === current.id) ?? current
      showStatus()
    }
  })
  return button
}

function openSeries(series, value) {
  current = series
  pick.hidden = true
  lookup.hidden = false
  back.hidden = data.series.length < 2
  tag.textContent = series.name
  document.title = document.title.replace(/^[^·]+/, `${series.name} `)
  showMissing(row, text, view(), MISSING_SHOWN)
  input.value = value
  const key = parseKey(value)
  if (key) showAnswer(answer, text, view(), key, action)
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
  showAnswer(answer, text, view(), parseKey(input.value), action)
  history.replaceState(null, '', `/edicola/${current.id}?n=${encodeURIComponent(input.value.trim())}`)
})
back.addEventListener('click', (event) => {
  event.preventDefault()
  history.replaceState(null, '', '/edicola')
  showPicker()
})

start()
