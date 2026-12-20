import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { it as catalog } from '../src/i18n/it'

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? sourceFiles(path) : /\.tsx?$/.test(name) ? [path] : []
  })
}

/** Literal messages passed to t(...): t('...') or t("..."). */
function usedMessages(): Set<string> {
  const messages = new Set<string>()
  for (const file of sourceFiles(join(import.meta.dirname, '../src'))) {
    const code = readFileSync(file, 'utf8')
    for (const match of code.matchAll(/\bt\(\s*(?:LOCALE\s*,\s*)?(['"])((?:\\.|(?!\1).)*)\1/g)) {
      messages.add(match[2]!.replace(/\\(['"])/g, '$1'))
    }
  }
  return messages
}

describe('Italian catalog', () => {
  it('translates every message used in the code', () => {
    const missing = [...usedMessages()].filter((message) => !(message in catalog))
    expect(missing).toEqual([])
  })

  it('keeps the placeholders of the source message', () => {
    for (const [source, translation] of Object.entries(catalog)) {
      const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
      expect(placeholders(translation), source).toEqual(placeholders(source))
    }
  })
})
