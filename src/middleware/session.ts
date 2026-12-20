import { getCookie } from 'hono/cookie'
import { createMiddleware } from 'hono/factory'
import type { AppEnv } from '../env'
import { findSessionUser, SESSION_COOKIE } from '../services/session'

/** Loads the current user (or null) from the session cookie. */
export const loadSession = createMiddleware<AppEnv>(async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE) ?? ''
  c.set('user', token === '' ? null : await findSessionUser(c.env.DB, token))
  await next()
})

/** Pages of the collection: anonymous visitors go to the sign-in page; scripts asking for JSON get 401. */
export const requireUser = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get('user')) {
    if (c.req.header('accept')?.includes('application/json')) return c.json({ error: 'signed_out' }, 401)
    return c.redirect('/accedi', 303)
  }
  await next()
})
