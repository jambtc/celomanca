import { describe, expect, it } from 'vitest'
import { MAX_QUEUED, outcome, photoForm, photoId, PURCHASE_PHOTO_URL, targetOf } from '../public/js/photo-queue.js'

const REF = '0f8fad5b-d9cb-469f-a165-70867728950e'

describe('photo queue', () => {
  it('sends a queued photo only to its version or to the photo of an offline purchase', () => {
    expect(targetOf({ kind: 'version', url: '/serie/3/numeri/481/versioni/7/foto' })).toBe('/serie/3/numeri/481/versioni/7/foto')
    expect(targetOf({ kind: 'version', url: '/serie/3/numeri/12-bis/versioni/7/foto' })).toBe('/serie/3/numeri/12-bis/versioni/7/foto')
    expect(targetOf({ kind: 'purchase', series: 3, key: '481', ref: REF })).toBe(PURCHASE_PHOTO_URL)
    for (const item of [
      { kind: 'version', url: 'https://elsewhere.example/serie/3/numeri/481/versioni/7/foto' },
      { kind: 'version', url: '/account/elimina' },
      { kind: 'version', url: '/serie/3/numeri/481/versioni/7/foto?x=1' },
      { kind: 'purchase', series: 3, key: '481', ref: 'abc' },
      { kind: 'purchase', series: '3', key: '481', ref: REF },
      { kind: 'other', url: '/serie/3/numeri/481/versioni/7/foto' },
      null,
    ]) {
      expect(targetOf(item)).toBeNull()
    }
  })

  it('keeps one photo per version or purchase', () => {
    expect(photoId({ kind: 'purchase', ref: REF })).toBe(`p:${REF}`)
    expect(photoId({ kind: 'version', url: '/serie/3/numeri/481/versioni/7/foto' })).toBe('v:/serie/3/numeri/481/versioni/7/foto')
    expect(MAX_QUEUED).toBe(10)
  })

  it('drops what the server refuses and keeps what may go through later', () => {
    expect(outcome(200)).toBe('sent')
    for (const status of [401, 403, 408, 429, 500, 503]) expect(outcome(status)).toBe('stop')
    for (const status of [400, 404, 409, 413, 415]) expect(outcome(status)).toBe('drop')
  })

  it('builds the form the server reads, from stored bytes too', async () => {
    const bytes = new Uint8Array([1, 2, 3]).buffer
    const form = photoForm({ cover: bytes, thumb: new Blob([new Uint8Array([4])]), extension: 'webp', title: 'TITOLO', price: '' }, { series: 3, key: '481', ref: REF })
    expect(form.get('series')).toBe('3')
    expect(form.get('ref')).toBe(REF)
    expect(form.get('title')).toBe('TITOLO')
    expect(form.has('price')).toBe(false)
    const cover = form.get('cover') as File
    expect(cover.name).toBe('cover.webp')
    expect(cover.type).toBe('image/webp')
    expect(new Uint8Array(await cover.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]))
    expect((form.get('thumb') as File).name).toBe('thumb.webp')
  })
})
