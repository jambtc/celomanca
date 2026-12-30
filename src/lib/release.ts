import type { Frequency } from '../validation'

/** The fields of a series that decide its release dates. */
export type ReleaseFields = {
  frequency: Frequency
  release_day: number | null
  start_number: number
  last_released_number: number | null
  anchor_number: number | null
  anchor_on: string | null
}

export type NextRelease = { number: number; on: string }

/** Highest number a series can reach (same bound as the database). */
const MAX_NUMBER = 99999

/** A day in Italy as YYYY-MM-DD; today by default. */
export function dayInItaly(date = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(date)
}

/** Months between two issues; null when the series has no regular rhythm. */
export function stepMonths(frequency: Frequency): number | null {
  if (frequency === 'monthly') return 1
  if (frequency === 'bimonthly') return 2
  if (frequency === 'annual') return 12
  return null
}

const pad = (value: number) => String(value).padStart(2, '0')

/** Day `day` of a month, held to its last day (31 = end of month, 30 in February = 28 or 29). */
function dayOf(year: number, month: number, day: number): string {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${year}-${pad(month)}-${pad(Math.min(day, last))}`
}

/** The same date `months` later, on `day` when given (else on the same day), held to the month's end. */
export function shiftMonths(isoDate: string, months: number, day: number | null): string {
  const [year, month, date] = isoDate.split('-').map(Number) as [number, number, number]
  const index = year * 12 + (month - 1) + months
  return dayOf(Math.floor(index / 12), (index % 12) + 1, day ?? date)
}

/** The first release day from today on: this month if it has not passed, otherwise the next one. */
export function firstExpected(releaseDay: number, today: string): string {
  const [year, month] = today.split('-').map(Number) as [number, number]
  const thisMonth = dayOf(year, month, releaseDay)
  return thisMonth >= today ? thisMonth : shiftMonths(`${year}-${pad(month)}-01`, 1, releaseDay)
}

/** Expected day of number `n`: known from the anchor on, never worked out backwards. */
export function expectedOn(series: ReleaseFields, n: number): string | null {
  if (series.anchor_number === null || series.anchor_on === null || n < series.anchor_number) return null
  if (n === series.anchor_number) return series.anchor_on
  const step = stepMonths(series.frequency)
  if (step === null) return null
  return shiftMonths(series.anchor_on, (n - series.anchor_number) * step, series.release_day)
}

/** The number after the last released one: the first of the collection when none is released yet. */
export function nextNumber(series: ReleaseFields): number | null {
  if (series.last_released_number !== null) return series.last_released_number + 1
  return series.anchor_number
}

export function nextRelease(series: ReleaseFields): NextRelease | null {
  const number = nextNumber(series)
  if (number === null || number > MAX_NUMBER) return null
  const on = expectedOn(series, number)
  return on === null ? null : { number, on }
}

export type CatchUp = Pick<ReleaseFields, 'last_released_number' | 'anchor_number' | 'anchor_on'>

/**
 * Brings a series up to `today`: an anchor from the release day when there is none yet, and "last
 * released" moved past every number whose expected day has come. Null when nothing changes.
 */
export function catchUp(series: ReleaseFields, today: string): CatchUp | null {
  let { anchor_number, anchor_on } = series
  const step = stepMonths(series.frequency)
  if (anchor_on === null && series.release_day !== null && step !== null && series.last_released_number !== null) {
    anchor_number = series.last_released_number + 1
    anchor_on = firstExpected(series.release_day, today)
  }
  const current = { ...series, anchor_number, anchor_on }
  let last = series.last_released_number
  let next = nextNumber(current)
  // The numbers between "last released" and the anchor have no date: the anchor decides for them.
  if (next !== null && anchor_number !== null && next < anchor_number) next = anchor_number
  for (let guard = 0; next !== null && next <= MAX_NUMBER && guard < 240; guard++, next++) {
    const on = expectedOn(current, next)
    if (on === null || on > today) break
    last = next
  }
  if (last === series.last_released_number && anchor_number === series.anchor_number && anchor_on === series.anchor_on) return null
  return { last_released_number: last, anchor_number, anchor_on }
}

/** "26 dicembre", with the year only when it is not the current one. */
export function longDate(isoDate: string, today: string): string {
  const sameYear = isoDate.slice(0, 4) === today.slice(0, 4)
  return new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }), timeZone: 'UTC' }).format(
    new Date(`${isoDate}T00:00:00Z`),
  )
}
