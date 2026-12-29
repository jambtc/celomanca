import { nowSeconds } from '../lib/db'
import type { IssueKey } from '../lib/numbers'
import type { BulkAction, VersionInput } from '../validation'
import type { IssueRow } from './collection'

export const MAX_VERSIONS_PER_ISSUE = 20

export type VersionRow = {
  id: number
  issue_id: number
  label: string | null
  purchased_on: string | null
  price_cents: number | null
  created_at: number
  photo_type: 'image/webp' | 'image/jpeg' | null
  photo_at: number | null
}

export type Purchase = { purchasedOn?: string; price?: number }

// Keys travel as one JSON array bound to a single parameter: a few statements whatever the
// list size (D1 counts queries per invocation), and no SQL built from input.
const KEYS = `json_each(?) AS j`
const KEY_NUMBER = `json_extract(j.value, '$.n')`
const KEY_SUFFIX = `json_extract(j.value, '$.s')`
const HAS_VERSION = `EXISTS (SELECT 1 FROM issue_version v WHERE v.issue_id = issue.id)`

function keysJson(keys: IssueKey[]): string {
  return JSON.stringify(keys.map((key) => ({ n: key.number, s: key.suffix })))
}

/** Buying or listing a regular number proves it is out: move "last released" forward. */
function bumpLastReleased(db: D1Database, seriesId: number, keys: IssueKey[], now: number): D1PreparedStatement | null {
  const regular = keys.filter((key) => key.suffix === '').map((key) => key.number)
  if (regular.length === 0) return null
  return db
    .prepare(
      `UPDATE series SET last_released_number = MAX(COALESCE(last_released_number, 0), ?), updated_at = ?
       WHERE id = ? AND COALESCE(last_released_number, -1) < ? AND ? >= start_number`,
    )
    .bind(Math.max(...regular), now, seriesId, Math.max(...regular), Math.max(...regular))
}

export type BulkResult = { changed: number; unchanged: number }

/**
 * owned: one version for each issue that has none (the issues I already own stay as they are).
 * missing: tracked and listed as missing, "not interested" removed; owned issues keep their versions.
 * skipped: "not interested", only for issues I do not own.
 */
export async function applyBulk(db: D1Database, seriesId: number, keys: IssueKey[], action: BulkAction, purchase: Purchase = {}): Promise<BulkResult> {
  const now = nowSeconds()
  const json = keysJson(keys)
  const skipped = action === 'skipped' ? 1 : 0
  const upsert = db
    .prepare(
      `INSERT INTO issue (series_id, number, suffix, skipped, created_at, updated_at)
       SELECT ?, ${KEY_NUMBER}, ${KEY_SUFFIX}, ?, ?, ? FROM ${KEYS} WHERE true
       ON CONFLICT (series_id, number, suffix) DO UPDATE SET skipped = excluded.skipped, updated_at = excluded.updated_at
       WHERE NOT (excluded.skipped = 1 AND ${HAS_VERSION}) AND issue.skipped <> excluded.skipped`,
    )
    .bind(seriesId, skipped, now, now, json)

  const statements: D1PreparedStatement[] = [upsert]
  if (action === 'owned') {
    statements.push(
      db
        .prepare(
          `INSERT INTO issue_version (issue_id, label, purchased_on, price_cents, created_at)
           SELECT i.id, NULL, ?, ?, ? FROM issue i JOIN ${KEYS}
             ON i.series_id = ? AND i.number = ${KEY_NUMBER} AND i.suffix = ${KEY_SUFFIX}
           WHERE NOT EXISTS (SELECT 1 FROM issue_version v WHERE v.issue_id = i.id)`,
        )
        .bind(purchase.purchasedOn ?? null, purchase.price ?? null, now, json, seriesId),
    )
  }
  if (action !== 'skipped') {
    const bump = bumpLastReleased(db, seriesId, keys, now)
    if (bump) statements.push(bump)
  }

  const results = (await db.batch(statements)) as D1Result[]
  const changed = Number((action === 'owned' ? results[1] : results[0])?.meta.changes ?? 0)
  return { changed, unchanged: keys.length - changed }
}

const ISSUE_SELECT = `SELECT i.id, i.series_id, i.number, i.suffix, i.title, i.skipped,
  (SELECT COUNT(*) FROM issue_version v WHERE v.issue_id = i.id) AS versions
  FROM issue i WHERE i.series_id = ? AND i.number = ? AND i.suffix = ?`

/** The issue (null if it has no row yet) and its versions, always scoped to the series. */
export async function getIssue(db: D1Database, seriesId: number, key: IssueKey): Promise<{ issue: IssueRow | null; versions: VersionRow[] }> {
  const issue = await db.prepare(ISSUE_SELECT).bind(seriesId, key.number, key.suffix).first<IssueRow>()
  if (!issue) return { issue: null, versions: [] }
  const { results } = await db.prepare('SELECT * FROM issue_version WHERE issue_id = ? ORDER BY id').bind(issue.id).all<VersionRow>()
  return { issue, versions: results }
}

/**
 * Adds a cover I own. With a clientRef (purchase queued offline) a repeated delivery records nothing
 * new and still answers ok, so retries never create duplicates.
 */
export async function addVersion(
  db: D1Database,
  seriesId: number,
  key: IssueKey,
  input: VersionInput,
  clientRef: string | null = null,
): Promise<{ ok: boolean; versionId?: number }> {
  const now = nowSeconds()
  const statements = [
    db
      .prepare(
        `INSERT INTO issue (series_id, number, suffix, skipped, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?)
         ON CONFLICT (series_id, number, suffix) DO UPDATE SET skipped = 0, updated_at = excluded.updated_at`,
      )
      .bind(seriesId, key.number, key.suffix, now, now),
    db
      .prepare(
        `INSERT INTO issue_version (issue_id, label, purchased_on, price_cents, client_ref, created_at)
         SELECT i.id, ?, ?, ?, ?, ? FROM issue i WHERE i.series_id = ? AND i.number = ? AND i.suffix = ?
           AND (SELECT COUNT(*) FROM issue_version v WHERE v.issue_id = i.id) < ?
         ON CONFLICT (issue_id, client_ref) WHERE client_ref IS NOT NULL DO NOTHING`,
      )
      .bind(input.label ?? null, input.purchasedOn ?? null, input.price ?? null, clientRef, now, seriesId, key.number, key.suffix, MAX_VERSIONS_PER_ISSUE),
  ]
  const bump = bumpLastReleased(db, seriesId, [key], now)
  if (bump) statements.push(bump)
  const results = (await db.batch(statements)) as D1Result[]
  if (Number(results[1]?.meta.changes ?? 0) === 1) return { ok: true, versionId: Number(results[1]!.meta.last_row_id) }
  if (clientRef === null) return { ok: false }
  return { ok: (await versionByRef(db, seriesId, key, clientRef)) !== null }
}

/** The version recorded by a purchase made offline, through its series, issue and phone reference. */
export async function versionByRef(db: D1Database, seriesId: number, key: IssueKey, clientRef: string): Promise<number | null> {
  const row = await db
    .prepare(
      `SELECT v.id FROM issue_version v JOIN issue i ON i.id = v.issue_id
       WHERE i.series_id = ? AND i.number = ? AND i.suffix = ? AND v.client_ref = ?`,
    )
    .bind(seriesId, key.number, key.suffix, clientRef)
    .first<{ id: number }>()
  return row?.id ?? null
}

/** Deletes a version only if it belongs to this issue of this series. */
/** One version, reached only through its series and issue. */
export async function getVersion(db: D1Database, seriesId: number, key: IssueKey, versionId: number): Promise<VersionRow | null> {
  return db
    .prepare(
      `SELECT v.* FROM issue_version v JOIN issue i ON i.id = v.issue_id
        WHERE v.id = ? AND i.series_id = ? AND i.number = ? AND i.suffix = ?`,
    )
    .bind(versionId, seriesId, key.number, key.suffix)
    .first<VersionRow>()
}

export async function deleteVersion(db: D1Database, seriesId: number, key: IssueKey, versionId: number): Promise<boolean> {
  const result = await db
    .prepare(
      `DELETE FROM issue_version WHERE id = ?
         AND issue_id = (SELECT id FROM issue WHERE series_id = ? AND number = ? AND suffix = ?)`,
    )
    .bind(versionId, seriesId, key.number, key.suffix)
    .run()
  return Number(result.meta.changes ?? 0) === 1
}

/** Title and "not interested". An owned issue is never "not interested". */
export async function updateIssue(db: D1Database, seriesId: number, key: IssueKey, input: { title?: string; skipped: boolean }): Promise<void> {
  const now = nowSeconds()
  await db
    .prepare(
      `INSERT INTO issue (series_id, number, suffix, title, skipped, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (series_id, number, suffix) DO UPDATE SET title = excluded.title,
         skipped = CASE WHEN ${HAS_VERSION} THEN 0 ELSE excluded.skipped END, updated_at = excluded.updated_at`,
    )
    .bind(seriesId, key.number, key.suffix, input.title ?? null, input.skipped ? 1 : 0, now, now)
    .run()
}

/** Price and purchase date of a version, only if it belongs to this issue of this series. */
export async function updateVersionPurchase(
  db: D1Database,
  seriesId: number,
  key: IssueKey,
  versionId: number,
  purchase: Purchase,
): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE issue_version SET purchased_on = ?, price_cents = ? WHERE id = ?
         AND issue_id = (SELECT id FROM issue WHERE series_id = ? AND number = ? AND suffix = ?)`,
    )
    .bind(purchase.purchasedOn ?? null, purchase.price ?? null, versionId, seriesId, key.number, key.suffix)
    .run()
  return Number(result.meta.changes ?? 0) === 1
}

/** The title of an issue already in the collection (the photo page: it has the version photographed). */
export async function setIssueTitle(db: D1Database, seriesId: number, key: IssueKey, title: string): Promise<void> {
  await db
    .prepare('UPDATE issue SET title = ?, updated_at = ? WHERE series_id = ? AND number = ? AND suffix = ?')
    .bind(title, nowSeconds(), seriesId, key.number, key.suffix)
    .run()
}

/** The cover price of a version; the caller has checked that the version is the user's. */
export async function setVersionPrice(db: D1Database, versionId: number, cents: number): Promise<void> {
  await db.prepare('UPDATE issue_version SET price_cents = ? WHERE id = ?').bind(cents, versionId).run()
}

/** Removes an issue added by mistake. Refused while it has versions. */
export async function deleteIssue(db: D1Database, seriesId: number, key: IssueKey): Promise<boolean> {
  const result = await db
    .prepare(
      `DELETE FROM issue WHERE series_id = ? AND number = ? AND suffix = ?
         AND NOT EXISTS (SELECT 1 FROM issue_version v WHERE v.issue_id = issue.id)`,
    )
    .bind(seriesId, key.number, key.suffix)
    .run()
  return Number(result.meta.changes ?? 0) === 1
}

/**
 * The price to offer for a new cover: the latest priced cover of this issue, otherwise the latest
 * priced cover in the series (newest purchase first). Null when the series has no price yet.
 */
export async function suggestedPrice(db: D1Database, seriesId: number, key: IssueKey): Promise<number | null> {
  const row = await db
    .prepare(
      `SELECT v.price_cents FROM issue_version v JOIN issue i ON i.id = v.issue_id
        WHERE i.series_id = ? AND v.price_cents IS NOT NULL
        ORDER BY (i.number = ? AND i.suffix = ?) DESC, v.purchased_on IS NULL, v.purchased_on DESC, v.id DESC
        LIMIT 1`,
    )
    .bind(seriesId, key.number, key.suffix)
    .first<{ price_cents: number }>()
  return row?.price_cents ?? null
}

export async function listSeriesVersions(db: D1Database, seriesId: number): Promise<VersionRow[]> {
  const { results } = await db
    .prepare('SELECT v.* FROM issue_version v JOIN issue i ON i.id = v.issue_id WHERE i.series_id = ? ORDER BY v.issue_id, v.id')
    .bind(seriesId)
    .all<VersionRow>()
  return results
}

export async function listAllVersions(db: D1Database, userId: number): Promise<VersionRow[]> {
  const { results } = await db
    .prepare(
      `SELECT v.* FROM issue_version v JOIN issue i ON i.id = v.issue_id JOIN series s ON s.id = i.series_id
        WHERE s.user_id = ? ORDER BY v.issue_id, v.id`,
    )
    .bind(userId)
    .all<VersionRow>()
  return results
}
