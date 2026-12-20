import { hashPassword } from '../lib/crypto'
import { isUniqueViolation, nowSeconds } from '../lib/db'

export type UserRow = {
  id: number
  email: string
  password_hash: string
  email_verified_at: number | null
  created_at: number
}

export async function findUserByEmail(db: D1Database, email: string): Promise<UserRow | null> {
  return db.prepare('SELECT id, email, password_hash, email_verified_at, created_at FROM user WHERE email = ?').bind(email).first<UserRow>()
}

export async function findUserById(db: D1Database, id: number): Promise<UserRow | null> {
  return db.prepare('SELECT id, email, password_hash, email_verified_at, created_at FROM user WHERE id = ?').bind(id).first<UserRow>()
}

export async function createUser(db: D1Database, email: string, password: string): Promise<{ ok: true; id: number } | { ok: false; reason: 'exists' }> {
  const now = nowSeconds()
  try {
    const row = await db
      .prepare('INSERT INTO user (email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?) RETURNING id')
      .bind(email, await hashPassword(password), now, now)
      .first<{ id: number }>()
    return { ok: true, id: row!.id }
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: 'exists' }
    throw error
  }
}

export async function markEmailVerified(db: D1Database, userId: number): Promise<void> {
  const now = nowSeconds()
  await db.prepare('UPDATE user SET email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?').bind(now, now, userId).run()
}

/** New password: every session of the user is closed. */
export async function setPassword(db: D1Database, userId: number, password: string): Promise<void> {
  const now = nowSeconds()
  await db.batch([
    db.prepare('UPDATE user SET password_hash = ?, updated_at = ? WHERE id = ?').bind(await hashPassword(password), now, userId),
    db.prepare('DELETE FROM session WHERE user_id = ?').bind(userId),
    db.prepare("DELETE FROM auth_token WHERE user_id = ? AND purpose = 'reset_password'").bind(userId),
  ])
}

/** Deletes the account with sessions, links and the whole collection (foreign keys cascade). */
export async function deleteUser(db: D1Database, userId: number): Promise<void> {
  await db.prepare('DELETE FROM user WHERE id = ?').bind(userId).run()
}
