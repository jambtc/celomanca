import { randomToken, sha256Hex } from '../lib/crypto'
import { nowSeconds } from '../lib/db'
import type { CalendarEvent } from '../lib/ics'
import { catchUp, expectedOn, nextRelease, type ReleaseFields } from '../lib/release'
import type { T } from '../i18n'
import { listSeriesWithSummary } from './series'

/**
 * Moves "last released" past the numbers whose expected day has come, and gives an anchor to the
 * series that have a rhythm and a release day but no date yet. Cheap: one read, writes only on change.
 */
export async function catchUpReleases(db: D1Database, userId: number, today: string): Promise<void> {
  const { results } = await db
    .prepare('SELECT id, frequency, release_day, start_number, last_released_number, anchor_number, anchor_on FROM series WHERE user_id = ?')
    .bind(userId)
    .all<ReleaseFields & { id: number }>()
  const now = nowSeconds()
  const updates = results.flatMap((series) => {
    const next = catchUp(series, today)
    if (!next) return []
    // Never lower "last released": a purchase may have moved it on meanwhile.
    return [
      db
        .prepare(
          `UPDATE series SET last_released_number = CASE WHEN ? IS NULL THEN last_released_number ELSE MAX(COALESCE(last_released_number, -1), ?) END,
             anchor_number = ?, anchor_on = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
        )
        .bind(next.last_released_number, next.last_released_number, next.anchor_number, next.anchor_on, now, series.id, userId),
    ]
  })
  if (updates.length > 0) await db.batch(updates)
}

/** A released number still missing stays in the calendar this long, then it is only in the app. */
const MISSED_DAYS = 60

function daysBefore(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() - days)
  return date.toISOString().slice(0, 10)
}

/**
 * "Go to the newsstand" for each followed series: the next number on its expected day, and the numbers
 * already out but still missing on theirs. A number bought or "not interested" has no event.
 */
export async function calendarEvents(db: D1Database, userId: number, today: string, origin: string, t: T): Promise<CalendarEvent[]> {
  const host = new URL(origin).host
  const from = daysBefore(today, MISSED_DAYS)
  const events: CalendarEvent[] = []
  for (const { series, entries } of await listSeriesWithSummary(db, userId)) {
    if (!series.followed) continue
    const stateOf = (n: number) => entries.find((entry) => entry.number === n && entry.suffix === '')?.state ?? 'missing'
    const numbers: number[] = []
    if (series.anchor_number !== null && series.last_released_number !== null) {
      for (let n = Math.max(series.anchor_number, series.last_released_number - 24); n <= series.last_released_number; n++) numbers.push(n)
    }
    const next = nextRelease(series)
    if (next) numbers.push(next.number)
    for (const n of numbers) {
      const on = expectedOn(series, n)
      if (on === null || on < from || stateOf(n) !== 'missing') continue
      const url = `${origin}/edicola/${series.id}`
      events.push({
        uid: `celomanca-${series.id}-${n}@${host}`,
        on,
        summary: t('Go to the newsstand: {series} no. {n}', { series: series.name, n }),
        description: t('Open Celomanca: {url}', { url }),
        url,
      })
    }
  }
  return events.sort((a, b) => a.on.localeCompare(b.on))
}

/** A new address for the calendar; the previous one stops working. Shown once: only its hash is kept. */
export async function createCalendarToken(db: D1Database, userId: number): Promise<string> {
  const token = randomToken()
  await db
    .prepare(
      `INSERT INTO calendar_token (user_id, token_hash, created_at) VALUES (?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET token_hash = excluded.token_hash, created_at = excluded.created_at`,
    )
    .bind(userId, await sha256Hex(token), nowSeconds())
    .run()
  return token
}

/** When the current calendar address was made; null when there is none. */
export async function calendarSince(db: D1Database, userId: number): Promise<number | null> {
  const row = await db.prepare('SELECT created_at FROM calendar_token WHERE user_id = ?').bind(userId).first<{ created_at: number }>()
  return row?.created_at ?? null
}

export async function findCalendarUser(db: D1Database, token: string): Promise<number | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null
  const row = await db.prepare('SELECT user_id FROM calendar_token WHERE token_hash = ?').bind(await sha256Hex(token)).first<{ user_id: number }>()
  return row?.user_id ?? null
}

/** The three ways to add the calendar: the address itself, webcal for the phone, Google Calendar. */
export function calendarLinks(origin: string, token: string) {
  const https = `${origin}/calendario/${token}.ics`
  const webcal = https.replace(/^https?:/, 'webcal:')
  return { https, webcal, google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}` }
}
export type CalendarLinks = ReturnType<typeof calendarLinks>
