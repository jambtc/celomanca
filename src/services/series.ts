import { isUniqueViolation, nowSeconds } from '../lib/db'
import type { SeriesInput } from '../validation'
import { computeEntries, summarize, type IssueRow, type SeriesRow, type Summary } from './collection'

export const MAX_SERIES_PER_USER = 200

const ISSUE_COLUMNS = `i.id, i.series_id, i.number, i.suffix, i.title, i.skipped,
  (SELECT COUNT(*) FROM issue_version v WHERE v.issue_id = i.id) AS versions`

/** Every read is scoped to the owner: another user's id answers null, like an unknown one. */
export async function getSeries(db: D1Database, userId: number, id: number): Promise<SeriesRow | null> {
  return db.prepare('SELECT * FROM series WHERE id = ? AND user_id = ?').bind(id, userId).first<SeriesRow>()
}

export async function listSeries(db: D1Database, userId: number): Promise<SeriesRow[]> {
  const { results } = await db
    .prepare('SELECT * FROM series WHERE user_id = ? ORDER BY followed DESC, name COLLATE NOCASE')
    .bind(userId)
    .all<SeriesRow>()
  return results
}

/** Issues of a series already checked as the user's own. */
export async function listIssues(db: D1Database, seriesId: number): Promise<IssueRow[]> {
  const { results } = await db.prepare(`SELECT ${ISSUE_COLUMNS} FROM issue i WHERE i.series_id = ?`).bind(seriesId).all<IssueRow>()
  return results
}

export async function listAllIssues(db: D1Database, userId: number): Promise<IssueRow[]> {
  const { results } = await db
    .prepare(`SELECT ${ISSUE_COLUMNS} FROM issue i JOIN series s ON s.id = i.series_id WHERE s.user_id = ?`)
    .bind(userId)
    .all<IssueRow>()
  return results
}

export async function listSeriesWithSummary(db: D1Database, userId: number) {
  const [series, issues] = await Promise.all([listSeries(db, userId), listAllIssues(db, userId)])
  const bySeries = Map.groupBy(issues, (issue) => issue.series_id)
  return series.map((row) => {
    const entries = computeEntries(row, bySeries.get(row.id) ?? [])
    return { series: row, entries, summary: summarize(entries) as Summary }
  })
}

/** The date typed for the next number becomes the anchor; none = worked out from the release day. */
function anchorOf(input: SeriesInput): [number | null, string | null] {
  if (input.nextOn === undefined) return [null, null]
  return [(input.lastReleasedNumber ?? input.startNumber - 1) + 1, input.nextOn]
}

export type SaveResult = { ok: true; id: number } | { ok: false; reason: 'duplicate' | 'limit' | 'invalid_previous' | 'not_found' }

async function previousIsValid(db: D1Database, userId: number, previousId: number | undefined, selfId: number | null): Promise<boolean> {
  if (previousId === undefined) return true
  if (previousId === selfId) return false
  return (await getSeries(db, userId, previousId)) !== null
}

export async function createSeries(db: D1Database, userId: number, input: SeriesInput): Promise<SaveResult> {
  if (!(await previousIsValid(db, userId, input.previousSeriesId, null))) return { ok: false, reason: 'invalid_previous' }
  const count = await db.prepare('SELECT COUNT(*) AS n FROM series WHERE user_id = ?').bind(userId).first<{ n: number }>()
  if ((count?.n ?? 0) >= MAX_SERIES_PER_USER) return { ok: false, reason: 'limit' }
  const now = nowSeconds()
  try {
    const row = await db
      .prepare(
        `INSERT INTO series (user_id, name, publisher, frequency, release_day, start_number, last_released_number, previous_series_id, anchor_number, anchor_on, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      )
      .bind(
        userId,
        input.name,
        input.publisher ?? null,
        input.frequency,
        input.releaseDay ?? null,
        input.startNumber,
        input.lastReleasedNumber ?? null,
        input.previousSeriesId ?? null,
        ...anchorOf(input),
        now,
        now,
      )
      .first<{ id: number }>()
    return { ok: true, id: row!.id }
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: 'duplicate' }
    throw error
  }
}

export async function updateSeries(db: D1Database, userId: number, id: number, input: SeriesInput): Promise<SaveResult> {
  if (!(await previousIsValid(db, userId, input.previousSeriesId, id))) return { ok: false, reason: 'invalid_previous' }
  try {
    const result = await db
      .prepare(
        `UPDATE series SET name = ?, publisher = ?, frequency = ?, release_day = ?, start_number = ?,
           last_released_number = ?, previous_series_id = ?, anchor_number = ?, anchor_on = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
      )
      .bind(
        input.name,
        input.publisher ?? null,
        input.frequency,
        input.releaseDay ?? null,
        input.startNumber,
        input.lastReleasedNumber ?? null,
        input.previousSeriesId ?? null,
        ...anchorOf(input),
        nowSeconds(),
        id,
        userId,
      )
      .run()
    // No row: the series does not exist or belongs to someone else.
    if (Number(result.meta.changes ?? 0) === 0) return { ok: false, reason: 'not_found' }
    return { ok: true, id }
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: 'duplicate' }
    throw error
  }
}

export async function setFollowed(db: D1Database, userId: number, id: number, followed: boolean): Promise<void> {
  await db.prepare('UPDATE series SET followed = ?, updated_at = ? WHERE id = ? AND user_id = ?').bind(followed ? 1 : 0, nowSeconds(), id, userId).run()
}

/** Deletes the series with its issues and versions (foreign keys cascade). */
export async function deleteSeries(db: D1Database, userId: number, id: number): Promise<void> {
  await db.prepare('DELETE FROM series WHERE id = ? AND user_id = ?').bind(id, userId).run()
}
