import type { Voicing } from './harmony.ts'

export type Support = {
  pluck: number
  pad: number
  sub: number
  tick: number
  air?: boolean
  onBeat?: boolean
  timbre: 'pluck' | 'brass' | 'whistle' | 'reed'
  phrase: 'echo' | 'lead' | 'offbeat' | 'answer'
  motif: number[] // 0..7, with 7 the next octave
  decay: number
  spread: number
}
type Pulse = {
  start: number
  frames: number
  bar: number
  beat: number
  reply: boolean
  velocity: number
  curve: number[]
  body?: number
}

export function defaultSupport(): Support {
  return {
    pluck: 0.78,
    pad: 0.54,
    sub: 0.24,
    tick: 0.55,
    timbre: 'pluck',
    phrase: 'answer',
    motif: [2, 5, 4, 0],
    decay: 0.56,
    spread: 0.43,
  }
}

// Phases are cycles. Interpolation avoids quantizing the slow detuning of the bed.
const points = 16384
const table = Float64Array.from({ length: points + 1 }, (_, i) => Math.sin((2 * Math.PI * i) / points))
function sin(phase: number) {
  const p = (phase - Math.floor(phase)) * points
  const k = p | 0
  return table[k] + (table[k + 1] - table[k]) * (p - k)
}
function ramp(t: number) {
  if (t >= 1) return 1
  if (t <= 0) return 0
  return t * t * (3 - 2 * t)
}
function noise(seed: number) {
  let state = seed | 0
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) | 0
    return state / 2147483648
  }
}

function tickAt(buf: Float32Array, start: number, gain: number, sr: number, seed: number, decay: number) {
  const size = Math.min(Math.round(sr * (0.03 + decay * 0.049)), buf.length - start)
  const random = noise(seed)
  const pitch = (3180 + random() * 46) / sr
  const fade = Math.exp(-6 / size)
  let tail = 1,
    prev = 0
  for (let j = 0; j < size; j++) {
    const w = random()
    const x = pitch * j
    const metal = 0.4 * sin(x) + 0.29 * sin(x * 1.453) + 0.31 * sin(x * 2.836)
    const edge = ramp(j / (0.0006 * sr)) * ramp((size - 1 - j) / (0.003 * sr))
    buf[start + j] += gain * edge * tail * (0.12 * metal + 0.055 * (w - prev))
    prev = w
    tail *= fade
  }
}

// A broad, moving band-pass. Prewarp just the two endpoints, then interpolate
// the TPT coefficient continuously. Each tongue stroke starts with a quiet bore.
function formant(lowHz: number, highHz: number, width: number, sr: number) {
  const low = Math.tan((Math.PI * lowHz) / sr)
  const span = Math.tan((Math.PI * highHz) / sr) - low
  let z1 = 0,
    z2 = 0
  return (x: number, opening: number) => {
    const g = low + span * opening
    const bp = (z1 + g * (x - z2)) / (1 + g * (g + width))
    z2 += 2 * g * bp
    z1 = 2 * bp - z1
    return width * bp
  }
}

function reedAt(
  buf: Float32Array,
  start: number,
  length: number,
  hz: number,
  gain: number,
  sr: number,
  s: Support,
  seed: number,
  syllable: number,
  degree: number,
) {
  const n = Math.min(length, buf.length - start)
  if (n < 3) return
  const { spread, decay } = s
  const random = noise(seed)
  const throat = formant(410, 1090, 0.52, sr)
  const nose = formant(1130, 2250, 0.38, sr)
  const step = hz / sr
  const attack = Math.min(0.24 * n, sr * 0.0034)
  const release = Math.min(0.3 * n, sr * (0.006 + 0.014 * decay))
  const catchTime = Math.min(0.48 * n, sr * (0.018 + 0.032 * spread))
  const breathPhase = random()
  const scoop = [0.32, -0.13, 0.18, 0.29][syllable] * (0.55 + spread)
  let p = 0,
    twin = 0,
    air = 0,
    pressure = 0
  for (let j = 0; j < n; j++) {
    const t = j / sr,
      pos = j / (n - 1)
    const onset = 1 - ramp(j / catchTime)
    const fall = ramp((pos - 0.58) / 0.42)
    const edge = ramp(j / attack) * ramp((n - 1 - j) / release)
    air += 0.42 * (random() - air)
    pressure += 0.034 * (air - pressure)
    const flutter = sin(32 * t + breathPhase) + 2 * pressure
    // Scoop into the note, stay pitched, then relax on the long final vowel.
    const bend = 1 - scoop * onset - (syllable === 3 ? 0.29 : 0.075) * spread * fall
    const rate = step * (bend + 0.008 * spread * flutter + 0.09 * pressure)
    p += rate
    twin += rate * (1 + spread * (0.022 + 0.014 * sin(19 * t)))
    const mouth = (0.59 + (0.4 * degree) / 7) * (0.25 + 0.75 * ramp(pos / 0.36)) * (1 - 0.84 * fall)
    // A pitched odd-harmonic core stays audible as the resonances cross
    // partials. The offset reed and noisy tongue roughen only the edge.
    const core = 0.83 * sin(p) + 0.39 * sin(2 * p + 0.06) + 0.55 * sin(3 * p)
    const buzz = core + 0.36 * sin(5 * p) + 0.29 * sin(7 * p) + 0.19 * sin(11 * p) + 0.12 * sin(15 * p)
    const fray = spread * (0.47 * sin(3 * twin) + 0.32 * sin(6 * twin + 0.14) + 0.21 * sin(9 * twin))
    const jet = buzz + fray + air * (0.6 + 0.8 * onset + 0.5 * spread)
    const voice = 0.38 * core + 0.43 * sin(p * 0.5 + 0.1) + 0.84 * throat(jet, mouth) + 0.77 * nose(jet, mouth)
    const level = (1 - (0.52 - 0.4 * decay) * pos) * (1 + 0.09 * spread * flutter)
    buf[start + j] += edge * gain * level * 0.56 * Math.tanh(0.79 * voice)
  }
}

function pluckAt(
  buf: Float32Array,
  start: number,
  length: number,
  hz: number,
  gain: number,
  sr: number,
  s: Support,
  seed: number,
) {
  const size = Math.min(length, buf.length - start)
  if (size < 3) return
  const brass = s.timbre === 'brass',
    whistle = s.timbre === 'whistle'
  const pitch = hz / sr
  const offset = s.spread * 0.008
  const slow = Math.exp(-1 / (sr * (0.028 + 0.095 * s.decay)))
  const fast = Math.exp(-1 / (sr * 0.013))
  const attack = sr * (brass ? 0.008 : whistle ? 0.007 : 0.0013)
  const release = Math.min(size / 3, sr * (0.005 + 0.027 * s.decay))
  const random = noise(seed)
  let p = 0,
    env = 1,
    transient = 1,
    smoothNoise = 0
  // Two short, irregular body reflections soften the tail of a dry pluck.
  const small = Math.round(sr * 0.0083),
    large = Math.round(sr * 0.0147)
  for (let j = 0; j < size; j++) {
    const t = j / sr
    const edge = ramp(j / attack) * ramp((size - j - 1) / release)
    const vibrato = s.spread * 0.017 * (1 - transient) * sin(6.5 * t)
    const scoop = transient * (brass ? -0.125 : whistle ? -0.071 : 0.075)
    p += pitch * (1 + scoop + vibrato)
    const double = sin(p * (1 + offset) + 0.1 * s.spread)
    let tone: number
    if (brass) {
      const swell = ramp(j / (0.027 * sr))
      const buzz =
        0.54 * sin(p * 2) +
        0.47 * sin(p * 3) +
        0.34 * sin(p * 4) +
        0.25 * sin(p * 5) +
        0.19 * sin(p * 7) +
        0.13 * sin(p * 8) +
        0.09 * sin(p * 11)
      tone = 0.8 * (0.7 * sin(p) + 0.3 * double + buzz * (0.35 + swell * 0.81)) * (0.4 + env * 0.6)
    } else if (whistle) {
      smoothNoise = smoothNoise * 0.72 + random() * 0.28
      tone =
        (0.82 * sin(p) + 0.18 * double + 0.12 * sin(2 * p) + smoothNoise * (0.07 + transient * 0.3)) *
        (0.48 + env * 0.52)
    } else {
      const wood = 0.13 * transient * sin(p * 2.017) + 0.049 * env * sin(p * 3)
      const pick = transient * (0.22 * sin(p * 5.83) + 0.095 * sin(p * 8.11) + 0.12 * random())
      tone = (0.77 * sin(p + wood) + 0.23 * double + env * 0.31 * sin(p * 2) + pick) * env
    }
    const reflection =
      ((j >= small ? buf[start + j - small] * 0.17 : 0) - (j >= large ? buf[start + j - large] * 0.12 : 0)) *
      s.decay
    buf[start + j] += edge * (0.32 * gain * tone + reflection)
    env *= slow
    transient *= fast
  }
}

// One schedule for both the synthesized answer and its MIDI part. The lead-in
// starts on the previous cue but sings the destination chord's scale.
export function* replyEvents(s: Support, chords: Voicing[], events: Pulse[], frames: number, seed: number) {
  if (!s.pluck) return
  const echo = s.phrase === 'echo'
  const offbeat = s.phrase === 'offbeat'
  const register = s.timbre === 'pluck' ? 1 : s.timbre === 'whistle' ? 2 : 0.5
  const timing = [0, 3, 5, 8, 12] // two quick exchanges and a longer fourth syllable
  for (const [idx, e] of events.entries()) {
    if (!offbeat && !e.reply) continue
    const span = Math.min(frames, events[idx + 1]?.start ?? frames) - e.start
    if (span <= 0) continue
    const cue = s.phrase === 'lead' ? events[idx - 1] : e
    if (!cue) continue
    const duration = cue === e ? span : e.start - cue.start
    const chord = chords[e.bar]
    const degrees = echo ? e.curve.map((v) => Math.round(v * 7)) : s.motif
    const velocity = Math.max(0.7, e.velocity)
    const tag = seed ^ Math.imul(0x632be59b, idx + 1)
    for (let i = 0; i < 4; i++) {
      if (offbeat && i !== e.beat) continue
      const degree = degrees[i]
      const down = i === 0 ? degrees[1] < degree : degrees[i - 1] > degree
      const scale = down ? chord.falling : chord.rising
      const hz = scale?.[degree] ?? chord.hz[degree % 3] * 2 ** Math.floor(degree / 3)
      const on = Math.round(duration * (offbeat ? 0.5 : timing[i] / 12))
      const stop = Math.round(duration * (offbeat ? 1 : timing[i + 1] / 12))
      const length = Math.round((stop - on) * (0.59 + 0.41 * s.decay))
      const gain = velocity * s.pluck * (i === 0 || i === 3 ? 1 : 0.82)
      yield {
        start: cue.start + on,
        length,
        hz: hz * register,
        gain,
        seed: tag + i * 1871,
        syllable: i,
        degree,
      }
    }
  }
}

// Build voice spans, merging adjacent equal notes instead of retriggering the
// whole chord at a bar line. Each span has its own slow movement and release.
function bed(buf: Float32Array, events: Pulse[], chords: Voicing[], sr: number, s: Support) {
  const bars = events.filter((e) => e.beat === 0)
  for (let voice = 0; voice < 3; voice++) {
    for (let i = 0; i < bars.length;) {
      const hz = chords[bars[i].bar].hz[voice]
      const start = bars[i].start
      do {
        i++
      } while (i < bars.length && chords[bars[i].bar].hz[voice] === hz)
      const end = Math.min(buf.length, bars[i]?.start ?? buf.length)
      const attack = sr * (0.026 + voice * 0.011 + s.decay * 0.05)
      const release = sr * (0.019 + s.decay * 0.048)
      const detune = 1 + s.spread * [0.0053, -0.0071, 0.0042][voice]
      const step = hz / sr
      const gain = s.pad * [0.105, 0.088, 0.078][voice]
      const prior = voice * 0.271
      for (let j = start; j < end; j++) {
        const p = (j - start) * step + prior
        const breath = sin((j / sr) * 0.31 + prior)
        const shape =
          0.62 * sin(p) +
          0.38 * sin(p * detune) +
          (0.24 + 0.15 * breath) * sin(2 * p + 0.17) +
          0.13 * sin(3 * p - 0.08)
        const edge = ramp((j - start) / attack) * ramp((end - j - 1) / release)
        buf[j] += gain * shape * edge * (0.88 + 0.12 * breath)
      }
    }
  }
}

/** All four outputs are mono pre-mixer stems. The pluck may speak during a
 * withheld kick. A silent beat advances the bass phase without producing sound.
 */
export function renderSupport(
  s: Support,
  chords: Voicing[],
  events: Pulse[],
  sampleRate: number,
  frames: number,
  seed: number,
) {
  const pluck = new Float32Array(frames),
    pad = new Float32Array(frames)
  const sub = new Float32Array(frames),
    tick = new Float32Array(frames)
  if (s.pad > 0) bed(pad, events, chords, sampleRate, s)
  let phase = 0
  for (const [idx, e] of events.entries()) {
    const chord = chords[e.bar]
    const tag = seed ^ Math.imul(0x632be59b, idx + 1)
    const start = e.start
    const end = Math.min(frames, events[idx + 1]?.start ?? frames)
    const span = end - start
    if (span <= 0) continue
    if (s.sub > 0) {
      const step = chord.bassHz / sampleRate
      const sustain = span * (0.55 + 0.45 * s.decay)
      const attack = sampleRate * 0.043
      const release = sampleRate * 0.04
      const strength = e.velocity * (e.body ?? 1)
      if (strength > 0) {
        for (let j = 0; j < sustain; j++) {
          const p = phase + j * step
          const gate = ramp(j / attack) * ramp((sustain - j - 1) / release)
          sub[start + j] = s.sub * gate * strength * (0.235 * sin(p) + 0.095 * sin(2 * p))
        }
      }
      phase = (phase + span * step) % 1
    }
    if (!s.air && s.tick > 0) {
      tickAt(tick, start + Math.round(span * 0.5), s.tick, sampleRate, tag, s.decay)
      if (e.beat === 3 && e.bar % 2 === 0)
        tickAt(tick, start + Math.round(span * 0.75), 0.57 * s.tick, sampleRate, tag + 11, s.decay)
    }
  }
  for (const note of replyEvents(s, chords, events, frames, seed)) {
    const { start, length, hz, gain, seed: tag, syllable, degree } = note
    if (s.timbre === 'reed') reedAt(pluck, start, length, hz, gain, sampleRate, s, tag, syllable, degree)
    else pluckAt(pluck, start, length, hz, gain, sampleRate, s, tag)
  }
  return { pluck, pad, sub, tick }
}
