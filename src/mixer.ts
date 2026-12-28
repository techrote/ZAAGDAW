/** Offline ducking. Audio never moves on the time line, even with lookahead.
 * Detectors always tap the unmodified input. Multiple cuts to one target
 * compose in row order and a circular pair of keys never forms feedback.
 */
export type Lane = 'front' | 'body' | 'upper' | 'bus' | 'pluck' | 'pad' | 'sub' | 'tick' | 'sample' | 'aux'
export type Lanes = Record<Lane, Float32Array>
export type Route = {
  detector: Lane | 'return'
  target: Lane
  band: 'full' | 'low' | 'lowmid' | 'mid' | 'high'
  depth: number // maximum attenuation in dB, positive
  attack: number // milliseconds, one time constant
  hold: number
  release: number
  lookahead: number
  enabled: boolean
}

export function defaultRoutes(): Route[] {
  return [
    {
      detector: 'front',
      target: 'pad',
      band: 'lowmid',
      depth: 8,
      attack: 1,
      hold: 12,
      release: 48,
      lookahead: 3,
      enabled: true,
    },
    {
      detector: 'upper',
      target: 'pad',
      band: 'mid',
      depth: 5,
      attack: 7,
      hold: 9,
      release: 56,
      lookahead: 2,
      enabled: true,
    },
    {
      detector: 'pluck',
      target: 'upper',
      band: 'mid',
      depth: 8,
      attack: 2,
      hold: 14,
      release: 39,
      lookahead: 4,
      enabled: true,
    },
    // Leave 25 ms of recovery after the 8 ms marker and the hold. At the
    // default 1 ms release this reaches exact bypass before the arrival.
    {
      detector: 'return',
      target: 'upper',
      band: 'full',
      depth: 18,
      attack: 1,
      hold: 9,
      release: 1,
      lookahead: 42,
      enabled: false,
    },
  ]
}

// A second-order Butterworth in both directions has zero phase and -6 dB
// gain at crossover. Matching adjacent differences add up to the dry audio.
// Constant endpoint extension avoids inventing transients at a cut.
function lowpass(x: Float32Array, hz: number, sr: number): Float32Array {
  const k = Math.tan((Math.PI * hz) / sr)
  const d = 1 + Math.SQRT2 * k + k * k
  const b = (k * k) / d
  const a1 = (2 * (k * k - 1)) / d
  const a2 = (1 - Math.SQRT2 * k + k * k) / d
  const out = new Float32Array(x.length)
  for (const direction of [1, -1]) {
    const source = direction === 1 ? x : out
    const start = direction === 1 ? 0 : x.length - 1
    let z1 = (1 - b) * source[start],
      z2 = (b - a2) * source[start]
    for (let i = start; i >= 0 && i < x.length; i += direction) {
      const bx = b * source[i]
      const y = bx + z1
      z1 = 2 * bx - a1 * y + z2
      z2 = bx - a2 * y
      out[i] = y
    }
  }
  return out
}

const bands = {
  full: [0, 0],
  low: [0, 120],
  lowmid: [120, 500],
  mid: [500, 3200],
  high: [3200, 0],
} as const

function bandSignal(x: Float32Array, band: Route['band'], sr: number): Float32Array {
  const [lo, hi] = bands[band]
  const selected = hi ? lowpass(x, hi, sr) : lo ? x.slice() : x
  if (lo) {
    const below = lowpass(x, lo, sr)
    for (let i = 0; i < x.length; i++) selected[i] -= below[i]
  }
  return selected
}

const ranges = { depth: 36, attack: 150, hold: 300, release: 1000, lookahead: 50 }
export function validateRoute(r: Route) {
  for (const field of Object.keys(ranges) as (keyof typeof ranges)[]) {
    if (!Number.isFinite(r[field]) || r[field] < 0 || r[field] > ranges[field])
      throw new RangeError(`Invalid sidechain ${field} (0–${ranges[field]})`)
  }
  if (typeof r.enabled !== 'boolean' || !Object.hasOwn(bands, r.band))
    throw new RangeError('Invalid sidechain band or switch')
}

/** Treat inputs and returned arrays as read-only. Unaffected lanes and raw
 * detector taps are shared. Each removed signal is an additive difference,
 * so summing it back into that target restores the pre-route signal.
 */
export function duck(input: Lanes, marker: Float32Array, routes: Route[], sampleRate: number) {
  if (!Number.isFinite(sampleRate) || sampleRate < 8000) throw new RangeError('Invalid sample rate')
  const lanes = { ...input }
  const removed: Float32Array[] = []
  const detectors: Float32Array[] = []
  const length = marker.length
  const frames = (ms: number) => Math.round((ms * sampleRate) / 1000)
  const step = (ms: number) => (ms ? -Math.expm1(-1000 / (ms * sampleRate)) : 1)
  for (const r of routes) {
    validateRoute(r)
    const key = r.detector === 'return' ? marker : input[r.detector]
    const target = lanes[r.target]
    if (
      !(key instanceof Float32Array) ||
      !(target instanceof Float32Array) ||
      key.length !== length ||
      target.length !== length
    )
      throw new RangeError('Sidechain detector, target and return marker must align')
    detectors.push(key)
    const delta = new Float32Array(length)
    removed.push(delta)
    if (!r.enabled || !r.depth || !length) continue

    const lead = frames(r.lookahead)
    const attack = step(r.attack),
      release = step(r.release),
      hold = frames(r.hold)
    const amount = 1 - 10 ** (-r.depth / 20)
    let held = 0,
      left = 0,
      env = 0
    // Pre-roll the detector alone for any trigger inside the lookahead.
    // At the far edge extend the detector with silence, never a wrapped hit.
    let band: Float32Array | undefined
    let output: Float32Array | undefined
    for (let i = -lead; i < length; i++) {
      const level = i + lead < length ? Math.min(1, Math.abs(key[i + lead]) * 5) : 0
      if (level >= held) {
        held = level
        left = hold
      } else if (left > 0) left--
      else held = level
      env += (held - env) * (held > env ? attack : release)
      if (env < 1e-10) env = 0
      if (i < 0 || !env) continue
      band ??= bandSignal(target, r.band, sampleRate)
      output ??= target.slice()
      const wet = target[i] - amount * env * band[i]
      output[i] = wet
      delta[i] = target[i] - output[i]
    }
    if (output) lanes[r.target] = output
  }
  return { lanes, removed, detectors }
}
