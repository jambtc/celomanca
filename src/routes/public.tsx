import { Hono } from 'hono'
import type { AppEnv } from '../env'
import { translator } from '../i18n'
import { lookup, parseLookup } from '../services/lookup'
import { DEMO_SERIES, demoEntries, demoVersionLabels, HomePage } from '../views/HomePage'
import { PrivacyPage } from '../views/PrivacyPage'
import { noticeFrom, renderPage } from './helpers'

export const publicRoutes = new Hono<AppEnv>()
const t = translator()

/** Homepage with the live demo: without JavaScript the answer comes from ?n=. */
publicRoutes.get('/', (c) => {
  const value = (c.req.query('n') ?? '').slice(0, 16)
  const key = parseLookup(value)
  const answer = key ? lookup(DEMO_SERIES, demoEntries(), key, demoVersionLabels) : null
  return renderPage(c, <HomePage t={t} value={value} answer={answer} notice={noticeFrom(c, t)} signedIn={c.get('user') !== null} />)
})

publicRoutes.get('/privacy', (c) =>
  renderPage(
    c,
    <PrivacyPage t={t} controller={c.env.PRIVACY_CONTROLLER?.trim() || null} contact={c.env.PRIVACY_CONTACT?.trim() || null} signedIn={c.get('user') !== null} />,
  ),
)
