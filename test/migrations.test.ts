import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'

const dir = join(import.meta.dirname, '../migrations')
const files = readdirSync(dir).filter((name) => name.endsWith('.sql')).sort()
const run = (db: DatabaseSync, file: string) => db.exec(readFileSync(join(dir, file), 'utf8'))

/** A database at the migration before `file`, with rows in every table that points to series. */
function databaseBefore(file: string): DatabaseSync {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON')
  for (const earlier of files.slice(0, files.indexOf(file))) run(db, earlier)
  db.exec(`
    INSERT INTO user (id, email, password_hash, created_at, updated_at) VALUES (1, 'a@example.com', 'x', 1, 1), (2, 'b@example.com', 'x', 1, 1);
    INSERT INTO series (id, user_id, name, publisher, frequency, release_day, start_number, last_released_number, followed, created_at, updated_at, anchor_number, anchor_on)
      VALUES (1, 1, 'Uno', 'Ed', 'monthly', 20, 470, 484, 1, 1, 2, 485, '2027-01-20'), (2, 1, 'Due', NULL, 'irregular', NULL, 1, NULL, 0, 1, 1, NULL, NULL),
      (3, 2, 'Tre', 'X', 'bimonthly', 31, 1, 10, 1, 1, 1, NULL, NULL);
    UPDATE series SET previous_series_id = 1 WHERE id = 2;
    INSERT INTO issue (id, series_id, number, suffix, title, skipped, created_at, updated_at)
      VALUES (1, 1, 470, '', NULL, 0, 1, 1), (2, 1, 471, 'bis', 'Titolo', 0, 1, 1), (3, 1, 472, '', NULL, 1, 1, 1), (4, 2, 1, '', NULL, 0, 1, 1), (5, 3, 7, '', NULL, 0, 1, 1);
    INSERT INTO issue_version (id, issue_id, label, purchased_on, price_cents, created_at, client_ref, photo_type, photo_at)
      VALUES (1, 1, NULL, '2026-12-01', 490, 1, NULL, 'image/webp', 111), (2, 1, 'Variant', NULL, NULL, 1, '123e4567-e89b-12d3-a456-426614174000', NULL, NULL),
      (3, 4, NULL, NULL, NULL, 1, NULL, 'image/jpeg', 222), (4, 5, NULL, NULL, NULL, 1, NULL, NULL, NULL);
    INSERT INTO calendar_token (user_id, token_hash, created_at) VALUES (1, 'h', 1);
  `)
  return db
}

const tables = ['user', 'series', 'issue', 'issue_version', 'calendar_token']
const rows = (db: DatabaseSync) => tables.map((table) => db.prepare(`SELECT * FROM ${table} ORDER BY 1`).all())

describe('migration 0005: yearly series', () => {
  const file = '0005_annual_frequency.sql'

  it('rebuilds series without losing issues, covers or links between series', () => {
    const db = databaseBefore(file)
    const before = rows(db)
    run(db, file)
    expect(rows(db)).toEqual(before)
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
    const leftovers = db.prepare("SELECT name FROM sqlite_master WHERE name IN ('keep_series', 'keep_issue', 'keep_issue_version', 'series_new', 'migration_check')")
    expect(leftovers.all()).toEqual([])
  })

  it('accepts annual and keeps the other rules of the table', () => {
    const db = databaseBefore(file)
    run(db, file)
    const add = (name: string, frequency: string) =>
      db.prepare('INSERT INTO series (user_id, name, frequency, created_at, updated_at) VALUES (1, ?, ?, 1, 1)').run(name, frequency)
    add('Speciale', 'annual')
    expect(() => add('Settimanale', 'weekly')).toThrow()
    expect(() => add('uno', 'monthly')).toThrow()
    // Foreign keys still act: deleting a series deletes its issues and covers, and unlinks the next series.
    db.exec('DELETE FROM series WHERE id = 1')
    expect(db.prepare('SELECT count(*) AS n FROM issue').get()).toEqual({ n: 2 })
    expect(db.prepare('SELECT count(*) AS n FROM issue_version').get()).toEqual({ n: 2 })
    expect(db.prepare('SELECT previous_series_id AS p FROM series WHERE id = 2').get()).toEqual({ p: null })
  })
})
