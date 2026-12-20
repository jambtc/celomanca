// Keypad: instant "ce l'ho / manca" from the list embedded in the page.
// Without this script the form still works: the server answers the GET request.
import { actionButton, bindKeys, el, parseKey, showAnswer, urlKey } from './core.js'

document.documentElement.classList.remove('no-js')

const form = document.querySelector('form[data-lookup]')
if (form) {
  const data = JSON.parse(document.getElementById(form.dataset.lookup).textContent)
  const answer = document.getElementById(form.dataset.answer)
  const input = form.querySelector('input[name="n"]')

  // "L'ho comprato" / "Aggiungi versione" post to the server (signed-in page); none on the demo.
  const action = (key, state) => {
    if (!data.actionBase) return null
    const post = el('form')
    post.method = 'post'
    post.action = `${data.actionBase}${urlKey(key)}/versioni`
    const from = el('input')
    from.type = 'hidden'
    from.name = 'from'
    from.value = 'edicola'
    const button = actionButton(data.text, state)
    button.type = 'submit'
    post.append(from, button)
    return post
  }

  bindKeys(form, input)
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    showAnswer(answer, data.text, data, parseKey(input.value), action)
    const url = new URL(window.location.href)
    url.searchParams.set('n', input.value.trim())
    history.replaceState(null, '', url)
  })
}
