import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { trimTrailingSlash } from 'hono/trailing-slash'
import type { AppEnv } from './env'
import { translator } from './i18n'
import { csrfProtection, noStore, securityHeaders } from './middleware/security'
import { loadSession, requireUser } from './middleware/session'
import { authRoutes } from './routes/auth'
import { calendarRoutes } from './routes/calendar'
import { collectionRoutes } from './routes/collection'
import { renderPage } from './routes/helpers'
import { publicRoutes } from './routes/public'
import { NotFoundPage } from './views/NotFoundPage'

const t = translator()

/** Paths that need a signed-in user (both the exact path and everything under it). */
export const PRIVATE_PATHS = ['/collezione', '/edicola', '/serie', '/account', '/foto']

export function createApp() {
  const app = new Hono<AppEnv>()
  app.use(securityHeaders)
  app.use(noStore)
  app.use(trimTrailingSlash())
  app.use(csrfProtection)
  app.use(loadSession)
  for (const path of PRIVATE_PATHS) {
    app.use(path, requireUser)
    app.use(`${path}/*`, requireUser)
  }

  app.route('/', publicRoutes)
  app.route('/', authRoutes)
  app.route('/', calendarRoutes)
  app.route('/', collectionRoutes)

  app.notFound((c) => renderPage(c, <NotFoundPage t={t} />, 404))

  // Fail secure: details only in the server log, a generic message to the client.
  app.onError((err, c) => {
    if (err instanceof HTTPException) return err.getResponse()
    console.error('unhandled error', err)
    return c.text(t('An unexpected error occurred.'), 500)
  })
  return app
}

const app = createApp()

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<AppEnv['Bindings']>
