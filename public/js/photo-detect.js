// Where the cover is in the photo, without the DOM (unit tested). The cover lies on a table or a cloth:
// the edges of the photo show that background, so the pixels unlike the stretch of edge nearest to them
// are the cover. The outline of those pixels votes for straight lines; the four lines that make the best
// cover-shaped quadrilateral are its sides, fitted closely, and where they meet are its corners.
// Meant for a reduced copy of the photo (about 480 pixels on the long side): fast on any phone.

/** Median of an array of numbers (copied, so the input stays as it is). */
function median(values) {
  const sorted = Float32Array.from(values).sort()
  return sorted.length ? sorted[sorted.length >> 1] : 0
}

/** Lightness and two colour axes (red against green, blue against yellow) of every pixel. */
function channels(data, count) {
  const light = new Float32Array(count)
  const redGreen = new Float32Array(count)
  const blueYellow = new Float32Array(count)
  for (let i = 0, p = 0; i < count; i++, p += 4) {
    const r = data[p]
    const g = data[p + 1]
    const b = data[p + 2]
    light[i] = (r + g + b) / 3
    redGreen[i] = r - g
    blueYellow[i] = b - (r + g) / 2
  }
  return [light, redGreen, blueYellow]
}

// Lightness counts less than colour: shadows and light falling across the cloth change it most.
const WEIGHTS = [0.5, 1, 1]
// How far from the background, in spreads of the background itself, a pixel must be to count as cover.
const FAR = 3
// The smallest spread allowed: a perfectly even background would otherwise make every speck a cover.
const MIN_SPREAD = [8, 4, 4]
// Stretches each edge of the photo is cut into: the light, and so the colour of the cloth, changes along it.
const STRETCHES = 8

/** Median colour and spread of the pixels in a box, for each of the three channels. */
function model(features, width, x0, y0, x1, y1) {
  const centre = []
  const spread = []
  features.forEach((feature, k) => {
    const sample = []
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) sample.push(feature[y * width + x])
    const middle = median(sample)
    centre.push(middle)
    spread.push(Math.max(median(sample.map((value) => Math.abs(value - middle))) * 1.4826, MIN_SPREAD[k]))
  })
  return { centre, spread }
}

/**
 * 1 where the pixel is unlike the background, 0 elsewhere. The background is seen along the four edges
 * of the photo, stretch by stretch: a pixel like any of the four stretches facing it is background.
 */
export function coverMask(image) {
  const { data, width, height } = image
  const count = width * height
  const features = channels(data, count)
  const band = Math.max(2, Math.round(Math.min(width, height) * 0.03))
  const across = (size, i) => [Math.floor((size * i) / STRETCHES), Math.floor((size * (i + 1)) / STRETCHES)]
  const top = []
  const bottom = []
  const left = []
  const right = []
  for (let i = 0; i < STRETCHES; i++) {
    const [x0, x1] = across(width, i)
    const [y0, y1] = across(height, i)
    top.push(model(features, width, x0, 0, x1, band))
    bottom.push(model(features, width, x0, height - band, x1, height))
    left.push(model(features, width, 0, y0, band, y1))
    right.push(model(features, width, width - band, y0, width, y1))
  }
  const mask = new Uint8Array(count)
  const limit = FAR * FAR
  for (let y = 0; y < height; y++) {
    const row = Math.min(STRETCHES - 1, Math.floor((y * STRETCHES) / height))
    for (let x = 0; x < width; x++) {
      const column = Math.min(STRETCHES - 1, Math.floor((x * STRETCHES) / width))
      const i = y * width + x
      let cover = 1
      for (const { centre, spread } of [top[column], bottom[column], left[row], right[row]]) {
        let sum = 0
        for (let k = 0; k < 3; k++) {
          const d = (features[k][i] - centre[k]) / spread[k]
          sum += WEIGHTS[k] * d * d
        }
        if (sum <= limit) {
          cover = 0
          break
        }
      }
      mask[i] = cover
    }
  }
  return mask
}

/** Erosion (all = true) or dilation with a square of side 2r+1, done row then column. */
function morph(mask, width, height, r, all) {
  const pass = (source, horizontal) => {
    const out = new Uint8Array(source.length)
    const outer = horizontal ? height : width
    const inner = horizontal ? width : height
    const at = horizontal ? (o, i) => o * width + i : (o, i) => i * width + o
    for (let o = 0; o < outer; o++) {
      let ones = 0
      // Sliding count of ones in the window [i - r, i + r], clipped to the photo.
      for (let i = 0; i < Math.min(r, inner); i++) ones += source[at(o, i)]
      for (let i = 0; i < inner; i++) {
        if (i + r < inner) ones += source[at(o, i + r)]
        if (i - r - 1 >= 0) ones -= source[at(o, i - r - 1)]
        const size = Math.min(i + r, inner - 1) - Math.max(i - r, 0) + 1
        out[at(o, i)] = all ? (ones === size ? 1 : 0) : ones > 0 ? 1 : 0
      }
    }
    return out
  }
  return pass(pass(mask, true), false)
}

/**
 * The groups of touching pixels big enough to be part of the cover (its patches of art may split it),
 * as one mask; specks are left out.
 */
function bigAreas(mask, width, minSize) {
  const label = new Int32Array(mask.length)
  const queue = new Int32Array(mask.length)
  const sizes = [0]
  let next = 0
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || label[start]) continue
    next++
    let head = 0
    let tail = 0
    queue[tail++] = start
    label[start] = next
    while (head < tail) {
      const i = queue[head++]
      const x = i % width
      const neighbours = [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]
      for (const n of neighbours) {
        if (n < 0 || n >= mask.length || !mask[n] || label[n]) continue
        label[n] = next
        queue[tail++] = n
      }
    }
    sizes.push(tail)
  }
  const out = new Uint8Array(mask.length)
  let size = 0
  for (let i = 0; i < mask.length; i++) {
    if (label[i] && sizes[label[i]] >= minSize) {
      out[i] = 1
      size++
    }
  }
  return { mask: out, size }
}

/** The pixels of the cover (mask) and how many they are. */
export function coverArea(image) {
  const { width, height } = image
  // Opening removes specks of the cloth; closing joins the nearby pieces of the cover.
  let mask = coverMask(image)
  mask = morph(morph(mask, width, height, 1, true), width, height, 1, false)
  const join = Math.max(1, Math.round(Math.min(width, height) / 80))
  mask = morph(morph(mask, width, height, join, false), width, height, join, true)
  return bigAreas(mask, width, width * height * 0.015)
}

/** First and last pixel set on each row and each column: the outline of the area. */
function outline(mask, width, height) {
  const points = []
  for (let y = 0; y < height; y++) {
    let first = -1
    let last = -1
    for (let x = 0; x < width; x++) {
      if (!mask[y * width + x]) continue
      if (first < 0) first = x
      last = x
    }
    if (first >= 0) points.push({ x: first + 0.5, y: y + 0.5 }, { x: last + 0.5, y: y + 0.5 })
  }
  for (let x = 0; x < width; x++) {
    let first = -1
    let last = -1
    for (let y = 0; y < height; y++) {
      if (!mask[y * width + x]) continue
      if (first < 0) first = y
      last = y
    }
    if (first >= 0) points.push({ x: x + 0.5, y: first + 0.5 }, { x: x + 0.5, y: last + 0.5 })
  }
  return points
}

const ANGLES = 180
const RHO_STEP = 2

/**
 * The straight lines most points lie on (Hough transform): angle in degrees (0-179), distance from the
 * top left corner, votes. A line is { x, y, dx, dy }: a point on it and its direction.
 */
export function strongLines(points, width, height, wanted = 10) {
  const diagonal = Math.hypot(width, height)
  const bins = Math.ceil((2 * diagonal) / RHO_STEP) + 1
  const votes = new Uint16Array(ANGLES * bins)
  const cos = []
  const sin = []
  for (let a = 0; a < ANGLES; a++) {
    cos.push(Math.cos((a * Math.PI) / ANGLES))
    sin.push(Math.sin((a * Math.PI) / ANGLES))
  }
  for (const p of points) {
    for (let a = 0; a < ANGLES; a++) votes[a * bins + Math.round((p.x * cos[a] + p.y * sin[a] + diagonal) / RHO_STEP)]++
  }
  const lines = []
  const least = Math.min(width, height) * 0.15
  const nearAngle = 8
  const nearRho = Math.ceil((diagonal * 0.04) / RHO_STEP)
  while (lines.length < wanted) {
    let best = 0
    for (let i = 1; i < votes.length; i++) if (votes[i] > votes[best]) best = i
    if (votes[best] < least) break
    const a = Math.floor(best / bins)
    const r = best % bins
    const rho = r * RHO_STEP - diagonal
    lines.push({ angle: a, votes: votes[best], x: rho * cos[a], y: rho * sin[a], dx: -sin[a], dy: cos[a] })
    // Silence the votes around it, across the 0/180 degree seam too (where the distance changes sign).
    for (let da = -nearAngle; da <= nearAngle; da++) {
      let aa = a + da
      let rr = r
      if (aa < 0 || aa >= ANGLES) {
        aa = (aa + ANGLES) % ANGLES
        rr = bins - 1 - r
      }
      for (let dr = -nearRho; dr <= nearRho; dr++) {
        const k = rr + dr
        if (k >= 0 && k < bins) votes[aa * bins + k] = 0
      }
    }
  }
  return lines
}

function intersect(a, b) {
  const det = a.dx * b.dy - a.dy * b.dx
  if (Math.abs(det) < 1e-9) return null
  const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / det
  return { x: a.x + a.dx * t, y: a.y + a.dy * t }
}

const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)

/** Top left first, then clockwise on screen (y grows downwards). */
export function orderCorners(corners) {
  const cx = corners.reduce((sum, p) => sum + p.x, 0) / corners.length
  const cy = corners.reduce((sum, p) => sum + p.y, 0) / corners.length
  const around = [...corners].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx))
  let first = 0
  around.forEach((p, i) => {
    if (p.x + p.y < around[first].x + around[first].y) first = i
  })
  return [...around.slice(first), ...around.slice(0, first)]
}

/** Plausible as a cover: big enough, convex, every angle near a right angle, inside the photo or nearly. */
export function plausible(corners, width, height) {
  let area = 0
  for (let i = 0; i < 4; i++) {
    const a = corners[i]
    const b = corners[(i + 1) % 4]
    area += a.x * b.y - b.x * a.y
  }
  if (Math.abs(area) / 2 < width * height * 0.15) return false
  for (let i = 0; i < 4; i++) {
    const prev = corners[(i + 3) % 4]
    const p = corners[i]
    const next = corners[(i + 1) % 4]
    const turn = cross(prev, p, next)
    if (turn <= 0) return false
    const angle = Math.atan2(turn, (prev.x - p.x) * (next.x - p.x) + (prev.y - p.y) * (next.y - p.y))
    if (angle < (60 * Math.PI) / 180 || angle > (120 * Math.PI) / 180) return false
  }
  // A little outside the photo is fine (a corner cut by the frame); far outside is a wrong guess.
  const margin = Math.max(width, height) * 0.04
  return corners.every((p) => p.x > -margin && p.y > -margin && p.x < width + margin && p.y < height + margin)
}

const angleGap = (a, b) => {
  const d = Math.abs(a - b) % ANGLES
  return Math.min(d, ANGLES - d)
}

/** The four lines, two nearly parallel pairs across each other, making the best-voted plausible cover. */
function bestQuad(lines, width, height) {
  let best = null
  let bestScore = 0
  const n = lines.length
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      for (let k = j + 1; k < n; k++)
        for (let l = k + 1; l < n; l++) {
          const four = [lines[i], lines[j], lines[k], lines[l]]
          for (const [a, b, c, d] of [
            [0, 1, 2, 3],
            [0, 2, 1, 3],
            [0, 3, 1, 2],
          ]) {
            const [p1, p2, q1, q2] = [four[a], four[b], four[c], four[d]]
            // Opposite sides nearly parallel (perspective tilts them a little), the pairs across each other.
            if (angleGap(p1.angle, p2.angle) > 25 || angleGap(q1.angle, q2.angle) > 25) continue
            if (angleGap(p1.angle, q1.angle) < 55) continue
            const corners = [intersect(p1, q1), intersect(q1, p2), intersect(p2, q2), intersect(q2, p1)]
            if (!corners.every(Boolean)) continue
            const ordered = orderCorners(corners)
            if (!plausible(ordered, width, height)) continue
            const score = p1.votes + p2.votes + q1.votes + q2.votes
            if (score > bestScore) {
              bestScore = score
              best = ordered
            }
          }
        }
  return best
}

/** Straight line through the points (least squares, either direction): a point on it and its direction. */
function fitLine(points) {
  let mx = 0
  let my = 0
  for (const p of points) {
    mx += p.x
    my += p.y
  }
  mx /= points.length
  my /= points.length
  let xx = 0
  let xy = 0
  let yy = 0
  for (const p of points) {
    const dx = p.x - mx
    const dy = p.y - my
    xx += dx * dx
    xy += dx * dy
    yy += dy * dy
  }
  const angle = Math.atan2(2 * xy, xx - yy) / 2
  return { x: mx, y: my, dx: Math.cos(angle), dy: Math.sin(angle) }
}

/**
 * Each side fitted closely to the outline points along its middle (the corners themselves are often
 * rounded or dog-eared), dropping points far from the median distance; the corners where the lines meet.
 */
function refine(corners, points, diagonal) {
  const lines = corners.map((a, i) => {
    const b = corners[(i + 1) % 4]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    const side = { x: a.x, y: a.y, dx: (b.x - a.x) / length, dy: (b.y - a.y) / length }
    let kept = points.filter((p) => {
      const t = ((p.x - a.x) * side.dx + (p.y - a.y) * side.dy) / length
      const off = Math.abs((p.x - a.x) * side.dy - (p.y - a.y) * side.dx)
      return t > 0.1 && t < 0.9 && off < diagonal * 0.015
    })
    if (kept.length < 8) return side
    let line = fitLine(kept)
    for (let round = 0; round < 3; round++) {
      const offsets = kept.map((p) => (p.x - line.x) * line.dy - (p.y - line.y) * line.dx)
      const middle = median(offsets)
      const closer = kept.filter((_, i) => Math.abs(offsets[i] - middle) < diagonal * 0.005)
      if (closer.length < 8) break
      kept = closer
      line = fitLine(kept)
    }
    return line
  })
  const refined = lines.map((line, i) => intersect(lines[(i + 3) % 4], line))
  return refined.every(Boolean) ? orderCorners(refined) : corners
}

/**
 * The four corners of the cover, top left first and clockwise, in the pixels of `image`
 * ({ data, width, height }, RGBA), clamped to the photo. Null when no cover stands out clearly.
 */
export function detectCorners(image) {
  const { width, height } = image
  const area = coverArea(image)
  if (area.size < width * height * 0.15) return null
  const points = outline(area.mask, width, height)
  const quad = bestQuad(strongLines(points, width, height), width, height)
  if (!quad) return null
  const refined = refine(quad, points, Math.hypot(width, height))
  const corners = plausible(refined, width, height) ? refined : quad
  return corners.map((p) => ({ x: Math.min(Math.max(p.x, 0), width), y: Math.min(Math.max(p.y, 0), height) }))
}
