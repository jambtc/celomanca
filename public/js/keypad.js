// Keypad: instant "ce l'ho / manca" from the list embedded in the page.
// Without this script the form still works: the server answers the GET request.
document.documentElement.classList.remove('no-js')

const form = document.querySelector('form[data-lookup]')
if (form) {
  const data = JSON.parse(document.getElementById(form.dataset.lookup).textContent)
  const answer = document.getElementById(form.dataset.answer)
  const input = form.querySelector('input[name="n"]')

  const parse = (value) => {
    const match = /^\s*(\d{1,5})\s*([a-zA-Z]{1,10})?\s*$/.exec(value)
    return match ? { number: Number(match[1]), suffix: (match[2] || '').toLowerCase() } : null
  }
  const urlKey = (key) => (key.suffix ? `${key.number}-${key.suffix}` : String(key.number))
  const display = (key) => (key.suffix ? `${key.number} ${key.suffix}` : String(key.number))
  const STATES = { o: 'owned', m: 'missing', k: 'skipped' }

  const resolve = (key) => {
    const entry = data.entries[urlKey(key)]
    if (entry) return { state: STATES[entry.s], versions: entry.v, note: null }
    let note = null
    if (!key.suffix && key.number < data.start) note = data.text.beforeStart
    else if (!key.suffix && (data.last === null || key.number > data.last)) note = data.last === null ? data.text.noLast : data.text.beyondLast.replace('{n}', data.last)
    return { state: 'missing', versions: [], note }
  }

  const el = (tag, className, text) => {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text !== undefined) node.textContent = text
    return node
  }

  const show = () => {
    const key = parse(input.value)
    answer.replaceChildren()
    answer.className = 'answer'
    if (!key) {
      answer.append(el('p', 'answer-empty', data.text.invalid))
      return
    }
    const result = resolve(key)
    answer.className = `answer answer-${result.state} answer-new`
    answer.append(el('span', 'answer-word', data.text[result.state]))
    const meta = data.text.number.replace('{number}', display(key)) + (result.versions.length ? ` · ${result.versions.join(', ')}` : '')
    answer.append(el('p', 'answer-meta', meta))
    if (result.note) answer.append(el('p', 'answer-note', result.note))
    if (data.actionBase && result.state !== 'skipped') {
      const action = el('form')
      action.method = 'post'
      action.action = `${data.actionBase}${urlKey(key)}/versioni`
      const from = el('input')
      from.type = 'hidden'
      from.name = 'from'
      from.value = 'edicola'
      const owned = result.state === 'owned'
      const button = el('button', `btn btn-big${owned ? '' : ' btn-primary'}`)
      button.type = 'submit'
      button.append(el('i', `ti ${owned ? 'ti-copy-plus' : 'ti-check'}`), document.createTextNode(owned ? data.text.another : data.text.bought))
      button.firstChild.setAttribute('aria-hidden', 'true')
      action.append(from, button)
      answer.append(action)
    }
    // On a short phone screen the answer may sit above the visible part.
    answer.scrollIntoView({ block: 'nearest' })
    // Remove the class so the next answer animates again.
    setTimeout(() => answer.classList.remove('answer-new'), 260)
  }

  form.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-key]')
    if (!button) return
    const key = button.dataset.key
    if (key === 'back') input.value = input.value.replace(/\s*[a-z]+$|.$/i, '')
    else if (key === 'bis') input.value = /bis$/i.test(input.value) ? input.value.replace(/\s*bis$/i, '') : `${input.value.trim()} bis`
    else input.value = `${input.value.replace(/\s*bis$/i, '')}${key}${/bis$/i.test(input.value) ? ' bis' : ''}`
    if (input.value.replace(/\D/g, '').length > 5) input.value = input.value.slice(0, -1)
  })

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    show()
    const url = new URL(window.location.href)
    url.searchParams.set('n', input.value.trim())
    history.replaceState(null, '', url)
  })
}
