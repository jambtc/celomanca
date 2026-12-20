/** "3,90" / "3.90" / "€ 4" -> cents; null when not a price. */
export function parsePriceCents(value: string): number | null {
  const cleaned = value.replace(/€/g, '').replace(/\s+/g, '')
  const match = /^(\d{1,5})(?:[.,](\d{1,2}))?$/.exec(cleaned)
  if (!match) return null
  const decimals = (match[2] ?? '').padEnd(2, '0')
  return Number(match[1]) * 100 + Number(decimals)
}

/** 390 -> "€ 3,90". */
export function formatPrice(cents: number): string {
  return `€ ${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`
}

/** 580 -> "5,80": a price as it is typed in a form field. */
export function priceInput(cents: number): string {
  return `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`
}

/** "2026-12-19" -> "19/12/2026". */
export function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-')
  return `${day}/${month}/${year}`
}

/** A real calendar day (2026-02-30 is refused). */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}
