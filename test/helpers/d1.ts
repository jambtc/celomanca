import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'

/**
 * Minimal in-memory D1 for unit tests: node:sqlite with all migrations applied and foreign keys
 * enforced (as in D1). Covers prepare/bind/first/all/run/batch; write results carry meta.changes.
 */
export function createTestD1(): D1Database {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  const dir = join(import.meta.dirname, '../../migrations')
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.sql')).sort()) {
    sqlite.exec(readFileSync(join(dir, file), 'utf8'))
  }

  const returnsRows = (sql: string) => /^\s*(SELECT|WITH)\b/i.test(sql) || /\bRETURNING\b/i.test(sql)

  const statement = (sql: string, params: SQLInputValue[] = []) => {
    const run = async () => {
      const info = sqlite.prepare(sql).run(...params)
      return { success: true, results: [], meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } }
    }
    const all = async <T>() => ({ results: sqlite.prepare(sql).all(...params) as T[], success: true, meta: {} })
    return {
      bind: (...values: unknown[]) => statement(sql, values as SQLInputValue[]),
      first: async <T>() => (sqlite.prepare(sql).get(...params) ?? null) as T | null,
      all,
      run,
      batchRun: () => (returnsRows(sql) ? all() : run()),
    }
  }

  return {
    prepare: (sql: string) => statement(sql),
    // Like D1: one transaction for the whole batch.
    batch: async (statements: { batchRun: () => Promise<unknown> }[]) => {
      sqlite.exec('BEGIN')
      try {
        const results = []
        for (const stmt of statements) results.push(await stmt.batchRun())
        sqlite.exec('COMMIT')
        return results
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  } as unknown as D1Database
}
