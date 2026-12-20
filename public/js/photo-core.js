// Geometry of the cover photo, without the DOM (unit tested): where the corners start, the size of
// the straightened cover, and the perspective correction from the four corners to a rectangle.

/** Corners in order: top left, top right, bottom right, bottom left. Start a little inside the photo. */
export function startCorners(width, height, inset = 0.08) {
  const x0 = width * inset
  const y0 = height * inset
  const x1 = width * (1 - inset)
  const y1 = height * (1 - inset)
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ]
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

/** Width and height of the cover as it would look scanned: the longer of each pair of opposite edges. */
export function coverSize(corners) {
  const [tl, tr, br, bl] = corners
  return { width: Math.max(distance(tl, tr), distance(bl, br)), height: Math.max(distance(tl, bl), distance(tr, br)) }
}

/** Scaled so the long side is at most `side`; never enlarged (a small photo stays as it is). */
export function fitLongSide(width, height, side) {
  const scale = Math.min(1, side / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** Solves a square linear system (Gaussian elimination with partial pivoting). Null if singular. */
function solve(matrix, values) {
  const n = values.length
  const a = matrix.map((row, i) => [...row, values[i]])
  for (let col = 0; col < n; col++) {
    let pivot = col
    for (let row = col + 1; row < n; row++) if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row
    if (Math.abs(a[pivot][col]) < 1e-12) return null
    ;[a[col], a[pivot]] = [a[pivot], a[col]]
    for (let row = 0; row < n; row++) {
      if (row === col) continue
      const factor = a[row][col] / a[col][col]
      for (let k = col; k <= n; k++) a[row][k] -= factor * a[col][k]
    }
  }
  return a.map((row, i) => row[n] / row[i])
}

/**
 * Perspective transform taking each point of `from` to the matching point of `to` (four pairs).
 * Returns the eight coefficients, or null when the points do not form a usable shape.
 */
export function homography(from, to) {
  const rows = []
  const values = []
  for (let i = 0; i < 4; i++) {
    const { x: u, y: v } = from[i]
    const { x, y } = to[i]
    rows.push([u, v, 1, 0, 0, 0, -u * x, -v * x])
    values.push(x)
    rows.push([0, 0, 0, u, v, 1, -u * y, -v * y])
    values.push(y)
  }
  return solve(rows, values)
}

export function applyHomography(h, u, v) {
  const w = h[6] * u + h[7] * v + 1
  return { x: (h[0] * u + h[1] * v + h[2]) / w, y: (h[3] * u + h[4] * v + h[5]) / w }
}

/**
 * The straightened cover: for each pixel of the result, the matching point of the photo, read with
 * bilinear interpolation. `source` is { data, width, height } (RGBA). Null if the corners are unusable.
 */
export function straighten(source, corners, width, height) {
  const target = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ]
  const h = homography(target, corners)
  if (!h) return null
  const out = new Uint8ClampedArray(width * height * 4)
  const { data, width: sw, height: sh } = source
  const maxX = sw - 1
  const maxY = sh - 1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = applyHomography(h, x + 0.5, y + 0.5)
      const fx = Math.min(Math.max(p.x - 0.5, 0), maxX)
      const fy = Math.min(Math.max(p.y - 0.5, 0), maxY)
      const x0 = Math.floor(fx)
      const y0 = Math.floor(fy)
      const x1 = Math.min(x0 + 1, maxX)
      const y1 = Math.min(y0 + 1, maxY)
      const ax = fx - x0
      const ay = fy - y0
      const i00 = (y0 * sw + x0) * 4
      const i10 = (y0 * sw + x1) * 4
      const i01 = (y1 * sw + x0) * 4
      const i11 = (y1 * sw + x1) * 4
      const o = (y * width + x) * 4
      for (let c = 0; c < 4; c++) {
        const top = data[i00 + c] * (1 - ax) + data[i10 + c] * ax
        const bottom = data[i01 + c] * (1 - ax) + data[i11 + c] * ax
        out[o + c] = top * (1 - ay) + bottom * ay
      }
    }
  }
  return out
}
