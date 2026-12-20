import { hashPassword } from '../../src/lib/crypto'
import { markEmailVerified } from '../../src/services/users'
import { createSeries } from '../../src/services/series'
import type { SeriesInput } from '../../src/validation'

/** Default user of the service tests (created by addSeries when missing). */
export const ME = 1

async function ensureMe(db: D1Database): Promise<void> {
  await db
    .prepare('INSERT OR IGNORE INTO user (id, email, password_hash, email_verified_at, created_at, updated_at) VALUES (?, ?, ?, 1, 1, 1)')
    .bind(ME, 'fixture@example.com', 'pbkdf2_sha256$1$AA==$AA==')
    .run()
}

/** A confirmed user with a real password hash. */
export async function addUser(db: D1Database, email: string, password = 'una password lunga'): Promise<number> {
  // ME first, so it always keeps its id.
  await ensureMe(db)
  const row = await db
    .prepare('INSERT INTO user (email, password_hash, created_at, updated_at) VALUES (?, ?, 1, 1) RETURNING id')
    .bind(email, await hashPassword(password))
    .first<{ id: number }>()
  await markEmailVerified(db, row!.id)
  return row!.id
}

export async function addSeries(db: D1Database, input: Partial<SeriesInput> = {}, userId = ME): Promise<number> {
  if (userId === ME) await ensureMe(db)
  const result = await createSeries(db, userId, { name: 'Dylan Dog', frequency: 'monthly', startNumber: 1, ...input })
  if (!result.ok) throw new Error(`setup: ${result.reason}`)
  return result.id
}
