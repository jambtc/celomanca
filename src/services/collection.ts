import { compareKeys, type IssueKey } from '../lib/numbers'
import type { Frequency } from '../validation'

export type SeriesRow = {
  id: number
  name: string
  publisher: string | null
  frequency: Frequency
  release_day: number | null
  start_number: number
  last_released_number: number | null
  followed: number
  previous_series_id: number | null
  /** Expected release: number `anchor_number` on `anchor_on`; the next ones follow the frequency. */
  anchor_number: number | null
  anchor_on: string | null
  created_at: number
  updated_at: number
}

/** Issue row plus the number of versions I own. */
export type IssueRow = {
  id: number
  series_id: number
  number: number
  suffix: string
  title: string | null
  skipped: number
  versions: number
}

export type EntryState = 'owned' | 'missing' | 'skipped'

export type Entry = IssueKey & {
  state: EntryState
  issue: IssueRow | null
}

export type Summary = Record<EntryState, number>

export function stateOf(issue: Pick<IssueRow, 'versions' | 'skipped'> | null): EntryState {
  if (!issue) return 'missing'
  if (issue.versions > 0) return 'owned'
  return issue.skipped ? 'skipped' : 'missing'
}

/**
 * Every issue of a series I should know about: the regular numbers from start_number to the last
 * released one, plus any issue row outside that range (bis, older numbers I own). Sorted.
 */
export function computeEntries(series: Pick<SeriesRow, 'start_number' | 'last_released_number'>, issues: IssueRow[]): Entry[] {
  const byKey = new Map(issues.map((issue) => [`${issue.number} ${issue.suffix}`, issue]))
  const entries: Entry[] = []
  const last = series.last_released_number
  if (last !== null) {
    for (let number = series.start_number; number <= last; number++) {
      const issue = byKey.get(`${number} `) ?? null
      byKey.delete(`${number} `)
      entries.push({ number, suffix: '', state: stateOf(issue), issue })
    }
  }
  for (const issue of byKey.values()) {
    entries.push({ number: issue.number, suffix: issue.suffix, state: stateOf(issue), issue })
  }
  return entries.sort(compareKeys)
}

/** The latest missing numbers (oldest first) for the "still missing" row, and how many come before them. */
export function latestMissing<E extends IssueKey & { state: EntryState }>(entries: E[], limit: number): { shown: E[]; earlier: number } {
  const missing = entries.filter((entry) => entry.state === 'missing')
  const shown = missing.slice(-limit)
  return { shown, earlier: missing.length - shown.length }
}

/**
 * The number the keypad suggests: the one after the highest regular number I own, past those I marked
 * as not interested. With nothing owned yet, the first number of the collection.
 */
export function nextToBuy(series: Pick<SeriesRow, 'start_number'>, entries: (IssueKey & { state: EntryState })[]): number {
  let next = series.start_number
  for (const entry of entries) {
    if (entry.state === 'owned' && entry.suffix === '' && entry.number >= next) next = entry.number + 1
  }
  const skipped = new Set(entries.filter((entry) => entry.state === 'skipped' && entry.suffix === '').map((entry) => entry.number))
  while (skipped.has(next)) next++
  return next
}

export function summarize(entries: Entry[]): Summary {
  const summary: Summary = { owned: 0, missing: 0, skipped: 0 }
  for (const entry of entries) summary[entry.state]++
  return summary
}
