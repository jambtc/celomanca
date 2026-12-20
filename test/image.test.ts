import { describe, expect, it } from 'vitest'
import { imageType } from '../src/lib/image'

const bytes = (...values: (number | string)[]) => new Uint8Array(values.flatMap((value) => (typeof value === 'string' ? [...value].map((c) => c.charCodeAt(0)) : [value])))

describe('uploaded image type', () => {
  it('recognises WebP and JPEG from their first bytes', () => {
    expect(imageType(bytes('RIFF', 0, 0, 0, 0, 'WEBP', 'VP8 '))).toBe('image/webp')
    expect(imageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg')
  })

  it('refuses everything else, whatever the name says', () => {
    expect(imageType(bytes('RIFF', 0, 0, 0, 0, 'WAVE'))).toBeNull()
    expect(imageType(bytes(0x89, 'PNG'))).toBeNull()
    expect(imageType(bytes('<svg'))).toBeNull()
    expect(imageType(bytes())).toBeNull()
  })
})
