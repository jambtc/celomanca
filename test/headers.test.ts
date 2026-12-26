import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Static files skip the Worker: their headers come from public/_headers, checked here.
const rules = readFileSync(join(import.meta.dirname, '../public/_headers'), 'utf8')
const block = (path: string): string[] => {
  const lines: string[] = rules.split('\n')
  const start = lines.indexOf(path)
  const end = lines.findIndex((line, index) => index > start && line.trim() === '')
  return lines.slice(start + 1, end === -1 ? undefined : end).map((line) => line.trim())
}

describe('static file headers', () => {
  it('send the same protections as the pages', () => {
    const all = block('/*')
    expect(all).toContain('Strict-Transport-Security: max-age=63072000; includeSubDomains')
    expect(all).toContain('X-Content-Type-Options: nosniff')
    expect(all).toContain('X-Frame-Options: DENY')
    const csp = all.find((line) => line.startsWith('Content-Security-Policy:')) ?? ''
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain("connect-src 'self'")
    expect(csp).not.toContain('wasm-unsafe-eval')
  })

  it('replace the policy, not add a second one, for the cover reading worker', () => {
    const tesseract = block('/vendor/tesseract/*')
    expect(tesseract[0]).toBe('! Content-Security-Policy')
    expect(tesseract.filter((line) => line.startsWith('Content-Security-Policy:'))).toHaveLength(1)
    expect(tesseract.join('\n')).toContain("'wasm-unsafe-eval'")
  })
})
