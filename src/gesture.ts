import { inkAt, type InkSpan } from './lanes.ts'

export type Gesture = {
  resonance: number[]
  grit: number[]
  articulation: number[]
  pitch?: number[] // upper oscillator offsets in semitones
}

export type GestureSpan = { start: number; end: number; gesture: Gesture; repeats: number; ink?: InkSpan }

export function neutralGesture(): Gesture {
  return { resonance: [0.5, 0.5, 0.5, 0.5], grit: [0.5, 0.5, 0.5, 0.5], articulation: [0, 0, 0, 0] }
}

function smooth(x: number) {
  return x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)
}

function point(curve: number[], pos: number) {
  const k = Math.min(2, Math.floor(pos))
  return curve[k] + (curve[k + 1] - curve[k]) * smooth(pos - k)
}

/** Bend the upper oscillator in semitones on the existing gesture clock.
 * Leave the attack exciter unchanged. On a Hold the entire beat belongs to
 * the continuing oscillator. A small slew smooths joins between drawn lines. */
export function upperBends(spans: GestureSpan[] | undefined, n: number, sr: number, protect: number) {
  if (!spans?.some((s) => s.ink?.lanes.pitch || s.gesture.pitch?.some((x) => x !== 0))) return
  const offsets = new Float32Array(n)
  for (const {
    start,
    end,
    ink,
    gesture: { pitch },
  } of spans) {
    if (ink?.lanes.pitch) {
      for (let i = Math.max(start, protect); i < Math.min(end, n); i++)
        offsets[i] = 14 * (inkAt(ink, 'pitch', i) - 0.5)
      continue
    }
    if (!pitch) continue
    if (pitch.length !== 4 || !pitch.every((v) => Number.isFinite(v) && Math.abs(v) <= 7))
      throw RangeError('Invalid upper pitch gesture')
    const a = Math.max(protect, start),
      b = Math.min(end, n)
    for (let i = a; i < b; i++) offsets[i] = point(pitch, (3 * (i - a)) / Math.max(1, b - a - 1))
  }
  const smoothing = 1 - Math.exp(-1 / (sr * 0.0015))
  let value = 0
  for (let i = 0; i < n; i++) {
    value += smoothing * (offsets[i] - value)
    offsets[i] = Math.abs(value) < 1e-8 ? 1 : 2 ** (value / 12)
  }
  return offsets
}

// Add a rough, pitched reed behind the existing grind. The upper phase and
// envelope continue through holds. A counter-rotating pair breaks up the
// bright edge while the fifth harmonic keeps the scrape tied to the note.
export function raspCarrier(phase: number, hz: number, sr: number, time: number) {
  const angle = Math.PI * 2 * phase
  const drift = Math.PI * 2 * time * 32
  const taper = smooth((0.45 * sr - 29 * hz) / (0.12 * sr))
  const shoulder = smooth((0.45 * sr - 11 * hz) / (0.12 * sr))
  return (
    Math.sin(5 * angle) +
    0.73 * shoulder * Math.sin(11 * angle + 0.42) +
    taper *
      (0.75 * Math.sin(17 * angle + drift) + 0.64 * Math.sin(23 * angle - drift) + 0.52 * Math.sin(29 * angle))
  )
}

// Connect adjacent drawings on one sustained oscillator when their edges
// agree, or the incoming edge explicitly fades from the outgoing value.
// Isolated four-point gestures retain their short dry safety fades.
export function joinsGesture(a?: GestureSpan, b?: GestureSpan) {
  if (!a?.ink || !b?.ink || a.end !== b.start || a.end - a.start < 2 || b.end - b.start < 2) return false
  let shared = false
  for (const key of ['resonance', 'grit', 'articulation'] as const) {
    const left = a.ink.lanes[key],
      right = b.ink.lanes[key]
    if (left && right) shared = true
    const from = left?.points.at(-1) ?? a.gesture[key][3]
    const to = right?.points[0] ?? b.gesture[key][0]
    if (!right?.fade && from !== to) return false
  }
  return shared
}

/** A local performance over a running note. Times are half-open source
 * frame intervals. Continue the filter state from a short dry lead-in, then
 * crossfade back to the untouched sound inside each interval. */
export function playGestures(
  upper: Float32Array,
  teeth: Float32Array,
  spans: GestureSpan[],
  sr: number,
  depth = 1,
  depthCurve?: Float32Array,
) {
  const soft = Math.tan((Math.PI * 920) / sr)
  // Visit the last beat first so each lead-in reads the original audio.
  for (let j = spans.length - 1; j >= 0; j--) {
    const right = Math.min(spans[j].end, upper.length)
    while (j > 0 && joinsGesture(spans[j - 1], spans[j])) j--
    let current = j
    const left = Math.max(0, spans[j].start)
    if (right - left < 3) continue
    const edge = Math.min(sr * 0.003, (right - left) * 0.25)
    let low = 0,
      mid = 0,
      floor = 0,
      slope = 0
    for (let i = Math.max(0, left - Math.round(0.006 * sr)); i < right; i++) {
      if (i >= spans[current].end) current++
      const { start, end, gesture, repeats, ink } = spans[current]
      const span = end - start,
        period = span / repeats
      const offset = Math.max(0, i - start)
      const pos = (3 * offset) / (span - 1)
      const reson = ink?.lanes.resonance
        ? (depthCurve?.[i] ?? depth) * (inkAt(ink, 'resonance', i) * 2 - 1)
        : (depthCurve?.[i] ?? 1) * (point(gesture.resonance, pos) * 2 - 1)
      const grit = (ink?.lanes.grit ? inkAt(ink, 'grit', i) : point(gesture.grit, pos)) * 2 - 1
      const articulation = ink?.lanes.articulation
        ? inkAt(ink, 'articulation', i)
        : point(gesture.articulation, pos)
      const step = (offset / period) % 1
      // The short opening sweeps down during each subdivision and closes
      // sooner than the gain envelope. This leaves a darker trailing sound.
      const bite = smooth(step / 0.05) * (1 - smooth((step - 0.08) / 0.35))
      const open = smooth(step / 0.055) * (1 - smooth((step - 0.38) / 0.36))
      const accent = articulation * bite
      const x = upper[i]
      // State-variable low-pass. Smooth the tooth without losing its pitch.
      const b = (slope + soft * (x - floor)) / (1 + soft * (soft + 1.16))
      const dark = floor + soft * b
      slope = 2 * b - slope
      floor = 2 * dark - floor
      const rough = Math.max(0, grit)
      let tone = x + Math.max(0, -grit) * (1.42 * dark - 0.95 * x)
      tone += rough * (1.36 * teeth[i] + 0.44 * (x - dark) - 0.28 * x)
      // A moving band can pronounce a narrow bright vowel or a hollow low one.
      // The attack excites it again on each subdivision, without firing a kick.
      const excitation =
        tone + 0.38 * Math.max(0, -reson) * teeth[i] + accent * (1.18 * teeth[i] + 0.6 * (x - dark))
      const center = 760 * 2 ** (1.54 * reson + articulation * (1.04 * bite - 0.44))
      const g = Math.tan((Math.PI * center) / sr)
      const damping = 0.48 - 0.23 * reson
      const bp = (mid + g * (excitation - low)) / (1 + g * (g + damping))
      const lp = low + g * bp
      mid = 2 * bp - mid
      low = 2 * lp - low
      if (i <= left || i === right - 1) continue
      const blend = Math.abs(reson)
      tone = excitation * (1 - 0.88 * blend) + bp * (1.12 - 0.32 * reson) * blend
      tone += articulation * (0.44 * bite * bp + 0.24 * (1 - bite) * (dark - tone))
      tone *= 1 + articulation * (1.04 * open - 0.76)
      // Compensate for the extra excitation. Ease peaks when the pitched
      // reed, pulse and moving resonance all coincide on a single cycle.
      tone /= 1 + 0.3 * rough + 0.13 * Math.max(0, reson) + 0.29 * accent + 0.09 * articulation
      const excess = Math.abs(tone) - 0.55
      if (excess > 0) {
        const wet = Math.min(1, 2 * (blend + Math.abs(grit) + articulation))
        tone += wet * Math.sign(tone) * (0.42 * Math.tanh(excess / 0.42) - excess)
      }
      const fade = smooth(Math.min(i - left, right - 1 - i) / edge)
      upper[i] = x + fade * (tone - x)
    }
  }
}
