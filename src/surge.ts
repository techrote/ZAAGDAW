import { voiceMotion, localBind } from './voiceMotion.ts'
import { driveDelta } from './grind.ts'
import { driveInk, inkAt, type InkSpan } from './lanes.ts'
import type { Voice, Strike, Hit } from './voice.ts'
import { bind, bindPhases } from './bind.ts'
import { neutralGesture, type Gesture } from './gesture.ts'

export type LeadStep = {
  start: number
  end: number
  note: number
  accent?: number
  repeats: number
  gesture?: Gesture
  ink?: InkSpan
  chord: number[]
}
const tau = 2 * Math.PI
const ramp = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x))
const wrap = (x: number) => x - Math.floor(x)
function trace(line: number[], position: number) {
  const u = 3 * Math.min(1, position),
    i = Math.min(2, Math.floor(u))
  return line[i] + (line[i + 1] - line[i]) * ramp(u - i)
}
// Band-limit both sides of each saw discontinuity. All phases below
// are continuous over the note, even as the next pitch glides in.
function saw(p: number, d: number) {
  let x = 2 * p - 1
  if (p < d) x += (1 - p / d) ** 2
  if (p > 1 - d) x -= (1 + (p - 1) / d) ** 2
  return x
}

// The low and the lead share a clock and a continuously turning phase.
// The beat is a crest in the running voice. There is no onset source.
export function surgeVoice(v: Voice, p: Strike): Hit {
  const { frames: n, sampleRate: sr, hz, beatFrames } = p
  const zaag = v.color === 'zaag'
  const motion = voiceMotion(v, p)
  const varyRate = motion?.active.has('rate')
  const varyPulse = motion?.active.has('pulseRatio')
  const varyWeave = motion?.active.has('weave')
  let pulseShift = 0,
    fastShift = 0
  const front = new Float32Array(n),
    body = new Float32Array(n),
    upper = new Float32Array(n),
    bus = new Float32Array(n)
  const bindCurve = localBind(v, p)
  const phase = bindPhases(n, v.bind, bindCurve)
  const notes: LeadStep[] = p.lead ?? [
    { start: 0, end: n, note: p.upperPitch ?? 0, repeats: 2, chord: p.chordHz },
  ]
  const none = neutralGesture()
  const unison = [-1, -0.59, -0.24, 0, 0.21, 0.63, 1]
  const offset = unison.map((d, i) => wrap(i * 0.387 + 0.1 + d * (p.seed % 47) * 0.031))
  const depth = zaag ? 0.48 : 0.165
  const steer = 1 - Math.exp(-1 / (sr * 0.0025))
  // Open sends the full rip to Upper with just a DC blocker, no second bass.
  const cut = 1 - Math.exp((-tau * (v.low === 'open' ? 9 : 140)) / sr)
  const attack = 1 - Math.exp(-1 / (sr * 0.006))
  const release = 1 - Math.exp(-1 / (sr * 0.053))
  let power = 0
  let index = 0,
    anchor = 0,
    core = 0,
    flutter = 0,
    lo = 0,
    tilt = 0,
    poly = 0
  let mid = 0,
    lower = 0,
    edgeLow = 0,
    topLow = 0,
    ringLow = 0,
    ringBand = 0
  const edgeRate = 1 - Math.exp((-tau * 1300) / sr),
    topRate = 1 - Math.exp((-tau * 7400) / sr)
  let open = 0.5,
    grit = 0.5,
    chop = 0,
    third = 3
  const tuning = notes.map(({ chord }) => {
    if (chord.length < 2) return 2.5
    const note = chord[1]
    return (note * 2 ** Math.round(Math.log2((hz * 3) / note))) / hz
  })
  const startPitch = (step: LeadStep) =>
    step.note +
    (step.ink?.lanes.pitch
      ? 14 * (inkAt(step.ink, 'pitch', step.start) - 0.5)
      : (step.gesture?.pitch?.[0] ?? 0))
  let pitch = startPitch(notes[0])
  for (let i = 0; i < n; i++) {
    const live = motion?.at(i) ?? v
    const amount = live.surge!
    const weave = live.weave ?? 0
    if (index + 1 < notes.length && i >= notes[index + 1].start) index++
    const step = notes[index],
      g = step.gesture ?? none
    const x = Math.min(1, (i - step.start) / Math.max(1, step.end - step.start))
    const t = i / sr,
      beat = i / beatFrames
    const to = notes[index + 1]
    const ink = step.ink
    const goal =
      step.note + (ink?.lanes.pitch ? 14 * (inkAt(ink, 'pitch', i) - 0.5) : g.pitch ? trace(g.pitch, x) : 0)
    const next = to ? startPitch(to) : goal
    const glide = ramp((x - 0.88) / 0.12)
    pitch += steer * (goal + (next - goal) * glide - pitch)
    third += steer * 0.15 * (tuning[index] - third)
    open += steer * ((ink?.lanes.resonance ? inkAt(ink, 'resonance', i) : trace(g.resonance, x)) - open)
    grit += steer * ((ink?.lanes.grit ? inkAt(ink, 'grit', i) : trace(g.grit, x)) - grit)
    chop +=
      steer * ((ink?.lanes.articulation ? inkAt(ink, 'articulation', i) : trace(g.articulation, x)) - chop)

    // Rise through the end of the preceding beat. Keep the sub sounding
    // while the rotating upper stack broadens, catches and closes.
    const clock = wrap(beat + 0.11)
    const crest = ramp(clock / 0.106) * (1 - ramp((clock - 0.132) / 0.275))
    // Integrate variable rates so a change on a held beat never restarts
    // the upper pulse or resets the anchored low oscillator.
    const swing = 0.5 + 0.5 * Math.cos(tau * (beat * v.pulseRatio + pulseShift - 0.04))
    if (varyPulse) pulseShift += (live.pulseRatio - v.pulseRatio) / beatFrames
    const arc = 0.5 + 0.5 * Math.cos(tau * (beat * 0.5 - 0.085))
    const cutback = ramp((clock - 0.77) / 0.15) * (1 - ramp((clock - 0.92) / 0.08))
    const flicker = 0.5 + 0.5 * Math.cos(tau * flutter)
    const fast = 0.5 + 0.5 * Math.cos(tau * (beat * v.rate + fastShift + live.phase))
    if (varyRate) fastShift += (live.rate - v.rate) / beatFrames
    const flit = chop * (flicker - 0.5) + live.flutter * (fast - 0.5)
    const lift =
      amount *
        (zaag
          ? 0.84 * crest + 0.29 * swing - 0.57 * cutback + 0.14 * arc
          : 0.39 * crest + 0.67 * swing - 0.49 * cutback + 0.21 * arc) +
      weave * amount * (0.36 * crest - 0.37 * cutback)
    const curve = ink?.lanes.contour
      ? inkAt(ink, 'contour', i)
      : trace(live.curve, 0.5 - 0.5 * Math.cos(tau * beat * 0.5))
    const shine = ramp(0.09 + 0.46 * open + 0.34 * lift + 0.51 * flit + 0.25 * live.motion * (curve - 0.5))
    const fade = ramp(i / (0.006 * sr)) * ramp((n - i - 1) / (0.006 * sr))
    const angle = tau * anchor
    const sub = Math.sin(angle)
    if (!live.low || live.low === 'classic') {
      const root = Math.tanh((1.35 + live.mass * 0.88) * sub)
      const throat = Math.sin(3 * angle + 0.32 * sub) + 0.52 * Math.sin(5 * angle + 0.57 * sub)
      body[i] =
        fade *
        (0.85 + 0.28 * live.mass) *
        (0.76 + amount * (0.09 * arc + 0.13 * swing + 0.13 * crest - 0.17 * cutback)) *
        (root + 0.105 * throat)
    }

    const note = (hz * live.follow + 46.25 * (1 - live.follow)) * 2 ** (pitch / 12)
    const d = note / sr
    const turn = tau * core
    const bend = (0.015 + 0.037 * grit + 0.025 * shine) * Math.sin(angle + 0.28 * Math.sin(2 * turn))
    let stack = 0
    for (let k = 0; k < unison.length; k++) {
      const detune = unison[k]
      const width = (0.003 + (0.009 + 0.024 * shine) * live.tear) * depth
      const inc =
        d *
        (k === 1 || k === 5 ? 4 : k === 3 ? 1 : 2) *
        (1 + width * detune + 0.002 * Math.sin((2.3 + k * 0.78) * t + k))
      const raw = offset[k]
      const edge = wrap(raw + bend * (0.4 + detune) + 0.02 * Math.sin(turn * 2 + 0.72 * k))
      const opposite = wrap(edge + 0.48 + 0.27 * (shine - 0.5) + detune * 0.045)
      stack += saw(edge, inc) - (0.28 + live.split * 0.59) * saw(opposite, inc)
      offset[k] = wrap(raw + inc)
    }
    const lock = Math.sin(2 * turn + 0.69 * sub) + 0.66 * Math.sin(3 * turn + 0.33 * sub)
    const ridge = Math.sin(5 * turn + 0.58 * Math.sin(angle) + 0.83 * Math.sin(2 * turn))
    const upperEdge = Math.sin(11 * turn + (1.8 + shine * 2.6) * ridge + 2 * sub)
    const howl = Math.sin(tau * poly + 0.35 * sub) + 0.58 * Math.sin(tau * poly * 2 + 0.5 * ridge)
    const ring = ramp((0.38 * sr - 28 * note) / (0.13 * sr))
    // Emphasise different partials of the running lead before the
    // nonlinear stage. The bass bias and the mid peak trade places.
    const rasp = saw(wrap(core * 4 + 0.072 * sub + 0.06 * ridge), Math.min(0.38, 4 * d))
    const lit = saw(wrap(core * 8 + 0.14 * sub + 0.05 * lock), Math.min(0.39, 8 * d))
    const bit = Math.sin(7 * turn + 0.9 * ridge + 1.35 * sub)
    const coreEdge = saw(wrap(core + (0.016 + 0.024 * shine) * sub), Math.min(0.35, d))
    const wide =
      0.19 * stack +
      0.47 * lock +
      0.16 * ridge +
      0.14 * howl +
      0.9 * rasp +
      ring * ((0.7 + 0.55 * shine) * lit + live.fray * 0.46 * upperEdge)
    const crush = saw(wrap(anchor + 0.028 * sub + 0.028 * Math.sin(3 * angle + 0.54 * shine)), hz / sr)
    const jaw = Math.sin(6 * angle + 0.46 * sub + (0.25 + shine) * Math.sin(angle * 2))
    const bite = ramp(0.1 + 0.51 * shine + 0.47 * flit + 0.25 * open)
    const deep =
      (0.062 * stack +
        0.24 * coreEdge +
        0.29 * lock +
        0.45 * rasp +
        ring * (0.47 * lit + (0.25 + 0.38 * shine) * bit + 0.21 * upperEdge)) *
        (0.18 + 0.86 * bite) +
      1.57 * crush +
      1.0 * jaw +
      0.36 * Math.sin(17 * angle + 1.13 * sub)
    let raw = zaag ? wide : deep
    // Offset the two edges of a synced pulse. One rides the gesture, the
    // other recedes under the actual energy of the last few cycles.
    // Leave the carrier running through a change of repeat count.
    if (weave) {
      const tick = wrap(flutter + 0.08)
      const rake = ramp(tick / 0.08) * (1 - ramp((tick - 0.09) / 0.62))
      const pressure = ramp(Math.sqrt(power))
      const width = 0.09 + 0.24 * open + 0.14 * (1 - pressure) + 0.17 * rake * chop + 0.11 * crest
      const phase = core * 3 + 0.035 * crush + 0.06 * (grit - pressure)
      const inc = Math.min(0.35, 3 * d)
      const pulse = saw(wrap(phase), inc) - saw(wrap(phase + width), inc)
      const serration = saw(wrap(phase * 3 + 0.16 * pulse + 0.16 * rake), Math.min(0.38, 9 * d))
      const reed =
        0.45 * stack +
        1.18 * pulse +
        0.88 * rasp +
        (0.3 + 0.52 * grit + 0.96 * chop * rake + 0.85 * crest) * ring * serration +
        (zaag ? 0.32 : 1.12) * crush
      raw += weave * (reed - raw)
    }
    const knee = 0.65 + live.focus * 1.66
    const q = 0.22 + 0.37 * (1 - shine)
    const g1 = Math.tan((Math.PI * (zaag ? 540 : 197) * 2 ** (1.27 * shine + 0.42 * flit)) / sr)
    const bp = (mid + g1 * (raw - lower)) / (1 + g1 * (g1 + q))
    const lp = lower + g1 * bp
    lower = lp * 2 - lower
    mid = bp * 2 - mid
    const loaded =
      raw +
      (0.44 + 0.54 * shine) * knee * bp * (1 - 0.92 * weave) +
      ((zaag ? 0.35 : 1.36) + 1.1 * live.coupling) * sub * (1.3 - lift + weave * (lift - 0.91))
    const rip = Math.tanh(loaded * (2.55 + grit * 2.86 + lift * 1.3))
    lo += cut * (rip - lo)
    const high = rip - lo
    edgeLow += edgeRate * (high - edgeLow)
    const teeth = Math.tanh((high - edgeLow) * (0.94 + live.fray * 2.8 + grit))
    tilt += edgeRate * (teeth - tilt)
    const bright = high * 0.68 + (teeth - tilt) * (0.36 + live.tilt * 0.72 + 0.6 * shine)
    // A very short vowel, taken from the same signal. A damped peak
    // travels through a small band of the midrange. No sine is mixed in.
    const flash = live.whistle * (step.accent ?? 1) * ramp(x / 0.035) * (1 - ramp((x - 0.14) / 0.26))
    const g2 = Math.tan((Math.PI * (680 + 310 * open + 145 * shine - 171 * ramp(x / 0.4))) / sr)
    const bell = (ringBand + g2 * (bright - ringLow)) / (1 + g2 * (g2 + 0.094))
    const base = ringLow + g2 * bell
    ringLow = 2 * base - ringLow
    ringBand = 2 * bell - ringBand
    const grain = 0.62 + live.grain * (0.24 + 0.29 * grit)
    const env =
      Math.max(
        0.085,
        (zaag ? 0.6 : 0.71) +
          0.27 * live.flow +
          live.pump * (lift - (zaag ? 0.28 : 0.37)) +
          (zaag ? 0.53 : 0.94) * flit,
      ) *
      (0.84 + 0.21 * grit)
    const fused = Math.tanh((1.22 + grit * 1.06) * (bright + flash * 3.9 * bell))
    topLow += topRate * (fused - topLow)
    upper[i] = fade * env * grain * (0.79 * topLow + 0.3 * bright + 0.086 * raw)
    if (weave || varyWeave || live.low === 'follow') {
      const diff = upper[i] * upper[i] - power
      power += diff * (diff > 0 ? attack : release)
    }
    if (live.low === 'follow') {
      // No beat trigger. Even a very thin lead retains a floor under it.
      const gate = ramp((Math.sqrt(power) - 0.28) / 0.96)
      body[i] =
        fade *
        (0.9 + 0.32 * live.mass) *
        (0.77 + 0.27 * gate) *
        (sub + 0.083 * Math.sin(2 * angle + 0.34 * sub))
    }
    anchor = wrap(anchor + hz / sr)
    core = wrap(core + d)
    poly = wrap(poly + (hz * third) / sr)
    flutter = wrap(flutter + step.repeats / Math.max(1, step.end - step.start))
    if (phase) phase[i] = angle
  }
  const curves = driveInk(p.ink, n, v)
  if (v.routing !== 'dry' && (v.mix || curves?.mix)) {
    if (v.routing === 'joint') for (let i = 0; i < n; i++) bus[i] = body[i] + upper[i]
    const delta = driveDelta(v.routing === 'joint' ? bus : upper, v, sr, undefined, curves)
    for (let i = 0; i < n; i++) {
      const wet = delta[i] * ramp(i / (sr * 0.003)) * ramp((n - i - 1) / (sr * 0.003))
      if (v.routing === 'joint') bus[i] = wet
      else upper[i] += wet
    }
  }
  if (phase) bind(upper, phase, sr, zaag, v.bind, bindCurve)
  return { front, body, upper, bus }
}
