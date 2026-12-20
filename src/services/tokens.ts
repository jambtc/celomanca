import { randomToken, sha256Hex } from '../lib/crypto'
import { nowSeconds } from '../lib/db'

export type TokenPurpose = 'verify_email' | 'reset_password'

export const TOKEN_TTL: Record<TokenPurpose, number> = {
  verify_email: 24 * 60 * 60,
  reset_password: 60 * 60,
}

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/

/** New link for the user; older unused links of the same kind stop working. */
export async function issueToken(db: D1Database, userId: number, purpose: TokenPurpose): Promise<string> {
  const token = randomToken()
  const now = nowSeconds()
  await db.batch([
    db.prepare('DELETE FROM auth_token WHERE user_id = ? AND purpose = ?').bind(userId, purpose),
    db
      .prepare('INSERT INTO auth_token (token_hash, user_id, purpose, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(await sha256Hex(token), userId, purpose, now + TOKEN_TTL[purpose], now),
  ])
  return token
}

/** True when the link is still usable (to show the form), without using it. */
export async function tokenIsValid(db: D1Database, token: string, purpose: TokenPurpose): Promise<boolean> {
  if (!TOKEN_SHAPE.test(token)) return false
  const row = await db
    .prepare('SELECT 1 AS ok FROM auth_token WHERE token_hash = ? AND purpose = ? AND used_at IS NULL AND expires_at > ?')
    .bind(await sha256Hex(token), purpose, nowSeconds())
    .first()
  return row !== null
}

/** Uses the link once: the user id, or null if unknown, expired or already used. */
export async function consumeToken(db: D1Database, token: string, purpose: TokenPurpose): Promise<number | null> {
  if (!TOKEN_SHAPE.test(token)) return null
  const now = nowSeconds()
  const row = await db
    .prepare(
      `UPDATE auth_token SET used_at = ? WHERE token_hash = ? AND purpose = ? AND used_at IS NULL AND expires_at > ?
       RETURNING user_id`,
    )
    .bind(now, await sha256Hex(token), purpose, now)
    .first<{ user_id: number }>()
  return row?.user_id ?? null
}
