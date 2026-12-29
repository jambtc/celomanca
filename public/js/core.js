// Shared by the keypad (online page) and the offline newsstand: parsing, the answer, the marks.
// Pure functions first (unit tested), then small DOM helpers. Text always goes in via textContent.

const STATES = { o: 'owned', m: 'missing', k: 'skipped' }

/** "481" or "418 bis" typed on the keypad; null when it is not a number. */
export function parseKey(value) {
  const match = /^\s*(\d{1,5})\s*([a-zA-Z]{1,10})?\s*$/.exec(String(value))
  return match ? { number: Number(match[1]), suffix: (match[2] || '').toLowerCase() } : null
}

/** "481" / "418-bis": the key used in URLs and in the entries map. */
export const urlKey = (key) => (key.suffix ? `${key.number}-${key.suffix}` : String(key.number))
export const displayKey = (key) => (key.suffix ? `${key.number} ${key.suffix}` : String(key.number))

export function keyFromUrlKey(value) {
  const match = /^(\d{1,5})(?:-([a-z]{1,10}))?$/.exec(String(value))
  return match ? { number: Number(match[1]), suffix: match[2] || '' } : null
}

export function compareKeys(a, b) {
  return a.number - b.number || (a.suffix < b.suffix ? -1 : a.suffix > b.suffix ? 1 : 0)
}

/**
 * Ce l'ho / manca for one number of a series ({ start, last, entries }). A number the list does not
 * know is missing, with a note when it is past the last one released or before the collection starts.
 */
export function resolve(series, key) {
  const entry = series.entries[urlKey(key)]
  if (entry) return { state: STATES[entry.s], versions: entry.v, photos: entry.p || [], queued: entry.q || 0, note: null }
  let note = null
  if (!key.suffix && key.number < series.start) note = 'before_start'
  else if (!key.suffix && (series.last === null || key.number > series.last)) note = 'beyond_last'
  return { state: 'missing', versions: [], photos: [], queued: 0, note }
}

/** The latest missing numbers, oldest first, and how many come before them. */
export function latestMissing(series, limit) {
  const missing = Object.entries(series.entries)
    .filter(([, entry]) => entry.s === 'm')
    .map(([key]) => keyFromUrlKey(key))
    .filter(Boolean)
    .sort(compareKeys)
  const shown = missing.slice(-limit)
  return { shown, earlier: missing.length - shown.length }
}

/**
 * The number the keypad suggests, as the server computes it: the one after the highest regular number
 * I own, past those marked as not interested. With nothing owned yet, the first of the collection.
 */
export function nextToBuy(series) {
  let next = series.start
  for (const [value, entry] of Object.entries(series.entries)) {
    const key = keyFromUrlKey(value)
    if (key && !key.suffix && entry.s === 'o' && key.number >= next) next = key.number + 1
  }
  while (series.entries[String(next)]?.s === 'k') next++
  return next
}

/**
 * The series as it is after the purchases still waiting to be sent: those numbers are owned, each
 * marked with how many purchases are queued. The stored copy itself is not changed.
 */
export function withQueued(series, queue) {
  const mine = queue.filter((item) => item.series === series.id)
  if (mine.length === 0) return series
  const entries = { ...series.entries }
  let last = series.last
  for (const item of mine) {
    const entry = entries[item.key] || { s: 'm', v: [] }
    const owned = entry.s === 'o'
    entries[item.key] = { s: 'o', v: owned ? entry.v : [], ...(owned && entry.p ? { p: entry.p } : {}), q: (entry.q || 0) + 1 }
    // As on the server: buying a regular number proves it is out.
    const key = keyFromUrlKey(item.key)
    if (key && !key.suffix && key.number >= series.start && (last === null || key.number > last)) last = key.number
  }
  return { ...series, entries, last }
}

/** Text with {name} placeholders filled in. */
export const fill = (text, values) => text.replace(/\{(\w+)\}/g, (match, name) => (name in values ? String(values[name]) : match))

// ---------- DOM ----------

export function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

export function icon(name) {
  const node = el('i', `ti ${name}`)
  node.setAttribute('aria-hidden', 'true')
  return node
}

/** A number with its mark and the state for screen readers, as the server draws it. */
export function numberMark(key, state, label) {
  const node = el('span', `num num-${state}${key.suffix ? ' num-wide' : ''}`, String(key.number))
  if (key.suffix) node.append(el('small', '', key.suffix))
  node.append(el('span', 'visually-hidden', `: ${label}`))
  return node
}

/**
 * Fills the answer section. `action(key, state)` returns the button (or null), so each page decides
 * whether "L'ho comprato" posts a form or joins the queue.
 */
export function showAnswer(answer, text, series, key, action) {
  answer.replaceChildren()
  answer.className = 'answer'
  if (!key) {
    const error = el('p', 'answer-error')
    error.setAttribute('role', 'alert')
    error.append(icon('ti-alert-triangle'), text.invalid)
    answer.append(error)
    return
  }
  const result = resolve(series, key)
  answer.className = `answer answer-${result.state} answer-new`
  answer.append(el('span', 'answer-word', text[result.state]))
  const details = [fill(text.number, { number: displayKey(key) })]
  if (result.versions.length) details.push(result.versions.join(', '))
  if (result.queued) details.push(text.queued)
  answer.append(el('p', 'answer-meta', details.join(' · ')))
  // My covers: next to a different one at the newsstand, I see at once whether that one is missing.
  if (result.photos.length) {
    const covers = el('div', 'answer-covers')
    for (const src of result.photos) {
      const image = el('img')
      image.alt = ''
      image.decoding = 'async'
      image.src = src
      covers.append(image)
    }
    answer.append(covers)
  }
  const note = result.note === 'before_start' ? text.beforeStart : result.note === 'beyond_last' ? (series.last === null ? text.noLast : fill(text.beyondLast, { n: series.last })) : null
  if (note) answer.append(el('p', 'answer-note', note))
  const button = result.state === 'skipped' ? null : action(key, result.state)
  if (button) answer.append(button)
  // On a short phone screen the answer may sit above the visible part.
  answer.scrollIntoView({ block: 'nearest' })
  // Remove the class so the next answer animates again.
  setTimeout(() => answer.classList.remove('answer-new'), 260)
}

/** The main action button of the answer: "L'ho comprato" (filled) or "Aggiungi versione". */
export function actionButton(text, state) {
  const owned = state === 'owned'
  const button = el('button', `btn btn-big${owned ? '' : ' btn-primary'}`)
  button.append(icon(owned ? 'ti-copy-plus' : 'ti-check'), document.createTextNode(owned ? text.another : text.bought))
  return button
}

/** "Still missing" row, the same markup as the server's. */
export function showMissing(row, text, series, limit) {
  row.replaceChildren()
  const { shown, earlier } = latestMissing(series, limit)
  if (shown.length === 0) return
  row.append(el('span', 'missing-label', text.stillMissing))
  for (const key of shown) row.append(numberMark(key, 'missing', text.missing))
  if (earlier > 0) row.append(el('span', 'missing-earlier', fill(text.earlier, { n: earlier })))
}

/** Keypad buttons write into the input: digits, "bis" toggle, backspace, at most five digits. */
export function bindKeys(form, input) {
  form.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-key]')
    if (!button) return
    const key = button.dataset.key
    const bis = /bis$/i.test(input.value)
    if (key === 'back') input.value = input.value.replace(/\s*[a-z]+$|.$/i, '')
    else if (key === 'bis') input.value = bis ? input.value.replace(/\s*bis$/i, '') : `${input.value.trim()} bis`
    else input.value = `${input.value.replace(/\s*bis$/i, '')}${key}${bis ? ' bis' : ''}`
    if (input.value.replace(/\D/g, '').length > 5) input.value = input.value.slice(0, -1)
  })
}
