import { describe, expect, it } from 'vitest'
import { detectCorners, orderCorners, plausible } from '../public/js/photo-detect.js'

type Point = { x: number; y: number }

/** Small repeatable random numbers. */
function random(seed: number) {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

const inside = (p: Point, quad: Point[]) =>
  quad.every((a, i) => {
    const b = quad[(i + 1) % 4]!
    return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= 0
  })

/**
 * A photo as the phone would take it: a cloth whose colour drifts with the light, and a cover (white
 * rim, blocks of art in many colours, some as dark or green as the cloth) seen a little askew.
 */
function photo(width: number, height: number, cover: Point[]) {
  const next = random(7)
  const blocks = Array.from({ length: 40 }, () => [next() * 255, next() * 255, next() * 255])
  blocks[3] = [70, 110, 40]
  blocks[11] = [20, 20, 30]
  const rim: Point[] = cover.map((p) => p)
  const cx = cover.reduce((s, p) => s + p.x, 0) / 4
  const cy = cover.reduce((s, p) => s + p.y, 0) / 4
  const art = cover.map((p) => ({ x: cx + (p.x - cx) * 0.94, y: cy + (p.y - cy) * 0.94 }))
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4
      const p = { x: x + 0.5, y: y + 0.5 }
      let rgb: number[]
      if (inside(p, art)) rgb = blocks[(Math.floor(x / 23) * 7 + Math.floor(y / 19) * 3) % blocks.length]!
      else if (inside(p, rim)) rgb = [235, 232, 225]
      else {
        // Green cloth turning beige towards the bottom, with a little grain.
        const light = y / height
        const grain = (next() - 0.5) * 16
        rgb = [120 + 60 * light + grain, 150 + 20 * light + grain, 70 + 30 * light + grain]
      }
      data[o] = rgb[0]!
      data[o + 1] = rgb[1]!
      data[o + 2] = rgb[2]!
      data[o + 3] = 255
    }
  }
  return { data, width, height }
}

const near = (found: Point[] | null, expected: Point[], tolerance: number) => {
  expect(found).not.toBeNull()
  found!.forEach((p, i) => {
    expect(Math.abs(p.x - expected[i]!.x)).toBeLessThan(tolerance)
    expect(Math.abs(p.y - expected[i]!.y)).toBeLessThan(tolerance)
  })
}

describe('cover corners', () => {
  it('finds a cover seen askew, top left first and clockwise', () => {
    const cover = [
      { x: 52, y: 40 },
      { x: 300, y: 55 },
      { x: 312, y: 430 },
      { x: 35, y: 418 },
    ]
    near(detectCorners(photo(360, 480, cover)), cover, 4)
  })

  it('finds a cover lying across a photo taken sideways', () => {
    const cover = [
      { x: 30, y: 25 },
      { x: 445, y: 35 },
      { x: 440, y: 330 },
      { x: 25, y: 322 },
    ]
    near(detectCorners(photo(480, 360, cover)), cover, 4)
  })

  it('gives up on a photo with no cover in it', () => {
    expect(detectCorners(photo(360, 480, [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]))).toBeNull()
  })

  it('orders corners from the top left, clockwise on screen', () => {
    expect(orderCorners([{ x: 10, y: 90 }, { x: 90, y: 10 }, { x: 5, y: 5 }, { x: 95, y: 95 }])).toEqual([
      { x: 5, y: 5 },
      { x: 90, y: 10 },
      { x: 95, y: 95 },
      { x: 10, y: 90 },
    ])
  })

  it('accepts only big, convex, nearly square-cornered shapes inside the photo', () => {
    const square = [{ x: 10, y: 10 }, { x: 90, y: 10 }, { x: 90, y: 90 }, { x: 10, y: 90 }]
    expect(plausible(square, 100, 100)).toBe(true)
    expect(plausible([{ x: 10, y: 10 }, { x: 20, y: 10 }, { x: 20, y: 20 }, { x: 10, y: 20 }], 100, 100)).toBe(false)
    expect(plausible([{ x: 10, y: 10 }, { x: 90, y: 10 }, { x: 50, y: 40 }, { x: 10, y: 90 }], 100, 100)).toBe(false)
    expect(plausible([{ x: 10, y: 10 }, { x: 190, y: 10 }, { x: 190, y: 90 }, { x: 10, y: 90 }], 100, 100)).toBe(false)
  })
})
