// Series page: shows the photographed covers in place of their numbers, and hides them again.
// The choice is remembered on this device; the thumbnails load only once they are shown.
;(() => {
  const KEY = 'celomanca:covers:v1'
  const button = document.getElementById('covers-toggle')
  const grid = document.getElementById('all-numbers')
  if (!button || !grid) return

  const remembered = () => {
    try {
      return localStorage.getItem(KEY) === '1'
    } catch {
      return false
    }
  }
  const remember = (on) => {
    try {
      if (on) localStorage.setItem(KEY, '1')
      else localStorage.removeItem(KEY)
    } catch {
      // Private browsing or storage full: the choice lasts only for this page.
    }
  }
  const show = (on) => {
    grid.classList.toggle('covers-on', on)
    if (on) {
      for (const img of grid.querySelectorAll('img[data-src]')) {
        img.src = img.dataset.src
        img.removeAttribute('data-src')
      }
    }
    button.setAttribute('aria-pressed', String(on))
  }

  show(remembered())
  button.hidden = false
  button.addEventListener('click', () => {
    const on = !grid.classList.contains('covers-on')
    show(on)
    remember(on)
  })
})()
