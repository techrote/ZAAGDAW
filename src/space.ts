// An odd-symmetric pair has opposite phase on the two sides of the
// source frame. This lets the mid retain its colour and its position.
function pair(x: Float32Array, i: number, delay: number) {
  const k = Math.floor(delay),
    u = delay - k
  const dry = x[i - k] - x[i + k]
  const next = x[i - k - 1] - x[i + k + 1]
  return dry + u * (next - dry)
}

// Two opposite Butterworth passes remove low end without moving the
// return in time. Start at steady state to avoid an impulse on constant DC.
function highPass(x: Float32Array, start: number, end: number, sr: number) {
  const g = Math.tan((Math.PI * 340) / sr),
    norm = 1 / (1 + g * (Math.SQRT2 + g))
  for (const direction of [1, -1]) {
    const first = direction === 1 ? start : end - 1
    let s1 = 0,
      s2 = x[first]
    for (let i = first; i >= start && i < end; i += direction) {
      const high = norm * (x[i] - (Math.SQRT2 + g) * s1 - s2)
      const band = s1 + g * high
      s1 = band + g * high
      s2 += 2 * g * band
      x[i] = high
    }
  }
}

/** Derive S from the post-fader mono Upper FX lane. Origin is the first
 * frame on the performance clock. The caller keeps M unmodified and
 * monitors M + S on the left, M - S on the right. */
export function spread(upperFx: Float32Array, sr: number, width: number, origin = 0): Float32Array {
  if (!Number.isInteger(sr) || sr < 8000 || sr > 384000) throw new RangeError('Invalid sample rate')
  if (!(width >= 0 && width <= 1)) throw new RangeError('Invalid width')
  if (!Number.isSafeInteger(origin) || origin < 0) throw new RangeError('Invalid origin frame')
  const out = new Float32Array(upperFx.length)
  if (!width) return out
  const x = upperFx.slice()
  const ms = sr / 1000
  const clock = (2 * Math.PI) / sr
  // Never look across a cut. All four pairs fit within 3.6 milliseconds.
  // Fade both ends of each active span so there is no click at the boundary.
  const margin = Math.ceil(3.6 * ms) + 1
  let start = 0
  while (start < x.length) {
    while (start < x.length && x[start] === 0) start++
    let end = start
    while (end < x.length && x[end] !== 0) {
      if (!Number.isFinite(x[end])) throw new RangeError('Non-finite Upper FX sample')
      end++
    }
    if (end - start > 2 * margin) {
      highPass(x, start, end, sr)
      for (let i = start + margin; i < end - margin; i++) {
        const phase = (origin + i) * clock
        // Slow changes of read position keep narrow sustained tones from
        // sitting in a fixed comb notch. Both ears share one stereo motion.
        const s =
          0.38 * pair(x, i, ms * (0.127 + 0.024 * Math.sin(0.47 * phase))) -
          0.42 * pair(x, i, ms * (0.437 + 0.077 * Math.sin(0.31 * phase + 0.7))) +
          0.37 * pair(x, i, ms * (1.38 + 0.16 * Math.sin(0.23 * phase + 2.7))) -
          0.34 * pair(x, i, ms * (3.17 + 0.31 * Math.sin(0.17 * phase + 4.1)))
        const u = Math.min(1, (Math.min(i - start, end - 1 - i) - margin) / (1.8 * ms))
        out[i] = width * u * u * (3 - 2 * u) * s
      }
    }
    start = end
  }
  return out
}
