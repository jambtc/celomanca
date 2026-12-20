import { formatKey, urlKey, type IssueKey } from '../lib/numbers'
import type { Entry, EntryState, SeriesRow } from './collection'

export type LookupNote = 'beyond_last' | 'before_start' | null

export type LookupAnswer = {
  key: IssueKey
  state: EntryState
  /** Labels of the versions owned (covers). */
  versions: string[]
  /** Thumbnail addresses of the covers I photographed. */
  photos: string[]
  note: LookupNote
}

type PerEntry = (entry: Entry) => string[]
const none: PerEntry = () => []

/** "481" or "481 bis" typed on the keypad; null when it is not a number. */
export function parseLookup(value: string | undefined): IssueKey | null {
  if (value === undefined) return null
  const match = /^\s*(\d{1,5})\s*([a-zA-Z]{1,10})?\s*$/.exec(value)
  if (!match) return null
  return { number: Number(match[1]), suffix: (match[2] ?? '').toLowerCase() }
}

/**
 * Ce l'ho / manca for one number. A number the list does not know is missing, with a note when it is
 * past the last one released or before the start of the collection.
 */
export function lookup(
  series: Pick<SeriesRow, 'start_number' | 'last_released_number'>,
  entries: Entry[],
  key: IssueKey,
  versionLabels: PerEntry = none,
  photos: PerEntry = none,
): LookupAnswer {
  const entry = entries.find((candidate) => candidate.number === key.number && candidate.suffix === key.suffix)
  if (entry) {
    const owned = entry.state === 'owned'
    return { key, state: entry.state, versions: owned ? versionLabels(entry) : [], photos: owned ? photos(entry) : [], note: null }
  }
  let note: LookupNote = null
  if (key.suffix === '' && key.number < series.start_number) note = 'before_start'
  else if (key.suffix === '' && (series.last_released_number === null || key.number > series.last_released_number)) note = 'beyond_last'
  return { key, state: 'missing', versions: [], photos: [], note }
}

/** s: state, v: version labels, p: thumbnail addresses (only when there are some). */
export type ClientEntry = { s: 'o' | 'm' | 'k'; v: string[]; p?: string[] }

export type LookupData = {
  start: number
  last: number | null
  entries: Record<string, ClientEntry>
  /** Where "Comprato" / "Aggiungi versione" post to, or null on the demo. */
  actionBase: string | null
  text: Record<string, string>
}

const CODES: Record<EntryState, ClientEntry['s']> = { owned: 'o', missing: 'm', skipped: 'k' }

/** Entries keyed by URL key ("481", "418-bis"), in the compact form the scripts read. */
export function clientEntries(entries: Entry[], versionLabels: PerEntry, photos: PerEntry = none): Record<string, ClientEntry> {
  const map: Record<string, ClientEntry> = {}
  for (const entry of entries) {
    const owned = entry.state === 'owned'
    const item: ClientEntry = { s: CODES[entry.state], v: owned ? versionLabels(entry) : [] }
    const thumbs = owned ? photos(entry) : []
    if (thumbs.length > 0) item.p = thumbs
    map[urlKey(entry)] = item
  }
  return map
}

/** The same list for the keypad script, so the answer appears without a round trip. */
export function lookupData(
  series: Pick<SeriesRow, 'start_number' | 'last_released_number'>,
  entries: Entry[],
  versionLabels: PerEntry,
  actionBase: string | null,
  text: Record<string, string>,
  photos: PerEntry = none,
): LookupData {
  return { start: series.start_number, last: series.last_released_number, entries: clientEntries(entries, versionLabels, photos), actionBase, text }
}

export type OfflineSeries = { id: number; name: string; start: number; last: number | null; entries: Record<string, ClientEntry> }

/** What the phone keeps for the newsstand without network: followed series only. */
export type OfflineData = { format: 1; user: number; at: string; series: OfflineSeries[] }

/** JSON safe to place inside a <script type="application/json"> element. */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
}

export { formatKey }
