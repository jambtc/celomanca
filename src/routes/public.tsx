import { Hono } from 'hono'
import type { AppEnv } from '../env'
import { translator } from '../i18n'
import { lookup, parseLookup } from '../services/lookup'
import { OfflinePage } from '../views/EdicolaPages'
import { DEMO_SERIES, demoEntries, demoVersionLabels, HomePage } from '../views/HomePage'
import { PrivacyPage } from '../views/PrivacyPage'
import { noticeFrom, renderPage } from './helpers'

export const publicRoutes = new Hono<AppEnv>()
const t = translator()

/** Homepage with the live demo: without JavaScript the answer comes from ?n=. */
publicRoutes.get('/', (c) => {
  const sent = c.req.query('n')
  const value = (sent ?? '').slice(0, 16)
  const key = parseLookup(value)
  const answer = key ? lookup(DEMO_SERIES, demoEntries(), key, demoVersionLabels) : null
  const invalid = sent !== undefined && !key
  return renderPage(c, <HomePage t={t} value={value} answer={answer} invalid={invalid} notice={noticeFrom(c, t)} signedIn={c.get('user') !== null} />)
})

/**
 * The offline newsstand page kept by the service worker: no personal data in it (the script reads
 * the copy on the phone), so it is public and may be cached, unlike every other page.
 */
publicRoutes.get('/senza-rete', (c) => {
  c.header('Cache-Control', 'no-cache')
  return renderPage(c, <OfflinePage t={t} />)
})

publicRoutes.get('/privacy', (c) =>
  renderPage(
    c,
    <PrivacyPage t={t} controller={c.env.PRIVACY_CONTROLLER?.trim() || null} contact={c.env.PRIVACY_CONTACT?.trim() || null} signedIn={c.get('user') !== null} />,
  ),
)
