import type { DriveInk } from './lanes.ts'

/** Offline, delay-compensated nonlinear stage. No gain normalisation or clipping of the dry path. */
export type Drive = {
  drive: number
  fold: number
  bias: number
  emphasis: number
  air: number
  mix: number
  routing: 'dry' | 'upper' | 'band' | 'joint'
  oversample: 1 | 2 | 4 | 8
}

const kernels = new Map<number, Float64Array>()

// Polyphase half-band FIR. Original samples are copied exactly. At the odd phases
// either side of the centre the taps are symmetric; adjacent even taps vanish.
function kernel(half: number) {
  const previous = kernels.get(half)
  if (previous) return previous
  const taps = new Float64Array(half)
  let norm = 0
  for (let i = 0; i < half; i++) {
    const d = 2 * i + 1
    const angle = (Math.PI * d) / (2 * half)
    const blackman = 0.42 + 0.5 * Math.cos(angle) + 0.08 * Math.cos(2 * angle)
    taps[i] = ((i % 2 ? -1 : 1) * blackman) / d
    norm += 2 * taps[i]
  }
  for (let i = 0; i < half; i++) taps[i] /= norm
  kernels.set(half, taps)
  return taps
}

function changeRate(x: Float32Array, up: boolean, h: Float64Array) {
  const n = up ? x.length : x.length / 2
  const y = new Float32Array(up ? n * 2 : n)
  const step = up ? 1 : 2
  const last = x.length - 1
  const half = h.length
  for (let i = 0; i < n; i++) {
    const k = i * step
    let v = 0
    // Constant extension on both sides. The downsampler is centred on original frames.
    if (i >= half && i < n - half) {
      for (let j = 0; j < half; j++) v += h[j] * (x[k - step * j + 1 - step] + x[k + step * j + 1])
    } else {
      for (let j = 0; j < half; j++) {
        v += h[j] * (x[Math.max(0, k - step * j + 1 - step)] + x[Math.min(last, k + step * j + 1)])
      }
    }
    if (up) {
      y[2 * i] = x[i]
      y[2 * i + 1] = v
    } else y[i] = 0.5 * (v + x[k])
  }
  return y
}

// A second, optional knee after the three gated kick layers meet. Only
// return the difference: this lets the mixer keep the front, low and
// upper on their original stems. A zero sample never wakes up a cut tail.
export function pressureDelta(
  x: Float32Array,
  amount: number,
  limit: number,
  factor: number,
  mix?: Float32Array,
  pressure?: Float32Array,
) {
  const taps = kernel(16)
  let hi = factor === 1 ? x.slice() : x
  for (let r = 1; r < factor; r *= 2) hi = changeRate(hi, true, taps)
  const knee = limit * 0.76,
    room = limit - knee
  for (let i = 0; i < hi.length; i++) {
    const a = Math.abs(hi[i]) - knee
    const depthAtFrame = pressure ? control(pressure, i / factor) : amount
    const depth = mix ? depthAtFrame * Math.min(1, 2 * control(mix, i / factor)) : depthAtFrame
    hi[i] = a > 0 ? Math.sign(hi[i]) * depth * (room * Math.tanh(a / room) - a) : 0
  }
  for (let r = factor; r > 1; r /= 2) hi = changeRate(hi, false, taps)
  for (let k = 0; k < x.length; k++) if (x[k] === 0) hi[k] = 0
  return hi
}

// Smooth asymmetric bend around the input bias, followed by a controllable parallel fold.
function knee(x: number) {
  return (x * (27 + x * x)) / (27 + 9 * x * x)
}

// Interpolate parameters at the waveshaper rate, on the original clock.
// In particular, do not feed staircase bias into an asymmetric fold.
function control(curve: Float32Array, frame: number) {
  const k = Math.floor(frame)
  return k + 1 < curve.length ? curve[k] + (curve[k + 1] - curve[k]) * (frame - k) : curve[k]
}

/** Standalone waveshaper. Extra controls let scripts/alias.ts compare interpolation kernels. */
export function shape(x: Float32Array, v: Drive, factor: number = v.oversample, half = 24, ink?: DriveInk) {
  if (![1, 2, 4, 8, 16, 32].includes(factor)) throw new RangeError('Unsupported oversampling factor')
  const h = kernel(half)
  let y = factor === 1 ? x.slice() : x
  for (let r = 1; r < factor; r *= 2) y = changeRate(y, true, h)
  let gain = 2.8 * Math.pow(10, v.drive * 0.98)
  let bias = (v.bias - 0.5) * 1.55
  let zero = knee(bias)
  let folding = v.fold
  let foldZero = Math.sin(bias)
  const scale = v.routing === 'joint' ? 0.51 : 0.23
  for (let i = 0; i < y.length; i++) {
    if (ink) {
      const frame = i / factor
      if (ink.drive) gain = 2.8 * Math.pow(10, control(ink.drive, frame) * 0.98)
      if (ink.fold) folding = control(ink.fold, frame)
      if (ink.bias) {
        bias = (control(ink.bias, frame) - 0.5) * 1.55
        zero = knee(bias)
        foldZero = Math.sin(bias)
      }
    }
    const fold = folding * 0.72
    const input = y[i] * gain
    const saturated = knee(Math.max(-3, Math.min(3, input + bias))) - zero
    const folded = fold ? Math.sin(input * (1 + folding) + bias) - foldZero : 0
    y[i] = scale * (saturated + fold * (folded - saturated))
  }
  for (let r = factor; r > 1; r /= 2) y = changeRate(y, false, h)
  return y
}

/** Two-pass Butterworth. Offline compensation allows a true identity dry path. */
function filter(x: Float32Array, hz: number, sr: number, high: boolean) {
  const g = Math.tan((Math.PI * hz) / sr)
  const d = 1 / (1 + Math.SQRT2 * g + g * g)
  const b0 = high ? d : d * g * g
  const b1 = high ? -2 * b0 : 2 * b0
  const a1 = 2 * (g * g - 1) * d
  const a2 = (1 - Math.SQRT2 * g + g * g) * d
  for (const step of [1, -1]) {
    let s1 = 0,
      s2 = 0
    for (let i = step > 0 ? 0 : x.length - 1; i >= 0 && i < x.length; i += step) {
      const sample = x[i]
      const y = b0 * sample + s1
      s1 = b1 * sample - a1 * y + s2
      s2 = b0 * sample - a2 * y
      x[i] = y
    }
  }
}

function shelf(x: Float32Array, amount: number, hz: number, sr: number, curve?: Float32Array) {
  if (!curve && amount === 0.5) return
  const gain = Math.pow(10, (amount - 0.5) * 0.98) - 1
  const alpha = 1 - Math.exp((-2 * Math.PI * hz) / sr)
  let low = 0
  for (let i = 0; i < x.length; i++) {
    low += alpha * (x[i] - low)
    const g = curve ? Math.pow(10, (curve[i] - 0.5) * 0.98) - 1 : gain
    x[i] += g * (x[i] - low)
  }
}

function bandpass(x: Float32Array, sr: number) {
  filter(x, 460, sr, true)
  filter(x, 5600, sr, false)
}

/** Return only the effect difference. The caller keeps its unmodified source. */
export function driveDelta(x: Float32Array, v: Drive, sr: number, carrier?: Float32Array, ink?: DriveInk) {
  if ((!v.mix && !ink?.mix) || v.routing === 'dry') return new Float32Array(x.length)
  if (carrier && carrier.length !== x.length)
    throw new RangeError('Drive carrier must align with the selected signal')
  const local = v.routing === 'band'
  const selected = local ? x.slice() : x
  if (local) bandpass(selected, sr)
  const input = selected.slice()
  shelf(input, v.emphasis, 1250, sr, ink?.emphasis)
  // F(x + k) - F(k) leaves the cross-products without printing the
  // distorted body into the top. Both passes use identical FIR stages.
  if (carrier) for (let i = 0; i < input.length; i++) input[i] += carrier[i]
  const y = shape(input, v, v.oversample, 24, ink)
  if (carrier) {
    const floor = shape(carrier, v, v.oversample, 24, ink)
    for (let i = 0; i < y.length; i++) y[i] -= floor[i]
  }
  shelf(y, v.air, 3500, sr, ink?.air)
  for (let i = 0; i < x.length; i++) y[i] = (ink?.mix?.[i] ?? v.mix) * (y[i] - selected[i])
  // Re-confine intermodulation products after processing, without refiltering the dry path.
  if (local) bandpass(y, sr)
  else filter(y, v.routing === 'joint' ? 16 : 165, sr, true)
  return y
}
