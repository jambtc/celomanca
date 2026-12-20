import { Hono } from 'hono'
import type { AppEnv } from '../env'
import { translator } from '../i18n'
import { calendarIcs } from '../lib/ics'
import { underLimit } from '../lib/rateLimit'
import { dayInItaly } from '../lib/release'
import { calendarEvents, catchUpReleases, findCalendarUser } from '../services/releases'
import { clientIp } from './helpers'

/**
 * The calendar to subscribe to. Calendar apps cannot sign in: the long random token in the address is
 * the key. It carries only series names, numbers and dates.
 */
export const calendarRoutes = new Hono<AppEnv>()
const t = translator()

calendarRoutes.get('/calendario/:file', async (c) => {
  if (!(await underLimit(c.env.LOGIN_RATE_LIMITER, `calendar:${clientIp(c)}`))) return c.text('', 429)
  const file = c.req.param('file')
  const userId = file.endsWith('.ics') ? await findCalendarUser(c.env.DB, file.slice(0, -4)) : null
  if (userId === null) return c.text('', 404)
  const today = dayInItaly()
  await catchUpReleases(c.env.DB, userId, today)
  const events = await calendarEvents(c.env.DB, userId, today, new URL(c.req.url).origin, t)
  return c.body(calendarIcs(t('Celomanca: releases'), events, new Date()), 200, {
    'Content-Type': 'text/calendar; charset=utf-8',
    'Content-Disposition': 'inline; filename="celomanca.ics"',
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex',
  })
})
