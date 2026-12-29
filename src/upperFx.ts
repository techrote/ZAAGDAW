import { physical } from './parameters.ts'

// A parallel return tapped from each upper hit. The source is already in
// memory, but both effects use only its past. No latency is added to dry lanes.
export const defaultAux = () => ({ chorus: 0, harmony: 0, interval: 7, rate: 1.6 })
export type Aux = ReturnType<typeof defaultAux>
export type AuxInk = {
  chorus?: Float32Array
  harmony?: Float32Array
  phase?: Float32Array
}

// Reuse the private rate buffer as phase corrections to the legacy clock.
// Integrating before slicing keeps both taps turning through mute, Double
// and Upper roll. A negative value inherits the exact patch setting.
export function chorusPhase(rate: Float32Array | undefined, sr: number, base: number) {
  if (!rate) return
  let phase = 0
  for (let i = 0; i < rate.length; i++) {
    const speed = rate[i]
    rate[i] = phase
    if (speed >= 0) phase += ((physical('chorusRate', speed) - base) * 2 * Math.PI) / sr
  }
  return rate
}

function send(curve: Float32Array | undefined, i: number, base: number) {
  const amount = curve?.[i] ?? -1
  return amount < 0 ? base : amount
}

// Fourth-order Butterworth. Limit bandwidth before speeding up the read
// head, and remove low leakage after transposition.
function filter(x: Float32Array, hz: number, sr: number, high: boolean) {
  const w = (2 * Math.PI * hz) / sr,
    c = Math.cos(w)
  for (const q of [0.5411961, 1.306563]) {
    const a = Math.sin(w) / (2 * q),
      norm = 1 / (1 + a)
    const b0 = 0.5 * (1 + (high ? c : -c)) * norm,
      b1 = (high ? -2 : 2) * b0
    const a1 = -2 * c * norm,
      a2 = (1 - a) * norm
    let s = 0,
      t = 0
    for (let i = 0; i < x.length; i++) {
      const u = x[i],
        v = b0 * u + s
      s = b1 * u - a1 * v + t
      t = b0 * u - a2 * v
      x[i] = v
    }
  }
}

function read(x: Float32Array, pos: number) {
  if (pos < 0) return 0
  const a = Math.floor(pos),
    f = pos - a
  const u = x[a - 1] ?? 0,
    v = x[a],
    w = x[a + 1] ?? 0,
    z = x[a + 2] ?? 0
  return v + 0.5 * f * (w - u + f * (2 * u - 5 * v + 4 * w - z + f * (3 * (v - w) + z - u)))
}

// Both pitch heads must read the same part of a cycle during the crossfade.
// Find a coherent lag in the early sustain. Favour the nominal window when
// several harmonics fit, or when the upper is too noisy to estimate pitch.
export function pitchWindow(x: Float32Array, sr: number) {
  const nominal = 0.0165 * sr
  const max = Math.min(Math.round(0.029 * sr), Math.floor(x.length * 0.38))
  const min = Math.round(0.008 * sr)
  if (max <= min) return nominal * 2
  const width = Math.min(Math.floor(sr * 0.022), x.length - max - 2)
  const start = Math.min(Math.round(0.047 * sr), x.length - max - width - 2)
  const step = Math.max(1, Math.round(sr / 12000))
  function correlation(lag: number) {
    let dot = 0,
      xx = 0,
      yy = 0
    for (let i = start; i < start + width; i += step) {
      const a = x[i],
        b = x[i + lag]
      dot += a * b
      xx += a * a
      yy += b * b
    }
    return dot / Math.sqrt(xx * yy + 1e-20)
  }
  let best = 0.26,
    lag = 0
  for (let k = min; k <= max; k += step) {
    const similarity = correlation(k) - 0.045 * Math.abs(k / nominal - 1)
    if (similarity > best) {
      best = similarity
      lag = k
    }
  }
  if (!lag) return nominal * 2
  const centre = lag
  for (let k = centre - step; k <= Math.min(max, centre + step); k++) {
    const similarity = correlation(k)
    if (similarity > best) {
      best = similarity
      lag = k
    }
  }
  const a = correlation(lag - 1),
    b = correlation(lag),
    c = correlation(lag + 1)
  const slope = ((a - c) * 0.5) / (a - 2 * b + c || 1)
  return 2 * (lag + Math.max(-0.5, Math.min(0.5, slope)))
}

// Two complementary Hann windows hide each pitch head's delay reset.
// A separate pair of shallow, slowly drifting taps makes a mono chorus.
export function auxReturn(x: Float32Array, sr: number, at: number, fx: Aux, ink?: AuxInk, offset = 0) {
  const y = new Float32Array(x.length)
  const tau = 2 * Math.PI
  const ratio = 2 ** (fx.interval / 12)
  const base = 0.0018 * sr
  const harmonise = fx.harmony || ink?.harmony
  let band = x
  if (harmonise && ratio > 1) {
    band = x.slice()
    filter(band, (sr * 0.395) / ratio, sr, false)
  }
  const span = harmonise ? pitchWindow(band, sr) : 1
  for (let i = 0; i < x.length; i++) {
    let value = 0
    const frame = offset + i
    const chorus = send(ink?.chorus, frame, fx.chorus)
    const harmony = send(ink?.harmony, frame, fx.harmony)
    if (chorus) {
      const phase = (tau * fx.rate * (at + i)) / sr + (ink?.phase?.[frame] ?? 0)
      const a = read(x, i - sr * (0.009 + 0.0017 * Math.cos(phase)))
      const b = read(x, i - sr * (0.016 + 0.0021 * Math.sin(phase * 0.793 + 1.18)))
      value += chorus * (0.71 * a + 0.63 * b)
    }
    if (harmony) {
      const u = (i * (1 - ratio)) / span
      const phase = u - Math.floor(u),
        other = phase < 0.5 ? phase + 0.5 : phase - 0.5
      const gain = 0.5 - 0.5 * Math.cos(tau * phase)
      const a = read(band, i - base - span * phase)
      const b = read(band, i - base - span * other)
      value += harmony * 1.18 * (gain * a + (1 - gain) * b)
    }
    y[i] = value
  }
  filter(y, 225, sr, true)
  for (let i = 0; i < y.length; i++) {
    const t = Math.min(1, i / (0.014 * sr), (y.length - 1 - i) / (0.004 * sr))
    y[i] *= t * t * (3 - 2 * t)
  }
  return y
}
