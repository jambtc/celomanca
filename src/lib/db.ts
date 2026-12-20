/** D1 constraint errors, recognised from the SQLite message. */
export function isUniqueViolation(error: unknown): boolean {
  return /UNIQUE constraint failed/i.test(String(error))
}

export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000)
}
