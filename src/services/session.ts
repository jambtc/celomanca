import type { SessionUser } from '../env'
import { randomToken, sha256Hex } from '../lib/crypto'
import { nowSeconds } from '../lib/db'

export const SESSION_COOKIE = '__Host-cm_session'
export const REMEMBER_SECONDS = 30 * 24 * 60 * 60
export const SHORT_SESSION_SECONDS = 24 * 60 * 60

/** Creates a session and returns the raw token for the cookie. Only its hash is stored. */
export async function createSession(db: D1Database, userId: number, remember: boolean): Promise<{ token: string; maxAge: number | undefined }> {
  const token = randomToken()
  const now = nowSeconds()
  const ttl = remember ? REMEMBER_SECONDS : SHORT_SESSION_SECONDS
  await db.prepare('INSERT INTO session (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').bind(await sha256Hex(token), userId, now + ttl, now).run()
  return { token, maxAge: remember ? REMEMBER_SECONDS : undefined }
}

/** The signed-in user, only for a live session of a confirmed account. */
export async function findSessionUser(db: D1Database, token: string): Promise<SessionUser | null> {
  if (token === '' || token.length > 128) return null
  return db
    .prepare(
      `SELECT u.id AS id, u.email AS email FROM session s JOIN user u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > ? AND u.email_verified_at IS NOT NULL`,
    )
    .bind(await sha256Hex(token), nowSeconds())
    .first<SessionUser>()
}

export async function destroySession(db: D1Database, token: string): Promise<void> {
  await db.prepare('DELETE FROM session WHERE token_hash = ?').bind(await sha256Hex(token)).run()
}
