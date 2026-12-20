import { describe, expect, it } from 'vitest'
import { applyHomography, coverSize, fitLongSide, homography, startCorners, straighten } from '../public/js/photo-core.js'

const rgba = (...pixels: number[][]) => new Uint8ClampedArray(pixels.flat())

describe('photo geometry', () => {
  it('starts the corners a little inside the photo, clockwise from top left', () => {
    expect(startCorners(1000, 800)).toEqual([
      { x: 80, y: 64 },
      { x: 920, y: 64 },
      { x: 920, y: 736 },
      { x: 80, y: 736 },
    ])
  })

  it('reduces to the long side and never enlarges', () => {
    expect(fitLongSide(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 })
    expect(fitLongSide(4000, 3000, 320)).toEqual({ width: 320, height: 240 })
    expect(fitLongSide(300, 400, 1600)).toEqual({ width: 300, height: 400 })
  })

  it('measures a cover taken at an angle by its longer edges', () => {
    const size = coverSize([
      { x: 10, y: 0 },
      { x: 90, y: 10 },
      { x: 100, y: 130 },
      { x: 0, y: 120 },
    ])
    expect(size.width).toBeCloseTo(Math.hypot(100, 10))
    expect(size.height).toBeCloseTo(Math.hypot(10, 120))
  })

  it('finds the perspective that takes each corner where it belongs', () => {
    const from = [
      { x: 0, y: 0 },
      { x: 600, y: 0 },
      { x: 600, y: 900 },
      { x: 0, y: 900 },
    ]
    const to = [
      { x: 120, y: 80 },
      { x: 700, y: 140 },
      { x: 660, y: 1010 },
      { x: 90, y: 950 },
    ]
    const h = homography(from, to)!
    from.forEach((point, i) => {
      const mapped = applyHomography(h, point.x, point.y)
      expect(mapped.x).toBeCloseTo(to[i]!.x, 6)
      expect(mapped.y).toBeCloseTo(to[i]!.y, 6)
    })
  })

  it('gives up on corners that are not a shape', () => {
    const line = [0, 1, 2, 3].map((i) => ({ x: i * 10, y: i * 10 }))
    expect(homography(line, line)).toBeNull()
  })
})

describe('straightening', () => {
  it('copies the photo unchanged when the corners are the photo edges', () => {
    const source = { width: 2, height: 2, data: rgba([255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [9, 9, 9, 255]) }
    const corners = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 2 },
      { x: 0, y: 2 },
    ]
    expect([...straighten(source, corners, 2, 2)!]).toEqual([...source.data])
  })

  it('turns the cover upright when the corners say so', () => {
    // A photo one pixel tall: A then B. Corners taken a quarter turn round: the result stands up, B above A.
    const source = { width: 2, height: 1, data: rgba([10, 10, 10, 255], [200, 200, 200, 255]) }
    const corners = [
      { x: 2, y: 0 },
      { x: 2, y: 1 },
      { x: 0, y: 1 },
      { x: 0, y: 0 },
    ]
    expect([...straighten(source, corners, 1, 2)!]).toEqual([200, 200, 200, 255, 10, 10, 10, 255])
  })
})
