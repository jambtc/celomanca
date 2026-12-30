import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/index'
import { getSeries } from '../src/services/series'
import { createTestD1 } from './helpers/d1'
import { addSeries, addUser } from './helpers/fixtures'
import { createTestR2, type TestR2 } from './helpers/r2'

const LOCAL = 'https://celomanca.test'
const PASSWORD = 'una password lunga'
let db: D1Database
let env: Record<string, unknown>
let covers: TestR2
const app = createApp()

type Options = { cookie?: string; origin?: string }
const get = (path: string, { cookie }: Options = {}) => app.request(`${LOCAL}${path}`, { headers: cookie ? { Cookie: cookie } : {} }, env)
const post = (path: string, fields: Record<string, string>, { cookie, origin = LOCAL }: Options = {}) =>
  app.request(
    `${LOCAL}${path}`,
    {
      method: 'POST',
      body: new URLSearchParams(fields),
      headers: { Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded', ...(cookie ? { Cookie: cookie } : {}) },
    },
    env,
  )

/** The session cookie set by a response, ready for the Cookie header. */
function sessionCookie(response: Response): string {
  const header = response.headers.get('set-cookie') ?? ''
  const match = /(__Host-cm_session=[^;]+)/.exec(header)
  if (!match) throw new Error(`no session cookie in ${header}`)
  return match[1]!
}

async function signIn(email = 'me@example.com'): Promise<{ id: number; cookie: string }> {
  const id = await addUser(db, email, PASSWORD)
  const response = await post('/accedi', { email, password: PASSWORD, remember: '1' })
  expect(response.status).toBe(303)
  return { id, cookie: sessionCookie(response) }
}

/** Links written to the log by the development mailer. */
function mailedLinks(log: { mock: { calls: unknown[][] } }): string[] {
  return log.mock.calls.flatMap((call) => [...String(call[0]).matchAll(/https:\/\/celomanca\.test\S+/g)].map((m) => m[0]))
}

beforeEach(() => {
  db = createTestD1()
  covers = createTestR2()
  env = { DB: db, COVERS: covers, EMAIL_DEV_LOG: '1' }
})

describe('public pages', () => {
  it('shows the homepage with the demo answered by the server', async () => {
    const page = await get('/?n=482')
    expect(page.status).toBe(200)
    expect(page.headers.get('content-security-policy')).toContain("script-src 'self'")
    const body = await page.text()
    expect(body).toContain('Mi <em>manca?</em>')
    expect(body).toContain('answer answer-missing')
    expect(body).toContain('href="/registrati"')
  })

  it('points search engines to the public address of the indexed pages only', async () => {
    const home = await (await get('/?n=482')).text()
    expect(home).toContain('<link rel="canonical" href="https://celomanca.jamprojects.it/"/>')
    const privacy = await (await get('/privacy')).text()
    expect(privacy).toContain('<link rel="canonical" href="https://celomanca.jamprojects.it/privacy"/>')
    const signIn = await (await get('/accedi')).text()
    expect(signIn).not.toContain('rel="canonical"')
  })

  it('gives the indexed pages Open Graph data and the home a SoftwareApplication description', async () => {
    const home = await (await get('/')).text()
    for (const name of ['og:title', 'og:description', 'og:url', 'og:image']) expect(home).toContain(`property="${name}"`)
    expect(home).toContain('<meta property="og:url" content="https://celomanca.jamprojects.it/"/>')
    const json = home.match(/<script type="application\/ld\+json">(.*?)<\/script>/)
    expect(json).not.toBeNull()
    const data = JSON.parse(json![1]!)
    expect(data['@type']).toBe('SoftwareApplication')
    expect(data.url).toBe('https://celomanca.jamprojects.it/')
    const description = home.match(/<meta name="description" content="([^"]*)"/)![1]!
    expect(data.description).toBe(description.replace(/&#39;/g, "'"))
    const privacy = await (await get('/privacy')).text()
    expect(privacy).toContain('<meta property="og:url" content="https://celomanca.jamprojects.it/privacy"/>')
    expect(privacy).not.toContain('application/ld+json')
    const signIn = await (await get('/accedi')).text()
    expect(signIn).not.toContain('property="og:')
  })

  it('lists the versions of an owned demo issue', async () => {
    const body = await (await get('/?n=481')).text()
    expect(body).toContain('answer answer-owned')
    expect(body).toContain('Copertina A, Copertina C')
  })

  it('keeps the embedded data inert inside its script element', async () => {
    const body = await (await get('/')).text()
    const json = /<script type="application\/json" id="lookup-data">([^<]*)<\/script>/.exec(body)
    expect(json).not.toBeNull()
    expect(JSON.parse(json![1]!).entries['481'].s).toBe('o')
  })

  it('marks missing privacy details instead of inventing them', async () => {
    expect(await (await get('/privacy')).text()).toContain('da completare')
    env.PRIVACY_CONTROLLER = 'Mario Rossi'
    env.PRIVACY_CONTACT = 'privacy@example.com'
    const page = await (await get('/privacy')).text()
    expect(page).toContain('Mario Rossi')
    expect(page).toContain('href="mailto:privacy@example.com"')
    expect(page).toContain('Brevo')
  })

  it('says what to type when the demo keypad is sent without a readable number', async () => {
    for (const path of ['/?n=', '/?n=abc']) {
      const body = await (await get(path)).text()
      expect(body).toContain('class="answer-error" role="alert"')
      expect(body).toContain('Scrivi un numero, per esempio 481 o 418 bis.')
    }
    const first = await (await get('/')).text()
    expect(first).not.toContain('answer-error')
    expect(first).toContain('answer-empty')
  })

  it('keeps example digits out of the marks legend', async () => {
    const legend = /<div class="legend"[^]*?<\/div>/.exec(await (await get('/')).text())?.[0] ?? ''
    const samples = [...legend.matchAll(/<span class="num num-(\w+)">([^<]*)<\/span>/g)].map((match) => match[2])
    expect(samples).toHaveLength(3)
    for (const sample of samples) expect(sample).not.toMatch(/\d/)
  })

  it('answers 404 with the notebook page', async () => {
    const response = await get('/nothing')
    expect(response.status).toBe(404)
    expect(await response.text()).toContain('non è nel quaderno')
  })
})

describe('signup and email confirmation', () => {
  it('signs up, confirms the email and opens the collection', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const response = await post('/registrati', { email: 'New@Example.com', password: PASSWORD, privacy: '1' })
    expect(response.status).toBe(200)
    expect(await response.text()).toContain('Controlla la tua email')
    const [link] = mailedLinks(log)
    log.mockRestore()
    expect(link).toMatch(/\/email\/conferma\?token=[\w-]{43}$/)

    // Not signed in before the confirmation.
    expect((await post('/accedi', { email: 'new@example.com', password: PASSWORD })).status).toBe(403)

    const page = await get(link!.replace(LOCAL, ''))
    expect(await page.text()).toContain('Conferma e inizia')
    const token = new URL(link!).searchParams.get('token')!
    const confirmed = await post('/email/conferma', { token })
    expect(confirmed.headers.get('location')).toBe('/collezione?msg=welcome')
    const collection = await get('/collezione', { cookie: sessionCookie(confirmed) })
    expect(collection.status).toBe(200)
    expect(await collection.text()).toContain('Una pagina bianca')
    // The link works once.
    expect((await post('/email/conferma', { token })).status).toBe(400)
  })

  it('answers the same for an email that already has an account', async () => {
    await addUser(db, 'me@example.com')
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const response = await post('/registrati', { email: 'me@example.com', password: PASSWORD, privacy: '1' })
    const mails = log.mock.calls.map((call) => String(call[0]))
    log.mockRestore()
    expect(response.status).toBe(200)
    expect(await response.text()).toContain('Controlla la tua email')
    expect(mails.join('\n')).toContain('/password/dimenticata')
    expect(mails.join('\n')).not.toContain('token=')
  })

  it('needs the privacy box and a long enough password', async () => {
    expect(await (await post('/registrati', { email: 'a@example.com', password: PASSWORD })).text()).toContain('informativa privacy')
    expect(await (await post('/registrati', { email: 'a@example.com', password: 'corta', privacy: '1' })).text()).toContain('almeno 10 caratteri')
  })

  it('refuses to sign up when no email can be sent', async () => {
    env.EMAIL_DEV_LOG = undefined
    expect((await post('/registrati', { email: 'a@example.com', password: PASSWORD, privacy: '1' })).status).toBe(503)
    expect(await db.prepare('SELECT COUNT(*) AS n FROM user').first<{ n: number }>()).toEqual({ n: 0 })
  })

  it('answers "emails unavailable" when the provider refuses, for new and known addresses alike', async () => {
    env.EMAIL_DEV_LOG = undefined
    env.BREVO_API_KEY = 'test-key'
    env.MAIL_FROM = 'no-reply@example.com'
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"code":"unauthorized"}', { status: 401 })))
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      for (const attempt of [1, 2]) {
        const response = await post('/registrati', { email: 'a@example.com', password: PASSWORD, privacy: '1' })
        expect(response.status, `attempt ${attempt}`).toBe(503)
        expect(await response.text()).toContain('Al momento non riusciamo a inviare email')
      }
      expect(String(error.mock.calls[0]?.[1])).toContain('401')
    } finally {
      vi.unstubAllGlobals()
      error.mockRestore()
    }
  })

  it('stops after too many attempts', async () => {
    env.SIGNUP_RATE_LIMITER = { limit: async () => ({ success: false }) }
    expect((await post('/registrati', { email: 'a@example.com', password: PASSWORD, privacy: '1' })).status).toBe(429)
  })
})

describe('sign in and out', () => {
  it('gives the same answer for an unknown email and a wrong password', async () => {
    await addUser(db, 'me@example.com', PASSWORD)
    const unknown = await post('/accedi', { email: 'nobody@example.com', password: PASSWORD })
    const wrong = await post('/accedi', { email: 'me@example.com', password: 'sbagliata sbagliata' })
    expect(unknown.status).toBe(400)
    expect(wrong.status).toBe(400)
    expect(await unknown.text()).toContain('Email o password sbagliate.')
    expect(await wrong.text()).toContain('Email o password sbagliate.')
    expect(unknown.headers.get('set-cookie')).toBeNull()
  })

  it('sets a secure, http-only session cookie', async () => {
    await addUser(db, 'me@example.com', PASSWORD)
    const response = await post('/accedi', { email: 'ME@example.com', password: PASSWORD, remember: '1' })
    expect(response.headers.get('location')).toBe('/collezione')
    const cookie = response.headers.get('set-cookie')!
    expect(cookie).toMatch(/^__Host-cm_session=[\w-]{43};/)
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('Secure')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain('Path=/')
  })

  it('stops after too many attempts', async () => {
    await addUser(db, 'me@example.com', PASSWORD)
    env.LOGIN_RATE_LIMITER = { limit: async () => ({ success: false }) }
    expect((await post('/accedi', { email: 'me@example.com', password: PASSWORD })).status).toBe(429)
  })

  it('sends visitors of private pages to the sign-in page', async () => {
    for (const path of ['/collezione', '/edicola', '/edicola/1', '/serie/1', '/account', '/account/esporta.csv']) {
      const response = await get(path)
      expect(response.status, path).toBe(303)
      expect(response.headers.get('location'), path).toBe('/accedi')
    }
  })

  it('signs out and the old cookie stops working', async () => {
    const { cookie } = await signIn()
    expect((await post('/esci', {}, { cookie })).headers.get('location')).toBe('/?msg=signed_out')
    expect((await get('/collezione', { cookie })).status).toBe(303)
  })

  it('sends a signed-in user from the sign-in page to the collection', async () => {
    const { cookie } = await signIn()
    expect((await get('/accedi', { cookie })).headers.get('location')).toBe('/collezione')
  })
})

describe('password reset', () => {
  it('sends a link that sets a new password once and closes the old sessions', async () => {
    const { cookie } = await signIn()
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    expect(await (await post('/password/dimenticata', { email: 'me@example.com' })).text()).toContain('Controlla la tua email')
    const [link] = mailedLinks(log)
    log.mockRestore()
    expect(link).toMatch(/\/password\/nuova\?token=[\w-]{43}$/)
    const token = new URL(link!).searchParams.get('token')!

    expect(await (await get(`/password/nuova?token=${token}`)).text()).toContain('Salva la nuova password')
    expect((await post('/password/nuova', { token, password: 'corta' })).status).toBe(400)
    expect((await post('/password/nuova', { token, password: 'nuova password lunga' })).headers.get('location')).toBe('/accedi?msg=password_reset')
    expect((await post('/password/nuova', { token, password: 'altra password lunga' })).status).toBe(400)

    expect((await get('/collezione', { cookie })).status).toBe(303)
    expect((await post('/accedi', { email: 'me@example.com', password: 'nuova password lunga' })).status).toBe(303)
  })

  it('answers the same for an unknown email and sends nothing', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const response = await post('/password/dimenticata', { email: 'nobody@example.com' })
    const sent = log.mock.calls.length
    log.mockRestore()
    expect(await response.text()).toContain('Controlla la tua email')
    expect(sent).toBe(0)
  })
})

describe('collection', () => {
  it('creates a series from the form and shows it', async () => {
    const { cookie } = await signIn()
    const created = await post('/serie', { name: 'Dylan Dog', publisher: 'Sergio Bonelli Editore', frequency: 'monthly', releaseDay: '31', startNumber: '1', lastReleasedNumber: '3' }, { cookie })
    expect(created.status).toBe(303)
    const location = created.headers.get('location')!
    expect(location).toMatch(/^\/serie\/\d+\?msg=created$/)
    const page = await get(location, { cookie })
    expect(page.status).toBe(200)
    expect(page.headers.get('cache-control')).toBe('no-store')
    const body = await page.text()
    expect(body).toContain('Serie creata.')
    expect(body).toContain('Mancano: 3')
  })

  it('offers a yearly series in the form and keeps it', async () => {
    const { cookie } = await signIn()
    const form = await (await get('/serie/nuova', { cookie })).text()
    expect(form).toMatch(/<option value="annual"[^>]*>Annuale<\/option>/)
    const created = await post('/serie', { name: 'Dylan Dog Speciale', frequency: 'annual', startNumber: '1', lastReleasedNumber: '2' }, { cookie })
    expect(created.status).toBe(303)
    const location = created.headers.get('location')!
    const page = await (await get(location, { cookie })).text()
    expect(page).toContain('Annuale')
    const edit = await (await get(location.replace(/\?.*$/, '/modifica'), { cookie })).text()
    expect(edit).toMatch(/<option value="annual" selected[^>]*>Annuale<\/option>/)
  })

  it('applies a bulk list and reports the counts', async () => {
    const { id: userId, cookie } = await signIn()
    const id = await addSeries(db, { lastReleasedNumber: 5 }, userId)
    const response = await post(`/serie/${id}/numeri`, { numbers: '1-3, 418 bis', action: 'owned' }, { cookie })
    expect(response.headers.get('location')).toBe(`/serie/${id}?n=4&u=0&msg=bulk`)
    const body = await (await get(`/serie/${id}`, { cookie })).text()
    expect(body).toContain('Ce l&#39;ho: 4')
    expect(body).toContain(`href="/serie/${id}/numeri/418-bis"`)
  })

  it('sends a wrong list back with a fixed message, not the input', async () => {
    const { id: userId, cookie } = await signIn()
    const id = await addSeries(db, {}, userId)
    const response = await post(`/serie/${id}/numeri`, { numbers: '<script>alert(1)</script>', action: 'owned' }, { cookie })
    expect(response.headers.get('location')).toBe(`/serie/${id}/segna?msg=numbers`)
    const form = await (await get(`/serie/${id}/segna?msg=numbers`, { cookie })).text()
    expect(form).toContain(`action="/serie/${id}/numeri"`)
    expect(form).toContain('class="notice notice-error"')
    // The series page links to the form instead of holding it.
    const series = await (await get(`/serie/${id}`, { cookie })).text()
    expect(series).toContain(`href="/serie/${id}/segna"`)
    expect(series).not.toContain('name="numbers"')
  })

  it('escapes stored text', async () => {
    const { id: userId, cookie } = await signIn()
    const id = await addSeries(db, { name: '<b>Dylan</b>' }, userId)
    const body = await (await get(`/serie/${id}`, { cookie })).text()
    expect(body).not.toContain('<b>Dylan</b>')
    expect(body).toContain('&lt;b&gt;Dylan&lt;/b&gt;')
  })

  it('adds versions on the issue page', async () => {
    const { id: userId, cookie } = await signIn()
    const id = await addSeries(db, {}, userId)
    const added = await post(`/serie/${id}/numeri/481/versioni`, { label: 'Copertina A', price: '4,90' }, { cookie })
    expect(added.headers.get('location')).toBe(`/serie/${id}/numeri/481?msg=version_added`)
    await post(`/serie/${id}/numeri/481/versioni`, { label: 'Copertina C' }, { cookie })
    const body = await (await get(`/serie/${id}/numeri/481`, { cookie })).text()
    expect(body).toContain('Copertina A')
    expect(body).toContain('Copertina C')
    expect(body).toContain('Altra versione')
    // Details show the price paid for the first version; the next issue starts from it.
    expect(body).toMatch(/id="price"[^>]*value="4,90"/)
    expect(body).toContain('Aggiungi versione')
    // Another version comes last, after the details.
    expect(body.indexOf('id="add-title"')).toBeGreaterThan(body.indexOf('id="details-title"'))
    const fresh = await (await get(`/serie/${id}/numeri/482`, { cookie })).text()
    expect(fresh).toMatch(/id="price"[^>]*value="4,90"/)
  })

  it('saves title, cover price and purchase date together in the details', async () => {
    const { id: userId, cookie } = await signIn()
    const id = await addSeries(db, {}, userId)
    await post(`/serie/${id}/numeri/481/versioni`, { label: 'Copertina A', price: '4,90' }, { cookie })
    const version = await db.prepare('SELECT id FROM issue_version').first<{ id: number }>()
    const saved = await post(`/serie/${id}/numeri/481`, { title: 'Il pianeta dei morti', version: String(version!.id), price: '5,80', purchasedOn: '2026-12-18' }, { cookie })
    expect(saved.headers.get('location')).toBe(`/serie/${id}/numeri/481?msg=saved`)
    expect(await db.prepare('SELECT purchased_on, price_cents FROM issue_version').first()).toEqual({ purchased_on: '2026-12-18', price_cents: 580 })
    expect(await db.prepare('SELECT title FROM issue').first()).toEqual({ title: 'Il pianeta dei morti' })

    // Empty fields clear them; a version of another issue is not reachable from here.
    await post(`/serie/${id}/numeri/481`, { version: String(version!.id), price: '', purchasedOn: '' }, { cookie })
    expect(await db.prepare('SELECT purchased_on, price_cents FROM issue_version').first()).toEqual({ purchased_on: null, price_cents: null })
    expect((await post(`/serie/${id}/numeri/482`, { version: String(version!.id), price: '1,00' }, { cookie })).status).toBe(404)
  })

  it('deletes a series only with its exact name', async () => {
    const { id: userId, cookie } = await signIn()
    const id = await addSeries(db, { name: 'Dylan Dog' }, userId)
    expect((await post(`/serie/${id}/elimina`, { confirmName: 'Dylan' }, { cookie })).headers.get('location')).toBe(`/serie/${id}/modifica?msg=confirm_name`)
    expect((await post(`/serie/${id}/elimina`, { confirmName: 'dylan dog' }, { cookie })).headers.get('location')).toBe('/collezione?msg=deleted')
  })

  it.each(['/serie/abc', '/serie/999', '/serie/1/numeri/x', '/serie/1/numeri/1-BIS', '/edicola/999'])('answers 404 to %s', async (path) => {
    const { id: userId, cookie } = await signIn()
    await addSeries(db, {}, userId)
    expect((await get(path, { cookie })).status).toBe(404)
  })

  it('never shows or changes the series of another user', async () => {
    const other = await addUser(db, 'other@example.com')
    const theirs = await addSeries(db, { name: 'Loro' }, other)
    const { cookie } = await signIn()
    expect((await get(`/serie/${theirs}`, { cookie })).status).toBe(404)
    expect((await get(`/edicola/${theirs}`, { cookie })).status).toBe(404)
    expect((await post(`/serie/${theirs}/numeri/1/versioni`, {}, { cookie })).status).toBe(404)
    expect((await post(`/serie/${theirs}/elimina`, { confirmName: 'Loro' }, { cookie })).status).toBe(404)
    expect(await db.prepare('SELECT COUNT(*) AS n FROM issue_version').first<{ n: number }>()).toEqual({ n: 0 })
    expect(await (await get('/collezione', { cookie })).text()).not.toContain('Loro')
  })

  it('refuses a form posted from another site (CSRF)', async () => {
    const { id: userId, cookie } = await signIn()
    const id = await addSeries(db, {}, userId)
    expect((await post(`/serie/${id}/elimina`, { confirmName: 'Dylan Dog' }, { cookie, origin: 'https://evil.example' })).status).toBe(403)
  })
})

describe('browse', () => {
  /** Dylan Dog 1-4: 1 bought with a photo, 2 bought with a title, 3 missing, 4 not interested. */
  async function browseSeries() {
    const { id: userId, cookie } = await signIn()
    const id = await addSeries(db, { name: 'Dylan Dog', startNumber: 1, lastReleasedNumber: 4 }, userId)
    await post(`/serie/${id}/numeri`, { numbers: '1, 2', action: 'owned' }, { cookie })
    await post(`/serie/${id}/numeri`, { numbers: '4', action: 'skipped' }, { cookie })
    await db.prepare("UPDATE issue SET title = 'Lo sguardo' WHERE series_id = ? AND number = 2").bind(id).run()
    await db
      .prepare("UPDATE issue_version SET photo_type = 'image/webp', photo_at = 7 WHERE issue_id = (SELECT id FROM issue WHERE series_id = ? AND number = 1)")
      .bind(id)
      .run()
    return { id, cookie }
  }
  const versionsOf = async (id: number, number: number) =>
    (await db.prepare('SELECT COUNT(*) AS n FROM issue_version v JOIN issue i ON i.id = v.issue_id WHERE i.series_id = ? AND i.number = ?').bind(id, number).first<{ n: number }>())!.n

  it('opens from All issues and shows every number with its cover, mark and title', async () => {
    const { id, cookie } = await browseSeries()
    const series = await (await get(`/serie/${id}`, { cookie })).text()
    expect(series).toMatch(new RegExp(`<div class="section-tools"><a class="btn" href="/serie/${id}/sfoglia">`))
    const page = await get(`/serie/${id}/sfoglia`, { cookie })
    expect(page.status).toBe(200)
    const body = await page.text()
    expect(body).toContain('<h1 class="visually-hidden">Sfoglia Dylan Dog</h1>')
    expect(body).toContain('class="browse-slide browse-owned" id="n-1"')
    expect(body).toContain('class="browse-slide browse-owned" id="n-2"')
    expect(body).toContain('class="browse-slide browse-missing" id="n-3"')
    expect(body).toContain('class="browse-slide browse-skipped" id="n-4"')
    expect(body).toMatch(/srcset="\/foto\/\d+\/thumb\?v=7 320w, \/foto\/\d+\/cover\?v=7 1600w"/)
    expect(body).toContain('Lo sguardo')
    expect(body).toContain('Nessuna foto')
    expect(body).toContain('data-browse-to="n-3"')
    expect(body).toContain('src="/js/browse.js"')
    // One row of controls under the cover; the arrows wait for JavaScript, "go to number" does not.
    expect(body).toMatch(/<div class="browse-controls"><button type="button" class="btn btn-arrow" id="browse-prev" aria-label="Precedente"[^>]*hidden/)
    expect(body).toMatch(/id="browse-next" aria-label="Successivo"[^>]*hidden/)
    expect(body).toMatch(/<form class="browse-jump"[^>]*>.*>Vai<\/button><\/form>/s)
    // Only the missing issue offers "Got it", only the one not wanted offers "I miss it".
    expect(body.match(/action="\/serie\/\d+\/sfoglia\/\d+"/g)).toEqual([`action="/serie/${id}/sfoglia/3"`, `action="/serie/${id}/sfoglia/4"`])
  })

  it('marks got it and I miss it, back on the same cover, and never deletes a purchase', async () => {
    const { id, cookie } = await browseSeries()
    const bought = await post(`/serie/${id}/sfoglia/3`, { action: 'owned' }, { cookie })
    expect(bought.status).toBe(303)
    expect(bought.headers.get('location')).toBe(`/serie/${id}/sfoglia?a=3&msg=version_added`)
    expect(await versionsOf(id, 3)).toBe(1)

    const wanted = await post(`/serie/${id}/sfoglia/4`, { action: 'missing' }, { cookie })
    expect(wanted.headers.get('location')).toBe(`/serie/${id}/sfoglia?a=4&msg=unskipped`)
    const body = await (await get(`/serie/${id}/sfoglia?a=4&msg=unskipped`, { cookie })).text()
    expect(body).toContain('Di nuovo tra i mancanti.')
    expect(body).toContain('id="browse-track" data-start="n-4"')
    expect(body).toContain('class="browse-slide browse-owned" id="n-3"')
    expect(body).toContain('class="browse-slide browse-missing" id="n-4"')

    // On an issue I have, "I miss it" changes nothing: the purchase and its photo stay.
    await post(`/serie/${id}/sfoglia/1`, { action: 'missing' }, { cookie })
    expect(await versionsOf(id, 1)).toBe(1)
    expect((await post(`/serie/${id}/sfoglia/2`, { action: 'skipped' }, { cookie })).headers.get('location')).toBe(`/serie/${id}/sfoglia?msg=invalid`)
  })

  it('goes to a number of the series, or says it is not there', async () => {
    const { id, cookie } = await browseSeries()
    const found = await get(`/serie/${id}/sfoglia?n=3`, { cookie })
    expect(found.status).toBe(303)
    expect(found.headers.get('location')).toBe(`/serie/${id}/sfoglia?a=3`)
    expect(await (await get(`/serie/${id}/sfoglia?a=3`, { cookie })).text()).toContain('data-start="n-3"')
    // No anchors in Browse: Safari would scroll the page down to them and hide the top.
    const plain = await (await get(`/serie/${id}/sfoglia`, { cookie })).text()
    expect(plain).not.toContain('data-start=')
    expect(plain).not.toMatch(/href="#n-/)
    expect(plain).toContain(`href="/serie/${id}/sfoglia?a=3" data-browse-to="n-3"`)
    // A cover that is not in the series opens at the first one, with no error.
    for (const at of ['99', 'x', '3-'])
      expect(await (await get(`/serie/${id}/sfoglia?a=${at}`, { cookie })).text()).not.toContain('data-start=')
    const missing = await get(`/serie/${id}/sfoglia?n=99`, { cookie })
    expect(missing.headers.get('location')).toBe(`/serie/${id}/sfoglia?msg=not_in_series`)
    expect(await (await get(`/serie/${id}/sfoglia?msg=not_in_series`, { cookie })).text()).toContain('Questo numero non è nella serie.')
  })

  it('keeps other users out and refuses marks sent from another site', async () => {
    const { id, cookie } = await browseSeries()
    const other = await signIn('other@example.com')
    expect((await get(`/serie/${id}/sfoglia`, { cookie: other.cookie })).status).toBe(404)
    expect((await post(`/serie/${id}/sfoglia/3`, { action: 'owned' }, { cookie: other.cookie })).status).toBe(404)
    expect((await post(`/serie/${id}/sfoglia/3`, { action: 'owned' }, { cookie, origin: 'https://evil.example' })).status).toBe(403)
    expect(await versionsOf(id, 3)).toBe(0)
  })
})

describe('newsstand', () => {
  it('answers got it or missing and marks a purchase with today', async () => {
    const { id: userId, cookie } = await signIn()
    const id = await addSeries(db, { lastReleasedNumber: 484 }, userId)
    await addSeries(db, { name: 'Old Boy' }, userId)
    expect(await (await get(`/edicola/${id}?n=481`, { cookie })).text()).toContain('answer answer-missing')
    expect(await (await get(`/edicola/${id}?n=`, { cookie })).text()).toContain('class="answer-error" role="alert"')

    const bought = await post(`/serie/${id}/numeri/481/versioni`, { from: 'edicola' }, { cookie })
    expect(bought.headers.get('location')).toMatch(new RegExp(`^/edicola/${id}\\?n=481&v=\\d+&msg=version_added$`))
    const body = await (await get(`/edicola/${id}?n=481`, { cookie })).text()
    expect(body).toContain('answer answer-owned')
    expect(body).toContain('Aggiungi versione')
    const version = await db.prepare('SELECT purchased_on FROM issue_version').first<{ purchased_on: string }>()
    expect(version?.purchased_on).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('suggests the next number to buy and keeps the series name in one place', async () => {
    const { id: userId, cookie } = await signIn()
    const id = await addSeries(db, { startNumber: 470, lastReleasedNumber: 484 }, userId)
    expect(await (await get(`/edicola/${id}`, { cookie })).text()).toContain('placeholder="470"')
    await post(`/serie/${id}/numeri/481/versioni`, { from: 'edicola' }, { cookie })
    const body = await (await get(`/edicola/${id}`, { cookie })).text()
    expect(body).toContain('placeholder="482"')
    // The visible name is the one in the keypad field; the heading is for screen readers.
    expect(body).toContain('<h1 class="visually-hidden">Dylan Dog</h1>')
    // The back link sits on the wordmark line.
    expect(body).toMatch(/<header class="topline">.*class="back".*<\/header>/s)
  })

  it('suggests the next number on the demo keypad too', async () => {
    expect(await (await get('/')).text()).toContain('placeholder="484"')
  })

  it('goes straight to the keypad with a single followed series', async () => {
    const { id: userId, cookie } = await signIn()
    const id = await addSeries(db, {}, userId)
    expect((await get('/edicola', { cookie })).headers.get('location')).toBe(`/edicola/${id}`)
  })

  it('lists the latest missing numbers above the keypad', async () => {
    const { id: userId, cookie } = await signIn()
    const id = await addSeries(db, { startNumber: 1, lastReleasedNumber: 10 }, userId)
    await post(`/serie/${id}/numeri`, { numbers: '1-8', action: 'owned' }, { cookie })
    const body = await (await get(`/edicola/${id}`, { cookie })).text()
    expect(body).toContain('Ti mancano:')
    expect(body).toMatch(/num num-missing">9<span class="visually-hidden">: Manca<\/span><\/span><span class="num num-missing">10/)
    await post(`/serie/${id}/numeri`, { numbers: '9-10', action: 'owned' }, { cookie })
    // Nothing missing: the row stays empty, the series page already says so.
    const done = await (await get(`/edicola/${id}`, { cookie })).text()
    expect(done).toContain('<p class="missing-row" id="missing-row"></p>')
    expect(done).not.toContain('Ti mancano:')
  })
})

describe('newsstand offline', () => {
  const getJson = (path: string, cookie?: string) => app.request(`${LOCAL}${path}`, { headers: { Accept: 'application/json', ...(cookie ? { Cookie: cookie } : {}) } }, env)
  const purchase = (fields: Record<string, string>, cookie: string, origin?: string) =>
    post('/edicola/acquisti', { key: '481', ref: '0f8fad5b-d9cb-469f-a165-70867728950e', on: '2026-12-20', ...fields }, { cookie, origin })
  const versions = async () => (await db.prepare('SELECT COUNT(*) AS n FROM issue_version').first<{ n: number }>())?.n

  it('serves the offline page to anyone, without personal data, and lets it be cached', async () => {
    const { id: userId, cookie } = await signIn()
    await addSeries(db, { name: 'Serie segreta' }, userId)
    const response = await get('/senza-rete', { cookie })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-cache')
    const body = await response.text()
    expect(body).toContain('id="offline-text"')
    expect(body).not.toContain('Serie segreta')
    expect((await get('/senza-rete')).status).toBe(200)
    expect((await get('/collezione', { cookie })).headers.get('cache-control')).toBe('no-store')
  })

  it('gives the phone a copy of my followed series only', async () => {
    const other = await addUser(db, 'other@example.com')
    await addSeries(db, { name: 'Loro' }, other)
    const { id: userId, cookie } = await signIn()
    const id = await addSeries(db, { startNumber: 480, lastReleasedNumber: 482 }, userId)
    const archived = await addSeries(db, { name: 'Archiviata' }, userId)
    await post(`/serie/${archived}/segui`, { followed: '0' }, { cookie })
    await post(`/serie/${id}/numeri/481/versioni`, { label: 'Copertina A' }, { cookie })
    await post(`/serie/${id}/numeri`, { numbers: '418 bis', action: 'missing' }, { cookie })

    const response = await getJson('/edicola/dati', cookie)
    expect(response.headers.get('cache-control')).toBe('no-store')
    const data = (await response.json()) as { format: number; user: number; series: { id: number; name: string; start: number; last: number; entries: Record<string, unknown> }[] }
    expect(data.format).toBe(1)
    expect(data.user).toBe(userId)
    expect(data.series.map((series) => series.name)).toEqual(['Dylan Dog'])
    expect(data.series[0]).toMatchObject({ id, start: 480, last: 482 })
    expect(data.series[0]!.entries).toEqual({
      '480': { s: 'm', v: [] },
      '481': { s: 'o', v: ['Copertina A'] },
      '482': { s: 'm', v: [] },
      '418-bis': { s: 'm', v: [] },
    })
  })

  it('answers 401 to scripts and redirects pages when signed out', async () => {
    expect((await getJson('/edicola/dati')).status).toBe(401)
    expect((await get('/edicola/dati')).status).toBe(303)
    const anonymous = await app.request(
      `${LOCAL}/edicola/acquisti`,
      { method: 'POST', body: new URLSearchParams({ series: '1' }), headers: { Origin: LOCAL, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' } },
      env,
    )
    expect(anonymous.status).toBe(401)
  })

  it('records a queued purchase once, with the day it was made, however often it arrives', async () => {
    const { id: userId, cookie } = await signIn()
    const id = await addSeries(db, { lastReleasedNumber: 480 }, userId)
    for (const attempt of [1, 2, 3]) expect((await purchase({ series: String(id) }, cookie)).status, `attempt ${attempt}`).toBe(200)
    expect(await versions()).toBe(1)
    const row = await db.prepare('SELECT purchased_on, client_ref FROM issue_version').first<{ purchased_on: string; client_ref: string }>()
    expect(row).toEqual({ purchased_on: '2026-12-20', client_ref: '0f8fad5b-d9cb-469f-a165-70867728950e' })
    expect((await getSeries(db, userId, id))?.last_released_number).toBe(481)
    // Another purchase of the same issue (a second cover) is a second version.
    expect((await purchase({ series: String(id), ref: '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed' }, cookie)).status).toBe(200)
    expect(await versions()).toBe(2)
  })

  it("refuses another user's series, bad input and other sites", async () => {
    const other = await addUser(db, 'other@example.com')
    const theirs = await addSeries(db, { name: 'Loro' }, other)
    const { id: userId, cookie } = await signIn()
    const id = String(await addSeries(db, {}, userId))
    expect((await purchase({ series: String(theirs) }, cookie)).status).toBe(404)
    expect((await purchase({ series: id, ref: 'not-a-uuid' }, cookie)).status).toBe(400)
    expect((await purchase({ series: id, key: '481 bis' }, cookie)).status).toBe(400)
    expect((await purchase({ series: id, key: '' }, cookie)).status).toBe(400)
    expect((await purchase({ series: id, on: '2999-01-01' }, cookie)).status).toBe(400)
    expect((await purchase({ series: id, on: '1999-12-31' }, cookie)).status).toBe(400)
    expect((await purchase({ series: id, on: '20-12-2026' }, cookie)).status).toBe(400)
    expect((await purchase({ series: 'x' }, cookie)).status).toBe(400)
    expect((await purchase({ series: id }, cookie, 'https://evil.example')).status).toBe(403)
    expect(await versions()).toBe(0)
  })

  it('tells the browser to drop the offline copy when signing out or deleting the account', async () => {
    const { cookie } = await signIn()
    expect((await post('/esci', {}, { cookie })).headers.get('clear-site-data')).toBe('"cache", "storage"')
    const again = await signIn('again@example.com')
    const deleted = await post('/account/elimina', { password: PASSWORD, confirm: '1' }, { cookie: again.cookie })
    expect(deleted.headers.get('location')).toBe('/?msg=account_deleted')
    expect(deleted.headers.get('clear-site-data')).toBe('"cache", "storage"')
  })
})

describe('cover photos', () => {
  const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2, 3, 4])
  const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])

  const upload = (path: string, files: Record<string, Uint8Array>, { cookie, origin = LOCAL }: Options = {}, fields: Record<string, string> = {}) => {
    const form = new FormData()
    for (const [name, value] of Object.entries(files)) form.append(name, new File([value], `${name}.webp`))
    for (const [name, value] of Object.entries(fields)) form.append(name, value)
    return app.request(`${LOCAL}${path}`, { method: 'POST', body: form, headers: { Origin: origin, Accept: 'application/json', ...(cookie ? { Cookie: cookie } : {}) } }, env)
  }

  async function withVersion(email?: string) {
    const { id: userId, cookie } = await signIn(email)
    const id = await addSeries(db, {}, userId)
    await post(`/serie/${id}/numeri/481/versioni`, { label: 'Copertina A' }, { cookie })
    const version = await db.prepare('SELECT v.id FROM issue_version v JOIN issue i ON i.id = v.issue_id WHERE i.series_id = ? ORDER BY v.id DESC').bind(id).first<{ id: number }>()
    return { userId, cookie, id, versionId: version!.id, photo: `/serie/${id}/numeri/481/versioni/${version!.id}/foto` }
  }

  it('goes from the purchase at the newsstand to the photo and back to the keypad', async () => {
    const { id: userId, cookie } = await signIn()
    const id = await addSeries(db, { lastReleasedNumber: 484 }, userId)
    const bought = await post(`/serie/${id}/numeri/481/versioni`, { from: 'edicola' }, { cookie })
    const location = bought.headers.get('location')!
    const versionId = new URL(location, LOCAL).searchParams.get('v')!
    const photo = `/serie/${id}/numeri/481/versioni/${versionId}/foto`

    // Right after the purchase the answer offers the photo of that cover.
    const answer = await (await get(location, { cookie })).text()
    expect(answer).toContain(`href="${photo}?from=edicola"`)
    expect(answer).toContain('Aggiungi la foto')
    // Not on a plain check, nor with somebody else's version number.
    expect(await (await get(`/edicola/${id}?n=481`, { cookie })).text()).not.toContain('Aggiungi la foto')
    expect(await (await get(`/edicola/${id}?n=482&v=${versionId}`, { cookie })).text()).not.toContain('Aggiungi la foto')

    // The photo page opened from there goes back to the number, and saving returns to the keypad.
    const page = await (await get(`${photo}?from=edicola`, { cookie })).text()
    expect(page).toContain(`href="/edicola/${id}?n=481"`)
    expect(page).toContain('Torna al numero')
    expect(page).toContain(`"action":"${photo}?from=edicola"`)
    const saved = await upload(`${photo}?from=edicola`, { cover: WEBP, thumb: WEBP }, { cookie })
    expect(await saved.json()).toEqual({ ok: true, redirect: `/edicola/${id}?msg=photo_saved` })

    // With its photo, the cover is no longer offered for one.
    expect(await (await get(location, { cookie })).text()).not.toContain('Aggiungi la foto')
  })

  it('stores the cover and its thumbnail, and shows them only to their owner', async () => {
    const { userId, cookie, id, versionId, photo } = await withVersion()
    const page = await (await get(photo, { cookie })).text()
    expect(page).toContain('Scatta la foto')
    expect(page).toContain('/js/photo-page.js')

    const saved = await upload(photo, { cover: WEBP, thumb: WEBP }, { cookie })
    expect(saved.status).toBe(200)
    expect(await saved.json()).toEqual({ ok: true, redirect: `/serie/${id}/numeri/481?msg=photo_saved` })
    expect(covers.keys()).toEqual([`u/${userId}/v${versionId}-cover`, `u/${userId}/v${versionId}-thumb`])

    expect(await (await get(`/serie/${id}/numeri/481`, { cookie })).text()).toMatch(new RegExp(`/foto/${versionId}/thumb\\?v=\\d+`))
    const image = await get(`/foto/${versionId}/cover`, { cookie })
    expect(image.status).toBe(200)
    expect(image.headers.get('content-type')).toBe('image/webp')
    expect(image.headers.get('cache-control')).toBe('private, max-age=31536000, immutable')
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(WEBP)

    // The newsstand answer and the offline copy carry the thumbnail.
    expect(await (await get(`/edicola/${id}?n=481`, { cookie })).text()).toContain('class="answer-covers"')
    const data = (await (await app.request(`${LOCAL}/edicola/dati`, { headers: { Accept: 'application/json', Cookie: cookie } }, env)).json()) as {
      series: { entries: Record<string, { p?: string[] }> }[]
    }
    expect(data.series[0]!.entries['481']!.p).toHaveLength(1)

    const stranger = await signIn('stranger@example.com')
    expect((await get(`/foto/${versionId}/cover`, { cookie: stranger.cookie })).status).toBe(404)
    expect((await get(photo, { cookie: stranger.cookie })).status).toBe(404)
    expect((await upload(photo, { cover: WEBP, thumb: WEBP }, { cookie: stranger.cookie })).status).toBe(404)
    expect((await get(`/foto/${versionId}/cover`)).status).toBe(303)
    expect((await get(`/foto/${versionId}/original`, { cookie })).status).toBe(404)
  })

  it('stores the photo of a purchase made offline once that purchase has arrived, only in my series', async () => {
    const { id: userId, cookie } = await signIn()
    const id = await addSeries(db, {}, userId)
    const ref = '0f8fad5b-d9cb-469f-a165-70867728950e'
    const fields = { series: String(id), key: '481', ref }
    const path = '/edicola/acquisti/foto'
    const files = { cover: WEBP, thumb: WEBP }
    // The phone sends it after the purchase; before, there is nothing to attach it to.
    expect((await upload(path, files, { cookie }, fields)).status).toBe(404)
    expect((await post('/edicola/acquisti', { ...fields, on: new Date().toISOString().slice(0, 10) }, { cookie })).status).toBe(200)
    const version = await db.prepare('SELECT id FROM issue_version WHERE client_ref = ?').bind(ref).first<{ id: number }>()

    expect((await upload(path, files, { cookie }, { ...fields, ref: 'not-a-ref' })).status).toBe(400)
    expect((await upload(path, files, { cookie }, { ...fields, key: '' })).status).toBe(400)
    expect((await upload(path, files, { cookie }, { ...fields, key: '482' })).status).toBe(404)
    expect((await upload(path, { cover: WEBP, thumb: JPEG }, { cookie }, fields)).status).toBe(415)
    expect((await upload(path, { cover: WEBP }, { cookie }, fields)).status).toBe(400)
    expect((await upload(path, files, { cookie }, { ...fields, price: 'tanti' })).status).toBe(400)
    expect(covers.keys()).toEqual([])

    const saved = await upload(path, files, { cookie }, { ...fields, title: 'NON DOVRESTI ESSERE QUI', price: '4,90' })
    expect(saved.status).toBe(200)
    expect(await saved.json()).toEqual({ ok: true })
    expect(covers.keys()).toEqual([`u/${userId}/v${version!.id}-cover`, `u/${userId}/v${version!.id}-thumb`])
    expect((await db.prepare('SELECT title FROM issue WHERE series_id = ? AND number = 481').bind(id).first<{ title: string }>())?.title).toBe('NON DOVRESTI ESSERE QUI')
    expect((await db.prepare('SELECT price_cents FROM issue_version WHERE id = ?').bind(version!.id).first<{ price_cents: number }>())?.price_cents).toBe(490)

    // Another account cannot reach it, even knowing series, number and reference.
    const stranger = await signIn('stranger@example.com')
    expect((await upload(path, files, { cookie: stranger.cookie }, fields)).status).toBe(404)
    expect((await upload(path, files, {}, fields)).status).not.toBe(200)
  })

  it('saves the title and price written (or read on the cover) with the photo', async () => {
    const { cookie, id, versionId, photo } = await withVersion()
    const issueTitle = () => db.prepare('SELECT title FROM issue WHERE series_id = ? AND number = 481').bind(id).first<{ title: string | null }>()
    const versionPrice = () => db.prepare('SELECT price_cents FROM issue_version WHERE id = ?').bind(versionId).first<{ price_cents: number | null }>()
    const page = await (await get(photo, { cookie })).text()
    expect(page).toContain('id="read-title"')
    expect(page).toContain('Titolo e prezzo')

    const saved = await upload(photo, { cover: WEBP, thumb: WEBP }, { cookie }, { title: 'QUEL CHE RESTA DEL TEMPO', price: '5,80' })
    expect(saved.status).toBe(200)
    expect((await issueTitle())?.title).toBe('QUEL CHE RESTA DEL TEMPO')
    expect((await versionPrice())?.price_cents).toBe(580)
    // The fields show what is saved, so a new photo starts from it.
    const again = await (await get(photo, { cookie })).text()
    expect(again).toMatch(/id="read-title"[^>]*value="QUEL CHE RESTA DEL TEMPO"/)
    expect(again).toMatch(/id="read-price"[^>]*value="5,80"/)

    // Empty fields change nothing.
    expect((await upload(photo, { cover: WEBP, thumb: WEBP }, { cookie }, { title: ' ', price: '' })).status).toBe(200)
    expect((await issueTitle())?.title).toBe('QUEL CHE RESTA DEL TEMPO')
    expect((await versionPrice())?.price_cents).toBe(580)
  })

  it('refuses a price or title it cannot take, and then keeps the photo it had', async () => {
    const { cookie, versionId, photo } = await withVersion()
    const before = await db.prepare('SELECT photo_at FROM issue_version WHERE id = ?').bind(versionId).first<{ photo_at: number | null }>()
    expect((await upload(photo, { cover: WEBP, thumb: WEBP }, { cookie }, { price: 'cinque' })).status).toBe(400)
    expect((await upload(photo, { cover: WEBP, thumb: WEBP }, { cookie }, { title: 'x'.repeat(201) })).status).toBe(400)
    expect((await upload(photo, { cover: WEBP, thumb: WEBP, title: WEBP }, { cookie })).status).toBe(400)
    const after = await db.prepare('SELECT photo_at FROM issue_version WHERE id = ?').bind(versionId).first<{ photo_at: number | null }>()
    expect(after?.photo_at).toBe(before?.photo_at)
    expect(covers.keys()).toEqual([])
  })

  it('marks the photographed numbers on the series page and lists the ones without a photo', async () => {
    const { cookie, id, versionId, photo } = await withVersion()
    await post(`/serie/${id}/numeri`, { numbers: '482', action: 'owned' }, { cookie })
    const before = await (await get(`/serie/${id}`, { cookie })).text()
    expect(before).toContain('Numeri senza foto: 2')
    expect(before).not.toContain('id="covers-toggle"')
    expect(before).not.toContain('/js/covers.js')

    await upload(photo, { cover: WEBP, thumb: WEBP }, { cookie })
    const after = await (await get(`/serie/${id}`, { cookie })).text()
    expect(after).toContain('Numeri senza foto: 1')
    expect(after).toMatch(new RegExp(`class="num-cover" data-src="/foto/${versionId}/thumb\\?v=\\d+"`))
    expect(after).toContain('Ce l&#39;ho, con foto')
    expect(after).toMatch(/id="covers-toggle"[^>]*aria-pressed="false"[^>]*aria-label="Mostra le copertine"/)
    expect(after).toContain('/js/covers.js')
  })

  it('refuses anything that is not a reduced cover', async () => {
    const { cookie, photo } = await withVersion()
    const big = new Uint8Array(900_001)
    big.set(WEBP)
    expect((await upload(photo, { cover: JPEG, thumb: WEBP }, { cookie })).status).toBe(415)
    expect((await upload(photo, { cover: new TextEncoder().encode('<svg onload=alert(1)>'), thumb: WEBP }, { cookie })).status).toBe(415)
    expect((await upload(photo, { cover: WEBP }, { cookie })).status).toBe(400)
    expect((await upload(photo, { cover: big, thumb: WEBP }, { cookie })).status).toBe(413)
    expect((await upload(photo, { cover: WEBP, thumb: new Uint8Array(0) }, { cookie })).status).toBe(413)
    expect((await upload(photo, { cover: WEBP, thumb: WEBP }, { cookie, origin: 'https://evil.example' })).status).toBe(403)
    expect(covers.keys()).toEqual([])
    expect((await upload(photo, { cover: JPEG, thumb: JPEG }, { cookie })).status).toBe(200)
  })

  it('removes the images with the photo, the version, the series and the account', async () => {
    const { userId, cookie, id, versionId, photo } = await withVersion()
    await upload(photo, { cover: WEBP, thumb: WEBP }, { cookie })
    const removed = await post(`${photo}/elimina`, {}, { cookie })
    expect(removed.headers.get('location')).toBe(`/serie/${id}/numeri/481?msg=photo_deleted`)
    expect(covers.keys()).toEqual([])
    expect((await get(`/foto/${versionId}/thumb`, { cookie })).status).toBe(404)

    await upload(photo, { cover: WEBP, thumb: WEBP }, { cookie })
    await post(`/serie/${id}/numeri/481/versioni/${versionId}/elimina`, {}, { cookie })
    expect(covers.keys()).toEqual([])

    await post(`/serie/${id}/numeri/481/versioni`, {}, { cookie })
    const second = await db.prepare('SELECT id FROM issue_version ORDER BY id DESC').first<{ id: number }>()
    await upload(`/serie/${id}/numeri/481/versioni/${second!.id}/foto`, { cover: WEBP, thumb: WEBP }, { cookie })
    expect(covers.keys()).toHaveLength(2)
    await post(`/serie/${id}/elimina`, { confirmName: 'Dylan Dog' }, { cookie })
    expect(covers.keys()).toEqual([])

    const other = await addSeries(db, { name: 'Old Boy' }, userId)
    await post(`/serie/${other}/numeri/1/versioni`, {}, { cookie })
    const third = await db.prepare('SELECT id FROM issue_version ORDER BY id DESC').first<{ id: number }>()
    await upload(`/serie/${other}/numeri/1/versioni/${third!.id}/foto`, { cover: WEBP, thumb: WEBP }, { cookie })
    // Someone else's images stay where they are.
    const stranger = await withVersion('stranger@example.com')
    await upload(stranger.photo, { cover: WEBP, thumb: WEBP }, { cookie: stranger.cookie })
    await post('/account/elimina', { password: PASSWORD, confirm: '1' }, { cookie })
    expect(covers.keys().every((key) => key.startsWith(`u/${stranger.userId}/`))).toBe(true)
    expect(covers.keys()).toHaveLength(2)
  })
})

describe('release dates and calendar', () => {
  const tokenIn = (html: string) => /\/calendario\/([A-Za-z0-9_-]{43})\.ics/.exec(html)?.[1]

  it('shows the next number with its date and moves on when its day has come', async () => {
    const { id: userId, cookie } = await signIn()
    const future = await addSeries(db, { lastReleasedNumber: 482, releaseDay: 26, nextOn: '2099-01-26' }, userId)
    expect(await (await get(`/serie/${future}`, { cookie })).text()).toContain('Prossimo numero: n. 483, previsto il 26 gennaio 2099')
    expect(await (await get(`/serie/${future}/modifica`, { cookie })).text()).toMatch(/id="nextOn"[^>]*value="2099-01-26"/)

    // A day already gone: the number counts as released, and the next date is after today.
    const past = await addSeries(db, { name: 'Old Boy', frequency: 'bimonthly', lastReleasedNumber: 30, releaseDay: 10, nextOn: '2020-01-10' }, userId)
    await get('/collezione', { cookie })
    const row = await getSeries(db, userId, past)
    expect(row!.last_released_number).toBeGreaterThan(60)
    expect(row!.anchor_on).toBe('2020-01-10')
  })

  it('gives a private calendar address that lists the next number until it is bought', async () => {
    const { id: userId, cookie } = await signIn()
    const id = await addSeries(db, { lastReleasedNumber: 482, releaseDay: 26, nextOn: '2099-01-26' }, userId)
    expect(await (await get('/account', { cookie })).text()).toContain('Crea l&#39;indirizzo del calendario')

    const made = await (await post('/account/calendario', {}, { cookie })).text()
    const token = tokenIn(made)!
    expect(made).toMatch(new RegExp(`webcal://[^"/]+/calendario/${token}\\.ics`))
    expect(made).toContain('calendar.google.com/calendar/r?cid=webcal')
    expect(await db.prepare('SELECT token_hash FROM calendar_token').first<{ token_hash: string }>()).not.toEqual({ token_hash: token })
    expect(await (await get('/account', { cookie })).text()).toContain('Calendario attivo dal')

    const ics = await get(`/calendario/${token}.ics`)
    expect(ics.status).toBe(200)
    expect(ics.headers.get('content-type')).toBe('text/calendar; charset=utf-8')
    const body = await ics.text()
    expect(body).toContain('SUMMARY:Passa in edicola: Dylan Dog n. 483')
    expect(body).toContain('DTSTART;VALUE=DATE:20990126')

    // Bought: the event moves to the next number.
    await post(`/serie/${id}/numeri/483/versioni`, {}, { cookie })
    const after = await (await get(`/calendario/${token}.ics`)).text()
    expect(after).not.toContain('n. 483')
    expect(after).toContain('SUMMARY:Passa in edicola: Dylan Dog n. 484')
    expect(after).toContain('DTSTART;VALUE=DATE:20990226')
  })

  it('stops the old address when a new one is made, and refuses unknown ones', async () => {
    const { cookie } = await signIn()
    const first = tokenIn(await (await post('/account/calendario', {}, { cookie })).text())!
    const second = tokenIn(await (await post('/account/calendario', {}, { cookie })).text())!
    expect(second).not.toBe(first)
    expect((await get(`/calendario/${first}.ics`)).status).toBe(404)
    expect((await get(`/calendario/${second}.ics`)).status).toBe(200)
    expect((await get('/calendario/nonesiste.ics')).status).toBe(404)
    expect((await get(`/calendario/${second}`)).status).toBe(404)
    expect((await post('/account/calendario', {})).status).toBe(303)
  })
})

describe('account', () => {
  it('downloads a CSV with one row per version and neutralised formulas', async () => {
    const { id: userId, cookie } = await signIn()
    const id = await addSeries(db, { name: '=HYPERLINK("x")', lastReleasedNumber: 2 }, userId)
    await post(`/serie/${id}/numeri/1/versioni`, { label: 'A' }, { cookie })
    await post(`/serie/${id}/numeri/1/versioni`, { label: 'B' }, { cookie })
    const response = await get('/account/esporta.csv', { cookie })
    expect(response.headers.get('content-disposition')).toMatch(/^attachment; filename="celomanca-\d{4}-\d{2}-\d{2}\.csv"$/)
    const lines = (await response.text()).replace(/^﻿/, '').trim().split('\r\n')
    expect(lines).toHaveLength(4)
    expect(lines[0]).toContain('"Serie";"Editore";"Numero"')
    expect(lines[1]).toContain(`"'=HYPERLINK(""x"")"`)
    expect(lines[1]).toContain('"A"')
    expect(lines[3]).toContain('"Manca"')
  })

  it('downloads a JSON backup with only my series', async () => {
    const other = await addUser(db, 'other@example.com')
    await addSeries(db, { name: 'Loro' }, other)
    const { id: userId, cookie } = await signIn()
    const id = await addSeries(db, {}, userId)
    await post(`/serie/${id}/numeri/7/versioni`, { price: '3,50' }, { cookie })
    const data = (await (await get('/account/esporta.json', { cookie })).json()) as { format: string; series: { name: string; issues: { versions: { priceCents: number }[] }[] }[] }
    expect(data.format).toBe('celomanca-export')
    expect(data.series.map((series) => series.name)).toEqual(['Dylan Dog'])
    expect(data.series[0]?.issues[0]?.versions[0]?.priceCents).toBe(350)
  })

  it('changes the password only with the current one', async () => {
    const { cookie } = await signIn()
    expect((await post('/account/password', { current: 'sbagliata', password: 'nuova password lunga' }, { cookie })).headers.get('location')).toBe(
      '/account?msg=wrong_password',
    )
    const changed = await post('/account/password', { current: PASSWORD, password: 'nuova password lunga' }, { cookie })
    expect(changed.headers.get('location')).toBe('/account?msg=password_changed')
    // This device stays signed in with a new session; the old cookie no longer works.
    expect((await get('/account', { cookie: sessionCookie(changed) })).status).toBe(200)
    expect((await get('/account', { cookie })).status).toBe(303)
  })

  it('deletes the account only with password and confirmation', async () => {
    const { id: userId, cookie } = await signIn()
    await addSeries(db, {}, userId)
    expect((await post('/account/elimina', { password: PASSWORD }, { cookie })).headers.get('location')).toBe('/account?msg=invalid')
    expect((await post('/account/elimina', { password: 'sbagliata', confirm: '1' }, { cookie })).headers.get('location')).toBe('/account?msg=wrong_password')
    expect((await post('/account/elimina', { password: PASSWORD, confirm: '1' }, { cookie })).headers.get('location')).toBe('/?msg=account_deleted')
    expect(await db.prepare('SELECT COUNT(*) AS n FROM series').first<{ n: number }>()).toEqual({ n: 0 })
    expect((await get('/collezione', { cookie })).status).toBe(303)
  })
})
