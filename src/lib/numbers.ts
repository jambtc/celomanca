/** An issue inside a series: number plus optional suffix ("418", "418 bis"). */
export type IssueKey = { number: number; suffix: string }

export const MAX_NUMBER = 99999
export const MAX_KEYS_PER_REQUEST = 5000

const SINGLE = /^(\d{1,5})$/
const RANGE = /^(\d{1,5})\s*-\s*(\d{1,5})$/
const WITH_SUFFIX = /^(\d{1,5})\s*([a-z]{1,10})$/
const URL_KEY = /^(\d{1,5})(?:-([a-z]{1,10}))?$/

export type ParseResult = { ok: true; keys: IssueKey[] } | { ok: false; reason: 'invalid' | 'too_many' }

/**
 * Parses a list typed by hand: "1-120, 125, 418 bis". Separators: comma, semicolon, new line.
 * Duplicates are dropped, order follows the input.
 */
export function parseIssueList(input: string): ParseResult {
  const tokens = input
    .toLowerCase()
    .split(/[,;\n]+/)
    .map((token) => token.trim().replace(/\s+/g, ' '))
    .filter((token) => token !== '')
  if (tokens.length === 0) return { ok: false, reason: 'invalid' }

  const seen = new Set<string>()
  const keys: IssueKey[] = []
  const add = (key: IssueKey): boolean => {
    const id = `${key.number} ${key.suffix}`
    if (!seen.has(id)) {
      seen.add(id)
      keys.push(key)
    }
    return keys.length <= MAX_KEYS_PER_REQUEST
  }

  for (const token of tokens) {
    let match = SINGLE.exec(token)
    if (match) {
      if (!add({ number: Number(match[1]), suffix: '' })) return { ok: false, reason: 'too_many' }
      continue
    }
    match = RANGE.exec(token)
    if (match) {
      const from = Number(match[1])
      const to = Number(match[2])
      if (from > to) return { ok: false, reason: 'invalid' }
      if (to - from + 1 > MAX_KEYS_PER_REQUEST) return { ok: false, reason: 'too_many' }
      for (let number = from; number <= to; number++) {
        if (!add({ number, suffix: '' })) return { ok: false, reason: 'too_many' }
      }
      continue
    }
    match = WITH_SUFFIX.exec(token)
    if (match) {
      if (!add({ number: Number(match[1]), suffix: match[2]! })) return { ok: false, reason: 'too_many' }
      continue
    }
    return { ok: false, reason: 'invalid' }
  }
  return { ok: true, keys }
}

/** "418" or "418 bis", for display. */
export function formatKey(key: IssueKey): string {
  return key.suffix === '' ? String(key.number) : `${key.number} ${key.suffix}`
}

/** "418" or "418-bis", for URLs. */
export function urlKey(key: IssueKey): string {
  return key.suffix === '' ? String(key.number) : `${key.number}-${key.suffix}`
}

export function parseUrlKey(value: string): IssueKey | null {
  const match = URL_KEY.exec(value)
  if (!match) return null
  return { number: Number(match[1]), suffix: match[2] ?? '' }
}

export function compareKeys(a: IssueKey, b: IssueKey): number {
  return a.number - b.number || (a.suffix < b.suffix ? -1 : a.suffix > b.suffix ? 1 : 0)
}
