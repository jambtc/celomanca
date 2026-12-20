import { beforeEach, describe, expect, it } from 'vitest'
import { hashPassword, verifyPassword } from '../src/lib/crypto'
import { underLimit } from '../src/lib/rateLimit'
import { createSession, destroySession, findSessionUser } from '../src/services/session'
import { consumeToken, issueToken, tokenIsValid } from '../src/services/tokens'
import { createUser, deleteUser, findUserByEmail, markEmailVerified, setPassword } from '../src/services/users'
import { createTestD1 } from './helpers/d1'
import { addSeries } from './helpers/fixtures'

let db: D1Database
beforeEach(() => {
  db = createTestD1()
})

describe('passwords', () => {
  it('stores a salted hash that verifies only the right password', async () => {
    const a = await hashPassword('una password lunga')
    const b = await hashPassword('una password lunga')
    expect(a).not.toBe(b)
    expect(a).not.toContain('una password')
    expect(await verifyPassword('una password lunga', a)).toBe(true)
    expect(await verifyPassword('una password lungA', a)).toBe(false)
    expect(await verifyPassword('x', 'garbage')).toBe(false)
  })
})

describe('users', () => {
  it('refuses a second account for the same email, ignoring case', async () => {
    expect((await createUser(db, 'me@example.com', 'una password lunga')).ok).toBe(true)
    expect(await createUser(db, 'ME@example.com', 'altra password lunga')).toEqual({ ok: false, reason: 'exists' })
  })

  it('deletes the account with sessions and the whole collection', async () => {
    const created = await createUser(db, 'me@example.com', 'una password lunga')
    if (!created.ok) throw new Error('setup')
    await markEmailVerified(db, created.id)
    await createSession(db, created.id, true)
    await addSeries(db, {}, created.id)
    await deleteUser(db, created.id)
    for (const table of ['user', 'session', 'series']) {
      expect(await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>()).toEqual({ n: 0 })
    }
  })
})

describe('sessions', () => {
  it('opens only for a confirmed account and closes on sign-out', async () => {
    const created = await createUser(db, 'me@example.com', 'una password lunga')
    if (!created.ok) throw new Error('setup')
    const { token, maxAge } = await createSession(db, created.id, false)
    expect(maxAge).toBeUndefined()
    expect(await findSessionUser(db, token)).toBeNull()
    await markEmailVerified(db, created.id)
    expect(await findSessionUser(db, token)).toEqual({ id: created.id, email: 'me@example.com' })
    await destroySession(db, token)
    expect(await findSessionUser(db, token)).toBeNull()
  })

  it('stores only the hash of the token', async () => {
    const created = await createUser(db, 'me@example.com', 'una password lunga')
    if (!created.ok) throw new Error('setup')
    const { token } = await createSession(db, created.id, true)
    const row = await db.prepare('SELECT token_hash FROM session').first<{ token_hash: string }>()
    expect(row?.token_hash).not.toBe(token)
    expect(row?.token_hash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('ignores an expired session', async () => {
    const created = await createUser(db, 'me@example.com', 'una password lunga')
    if (!created.ok) throw new Error('setup')
    await markEmailVerified(db, created.id)
    const { token } = await createSession(db, created.id, true)
    await db.prepare('UPDATE session SET expires_at = 1').run()
    expect(await findSessionUser(db, token)).toBeNull()
  })

  it('closes every session when the password changes', async () => {
    const created = await createUser(db, 'me@example.com', 'una password lunga')
    if (!created.ok) throw new Error('setup')
    await markEmailVerified(db, created.id)
    const { token } = await createSession(db, created.id, true)
    await setPassword(db, created.id, 'nuova password lunga')
    expect(await findSessionUser(db, token)).toBeNull()
    expect(await verifyPassword('nuova password lunga', (await findUserByEmail(db, 'me@example.com'))!.password_hash)).toBe(true)
  })
})

describe('email links', () => {
  it('work once, for their purpose only', async () => {
    const created = await createUser(db, 'me@example.com', 'una password lunga')
    if (!created.ok) throw new Error('setup')
    const token = await issueToken(db, created.id, 'reset_password')
    expect(await tokenIsValid(db, token, 'verify_email')).toBe(false)
    expect(await tokenIsValid(db, token, 'reset_password')).toBe(true)
    expect(await consumeToken(db, token, 'reset_password')).toBe(created.id)
    expect(await consumeToken(db, token, 'reset_password')).toBeNull()
  })

  it('stop working when a newer one is sent or they expire', async () => {
    const created = await createUser(db, 'me@example.com', 'una password lunga')
    if (!created.ok) throw new Error('setup')
    const first = await issueToken(db, created.id, 'verify_email')
    const second = await issueToken(db, created.id, 'verify_email')
    expect(await consumeToken(db, first, 'verify_email')).toBeNull()
    await db.prepare('UPDATE auth_token SET expires_at = 1').run()
    expect(await consumeToken(db, second, 'verify_email')).toBeNull()
  })

  it('refuse malformed tokens without querying', async () => {
    expect(await tokenIsValid(db, "' OR 1=1 --", 'verify_email')).toBe(false)
    expect(await consumeToken(db, 'short', 'verify_email')).toBeNull()
  })
})

describe('rate limit', () => {
  it('lets requests through without a binding and blocks when the limiter says so', async () => {
    expect(await underLimit(undefined, 'ip:1')).toBe(true)
    expect(await underLimit({ limit: async () => ({ success: false }) }, 'ip:1')).toBe(false)
  })
})
