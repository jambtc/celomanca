// Browse: one cover at a time. Swiping is the browser's own (scroll snap); this adds the Previous and
// Next buttons, the arrow keys, a tap on a cover at the side, mouse dragging and "go to number"
// without reloading, and keeps the address on the cover in the middle.
;(() => {
  const track = document.getElementById('browse-track')
  const prev = document.getElementById('browse-prev')
  const next = document.getElementById('browse-next')
  if (!track || !prev || !next) return
  const slides = [...track.children]
  if (slides.length === 0) return
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
  let current = -1
  // Opened at a cover (after a mark, "go to number" or a reload): the strip goes there, the page stays
  // at the top. The server says which in data-start; an old address with an anchor still works, and
  // loses the anchor, which Safari would scroll the page down to.
  let startId = track.dataset.start ?? ''
  if (location.hash) {
    startId = location.hash.slice(1)
    history.replaceState(null, '', location.pathname + location.search)
    window.scrollTo(0, 0)
  }

  const centre = (slide) => slide.offsetLeft + slide.offsetWidth / 2
  const nearest = () => {
    const middle = track.scrollLeft + track.clientWidth / 2
    let best = 0
    let distance = Infinity
    slides.forEach((slide, index) => {
      const gap = Math.abs(centre(slide) - middle)
      if (gap < distance) {
        distance = gap
        best = index
      }
    })
    return best
  }

  const mark = (index) => {
    if (index === current) return
    slides[current]?.classList.remove('is-current')
    current = index
    slides[index].classList.add('is-current')
    prev.disabled = index === 0
    next.disabled = index === slides.length - 1
    follow()
  }
  // The address follows the cover (and drops a message already read), so a reload stays here.
  const follow = () => {
    if (document.readyState === 'complete') history.replaceState(null, '', `${location.pathname}?a=${slides[current].id.slice(2)}`)
  }
  if (document.readyState !== 'complete') window.addEventListener('load', follow, { once: true })

  const go = (index, smooth = true) => {
    const target = Math.max(0, Math.min(slides.length - 1, index))
    track.scrollTo({ left: centre(slides[target]) - track.clientWidth / 2, behavior: smooth && !reduce.matches ? 'smooth' : 'auto' })
    mark(target)
  }
  const indexOf = (id) => slides.findIndex((slide) => slide.id === id)

  let ticking = false
  track.addEventListener(
    'scroll',
    () => {
      if (ticking) return
      ticking = true
      requestAnimationFrame(() => {
        ticking = false
        mark(nearest())
      })
    },
    { passive: true },
  )

  prev.addEventListener('click', () => go(current - 1))
  next.addEventListener('click', () => go(current + 1))

  document.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.target.closest?.('input, textarea, select')) return
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (step !== undefined) go(current + step)
    else if (event.key === 'Home' && event.target === track) go(0)
    else if (event.key === 'End' && event.target === track) go(slides.length - 1)
    else return
    event.preventDefault()
  })

  // Mouse dragging; fingers already scroll the strip. A drag never opens the cover it ends on.
  let drag = null
  let dragged = false
  track.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return
    drag = { x: event.clientX, left: track.scrollLeft, moved: false }
  })
  // Covers are links: without this the browser would drag the link instead of the strip.
  track.addEventListener('dragstart', (event) => event.preventDefault())
  window.addEventListener('pointermove', (event) => {
    if (!drag) return
    const dx = event.clientX - drag.x
    if (!drag.moved && Math.abs(dx) > 6) {
      drag.moved = true
      track.classList.add('is-dragging')
    }
    if (drag.moved) track.scrollLeft = drag.left - dx
  })
  window.addEventListener('pointerup', () => {
    if (!drag) return
    dragged = drag.moved
    drag = null
    if (!dragged) return
    track.classList.remove('is-dragging')
    go(nearest())
  })

  // A tap on a cover at the side brings it to the middle instead of opening it.
  track.addEventListener(
    'click',
    (event) => {
      const slide = event.target.closest('.browse-slide')
      if (!slide) return
      const index = slides.indexOf(slide)
      if (dragged || index !== current) {
        event.preventDefault()
        event.stopPropagation()
        if (!dragged) go(index)
      }
      dragged = false
    },
    true,
  )

  for (const link of document.querySelectorAll('[data-browse-to]')) {
    link.addEventListener('click', (event) => {
      const index = indexOf(link.dataset.browseTo)
      if (index < 0) return
      event.preventDefault()
      go(index)
    })
  }

  // "Go to number" on a number of this series: no reload. Anything else goes to the server, which says so.
  const jump = document.getElementById('browse-jump')
  jump?.addEventListener('submit', (event) => {
    const typed = new FormData(jump).get('n')?.toString().toLowerCase().replace(/\s+/g, '') ?? ''
    const index = slides.findIndex((slide) => slide.dataset.key.replace(/\s+/g, '') === typed)
    if (index < 0) return
    event.preventDefault()
    go(index)
  })

  track.classList.add('browse-live')
  prev.hidden = false
  next.hidden = false
  const start = indexOf(startId)
  go(start >= 0 ? start : 0, false)
})()
