import { beater, recess } from './punch.ts'
import { driveInk, inkSamples, voiceSamples, type InkSpan } from './lanes.ts'
import { voiceMotion, localBind } from './voiceMotion.ts'
import { surgeVoice, type LeadStep } from './surge.ts'
import { driveDelta, type Drive } from './grind.ts'
import { Resonance } from './resonance.ts'
import { strike } from './strike.ts'
import { impact } from './impact.ts'
import { Throat } from './throat.ts'
import { upperBends, playGestures, raspCarrier, type GestureSpan } from './gesture.ts'
import { Fray } from './fray.ts'
import { bind, bindPhases } from './bind.ts'

// Neutral settings preserve the first edition, including its original envelope.
export const extension = {
  mass: 0,
  smack: 0,
  focus: 0,
  pump: 0,
  coupling: 0,
  impact: 0,
  throat: 0,
  flow: 0,
  pulseRatio: 1,
  shove: 0,
  fray: 0,
  strike: 0,
  pressure: 0,
  bind: 0,
  formant: 1,
}

export type Voice = Drive &
  typeof extension & {
    color: 'zaag' | 'krach'
    surge?: number
    low?: 'classic' | 'follow' | 'open'
    weave?: number
    punch?: number
    space?: number
    sweep: number
    click: number
    clickMs: number
    tilt: number
    grain: number
    tear: number
    bloom: number
    split: number
    whistle: number
    follow: number
    flutter: number
    rate: number
    duty: number
    phase: number
    motion: number
    // Zero stretches the contour over the full strike. Otherwise it is timed in ms.
    curveMs: number
    mode: 'weights' | 'eq' | 'retune' | 'slide' | 'level'
    curve: number[]
  }

export type Strike = {
  sampleRate: number
  frames: number
  beatFrames: number
  hz: number
  chordHz: number[]
  upperPitch?: number
  lead?: LeadStep[]
  gestures?: GestureSpan[]
  ink?: InkSpan[]
  bindCurve?: Float32Array
  seed: number
}

export type Hit = Record<'front' | 'body' | 'upper' | 'bus', Float32Array>

export function defaultVoice(color: Voice['color']): Voice {
  const torn = color === 'zaag'
  return {
    ...extension,
    color,
    sweep: torn ? 0.63 : 0.58,
    click: torn ? 0.35 : 0.24,
    clickMs: 9,
    tilt: torn ? 0.61 : 0.52,
    grain: torn ? 0.76 : 0.51,
    tear: 0,
    bloom: 0,
    split: torn ? 0.39 : 0.22,
    whistle: 0,
    drive: torn ? 0.76 : 0.69,
    fold: torn ? 0.32 : 0.24,
    bias: 0.57,
    emphasis: 0.53,
    air: 0.51,
    mix: torn ? 0.63 : 0.53,
    routing: 'upper',
    oversample: 2,
    follow: 1,
    flutter: torn ? 0.29 : 0.69,
    rate: torn ? 4 : 6,
    duty: 0.62,
    phase: 0.12,
    motion: torn ? 0.88 : 0.95,
    mode: 'weights',
    curveMs: 0,
    curve: torn ? [0.18, 0.92, 0.63, 0.22] : [0.76, 0.17, 0.45, 0.91],
  }
}

const TAU = 2 * Math.PI
export const W = 2048
export const LOW = [4, 6, 8, 12, 17, 24, 35, 50, 72, 103, 148, 215, 308]
export const GROUPS = LOW.length - 1
const tables = new Map<number, Float32Array>()
const sine = Float32Array.from({ length: W }, (_, i) => Math.sin((i * TAU) / W))

function clamp(x: number) {
  return Math.max(0, Math.min(1, x))
}
function smooth(x: number) {
  x = clamp(x)
  return x * x * (3 - 2 * x)
}

function random(seed: number) {
  let x = (seed | 0) ^ 0x6dd237d5
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) | 0
    return (x >>> 0) / 4294967296
  }
}

// Fixed phases keep the sound pitched even at the highest grain setting. The bands
// share a phase accumulator, so opening the mouth does not retrigger any partials.
export function makeBank(seed: number) {
  const cached = tables.get(seed)
  if (cached) return cached
  const bank = new Float32Array(W * GROUPS)
  const rng = random(seed)
  for (let j = 0; j < GROUPS; j++) {
    let energy = 0
    for (let h = LOW[j]; h < LOW[j + 1]; h++) {
      const shift = Math.floor(rng() * W)
      const amp = (0.45 + 0.55 * rng()) * (h === 6 || h === 18 ? 2.3 : 1)
      energy += 0.5 * amp * amp
      for (let i = 0; i < W; i++) bank[j * W + i] += amp * sine[(i * h + shift) & (W - 1)]
    }
    const scale = 1 / Math.sqrt(energy)
    for (let i = 0; i < W; i++) bank[j * W + i] *= scale
  }
  if (tables.size >= 24) tables.delete(tables.keys().next().value!)
  tables.set(seed, bank)
  return bank
}

function contour(curve: number[], x: number) {
  const k = Math.min(2, Math.floor(x * 3))
  return curve[k] + (curve[k + 1] - curve[k]) * smooth(x * 3 - k)
}

// Sample-moving two-formant spectrum on overlapping weight trajectories. The rolloff
// is based on the top partial in each band, not its centre. Interpolate per sample.
export function spectrum(out: Float64Array, pitch: number, opening: number, sr: number, v: Voice, amount = 1) {
  const torn = v.color === 'zaag'
  const f1 = Math.log2(torn ? 260 : 202) + 2.1 * opening
  const f2 = Math.log2(torn ? 1260 : 820) + (torn ? 1.62 : 1.4) * opening
  let energy = 0
  for (let j = 0; j < GROUPS; j++) {
    const ceil = pitch * (LOW[j + 1] - 1)
    const f = Math.log2(pitch * Math.sqrt(LOW[j] * LOW[j + 1]))
    const d1 = (f - f1) * 2.6,
      d2 = (f - f2) * 1.9
    const breath = v.grain * (0.35 + 0.44 * smooth((f - 10) * 0.6))
    const vowel = (torn ? 1.55 : 1.02) * Math.exp(-d1 * d1) + 0.91 * Math.exp(-d2 * d2)
    const edge = !torn && j === 1 ? 0.87 : 0
    const gain = (0.09 + breath + amount * vowel + edge) * Math.pow(2, (v.tilt - 0.5) * (f - 10.6))
    out[j] = gain * smooth((sr * 0.44 - ceil) / (sr * 0.16))
    energy += out[j] * out[j]
  }
  const norm = 1 / Math.sqrt(energy + 1e-12)
  for (let j = 0; j < GROUPS; j++) out[j] *= norm
}

/** One isolated hit. Beat time drives flutter, hit time drives the four-point contour. */
export function synthesize(v: Voice, p: Strike): Hit {
  const { frames: n, sampleRate: sr, beatFrames, hz, seed } = p
  if (
    v.curve.length !== 4 ||
    !v.curve.every((x) => x >= 0 && x <= 1) ||
    !(hz > 0 && hz <= 352 && beatFrames > 0 && Number.isInteger(n) && n > 0 && sr >= 22050)
  ) {
    throw new RangeError('Invalid kick contour, pitch, sample rate or duration')
  }
  if (v.surge !== undefined) return surgeVoice(v, p)
  const motion = voiceMotion(v, p)
  const bindCurve = localBind(v, p)
  const binding = bindPhases(n, v.bind, bindCurve)
  const front = new Float32Array(n),
    body = new Float32Array(n),
    upper = new Float32Array(n)
  const bus = new Float32Array(n)
  const baseDepth = v.formant ?? 1
  const varyDepth = motion?.active.has('formant')
  if (!(baseDepth >= 0 && baseDepth <= 1)) throw new RangeError('Invalid formant depth')
  const original = p.gestures?.filter(
    ({ gesture, ink }) =>
      ink?.lanes.resonance ||
      ink?.lanes.grit ||
      ink?.lanes.articulation ||
      gesture.articulation.some((x) => x !== 0) ||
      gesture.resonance.some((x) => x !== 0.5) ||
      gesture.grit.some((x) => x !== 0.5),
  )
  const spans =
    baseDepth === 1 || varyDepth
      ? original
      : original?.map((span) => ({
          ...span,
          gesture: {
            ...span.gesture,
            resonance: span.gesture.resonance.map((y) => 0.5 + baseDepth * (y - 0.5)),
          },
        }))
  const gestureSource = spans?.length ? new Float32Array(n) : null
  const contactFrames = Math.min(n, Math.round(0.092 * sr))
  const strikeCurve = voiceSamples(p.ink, 'strike', contactFrames, v.strike)
  const contactSource = (strikeCurve ? strikeCurve.some((x) => x > 0) : v.strike)
    ? new Float32Array(contactFrames)
    : null
  const bends = upperBends(p.gestures, n, sr, contactSource?.length ?? 0)
  const shove =
    v.shove || motion?.active.has('shove') ? new Float32Array(Math.min(n, Math.round(0.1 * sr))) : null
  const thump = Math.max(1, Math.round(134 / hz))
  const bank = makeBank(seed)
  const cluster = v.focus || motion?.active.has('focus') ? new Resonance() : null
  // Isolated from the front RNG. Aperiodic motion is restricted to the
  // second bank so movement does not blur the pitched centre.
  const drift = random(seed ^ 0x3bd18b67)
  const speed = 1 - Math.exp((-TAU * 260) / sr)
  let wander = 0,
    diffuse = 0
  let contact = 0
  const rng = random(seed ^ 0x195b3712)
  const torn = v.color === 'zaag'
  const moving = v.mode === 'weights' || v.mode === 'retune'
  const frayCurve = voiceSamples(p.ink, 'fray', n, v.fray)
  const fray = v.fray || frayCurve ? new Fray(sr, n, torn, original) : null
  const tract = v.throat || motion?.active.has('throat') ? new Throat(torn) : undefined
  const retune = v.mode === 'retune' && p.chordHz.length > 0
  const rootFollow = motion?.at(0).follow ?? v.follow
  const colorHz = rootFollow * hz + (1 - rootFollow) * 46.25
  // Resolve the chord against the unshifted anchor. A semitone change
  // moves the entire upper bank without reselecting chord octaves.
  const offset = p.upperPitch ?? 0
  if (!(offset >= -12 && offset <= 12)) throw new RangeError('Invalid grind pitch')
  const ratio = Math.pow(2, offset / 12)
  const tuning = [0, 1, 2].map((i) => {
    if (!retune) return 1
    const f = p.chordHz[i % p.chordHz.length]
    if (!Number.isFinite(f) || f <= 0) throw new RangeError('Invalid upper chord pitch')
    return (f * Math.pow(2, Math.round(Math.log2(colorHz / f)))) / colorHz
  })
  const normalized = 1 / Math.max(n - 1, 1)
  const contourRate = v.curveMs ? 1000 / (v.curveMs * sr) : normalized
  // Integrate duration changes so they stretch the remaining motion.
  // Changing a rate midway through a hold must not jump the clock.
  const varyContourRate = motion?.active.has('curveMs')
  let contourShift = 0
  const levelCurve =
    v.mode === 'level' && (varyContourRate || motion?.active.has('motion')) ? new Float64Array(n) : undefined
  // A drawn opening owns just its beat. On other beats continue the
  // original strike-wide contour without resetting its clock.
  const local = inkSamples(p.ink, 'contour', n, -1)
  const openingAt = (i: number) =>
    local && local[i] >= 0 ? local[i] : contour(v.curve, clamp(i * contourRate + contourShift))
  const backFade = Math.min(n * 0.16, sr * 0.007)
  const gains = new Float64Array(GROUPS),
    delta = new Float64Array(GROUPS)
  // The front and Fray hear the full bank. Reweight the same partials
  // for the adjustable grind, leaving their phases and pitch untouched.
  const voiced =
    baseDepth === 1 && !varyDepth
      ? null
      : {
          gains: new Float64Array(GROUPS),
          delta: new Float64Array(GROUPS),
        }
  const attack = (t: number) => 155 * Math.exp(-t * 244) + 28 * Math.exp(-t * 70)
  const duration = Math.max(1, Math.min(sr * 0.066, n - 1))
  const pocket = Math.min(sr * 0.029, n * 0.25)
  const bloom = Math.min(sr * 0.032, n * 0.22)
  const fixedDuty = Math.cos(Math.PI * (0.07 + 0.86 * v.duty))
  const varyDuty = motion?.active.has('duty')
  const varyRate = motion?.active.has('rate')
  const varyPulse = motion?.active.has('pulseRatio')
  const varyFollow = motion?.active.has('follow')
  // Track deviations from the nominal clock. This preserves the original
  // phase arithmetic up to the first active frame on a later held beat.
  let pulseShift = 0,
    fastShift = 0
  let loPhase = 0,
    hiPhase = 0,
    smack = 0,
    harmonic1 = 0,
    harmonic2 = 0,
    harmonic3 = 0
  let oldClick = 0,
    band = 0,
    low = 0,
    narrow = 0,
    under = 0
  let twin = 0
  const block = 24
  for (let i = 0; i < n; i++) {
    const live = motion?.at(i) ?? v
    const depth = live.formant ?? 1
    const clickLength = (live.clickMs * sr) / 1000
    const t = i / sr
    const pos = i * normalized
    const shape = (openingAt(i) - 0.5) * live.motion
    if (levelCurve) levelCurve[i] = shape
    if (varyContourRate) {
      const ms = live.curveMs
      contourShift += (ms ? 1000 / (sr * Math.max(1, ms)) : normalized) - contourRate
    }
    const originalOpening = moving ? shape + 0.5 : 0.5
    const opening = moving ? shape * depth + 0.5 : 0.5
    const step = i / beatFrames
    const phase = step % 1
    // A distinct leading scrape gives way to a hollow while the low fills
    // in. The rise is longer than the cut, including inside a tied strike.
    const tongue = (step * v.pulseRatio + pulseShift) % 1
    if (varyPulse) pulseShift += (live.pulseRatio - v.pulseRatio) / beatFrames
    const close = smooth((tongue - 0.04) / 0.26)
    const reopen = smooth((tongue - 0.36) / 0.51)
    const push = 1 - close + reopen
    const originalMouth = clamp(originalOpening + (torn ? 0.28 : 0.24) * live.pump * (0.5 - push))
    const mouth = depth === 1 ? originalMouth : 0.5 + depth * (originalMouth - 0.5)
    const vowel = clamp(0.5 + (mouth - 0.5) * 1.22 + live.flow * live.pump * 0.42 * (0.5 - push) * depth)
    const sweep = live.sweep * attack(t)
    const slide = live.mode === 'slide' ? Math.pow(2, shape * 1.35) : 1
    const freq = (hz + sweep) * slide
    const root = varyFollow ? live.follow * hz + (1 - live.follow) * 46.25 : colorHz
    const topHz = (root * ratio * (bends ? bends[i] : 1) + sweep * live.follow) * slide
    const revoice = retune ? Math.pow(2, shape * 0.62) : 1
    if (i % block === 0) {
      const limit = retune
        ? Math.max(1, tuning[0] * revoice, tuning[1] / revoice, tuning[2] * Math.sqrt(revoice))
        : 1
      spectrum(delta, topHz * limit, originalMouth, sr, live)
      if (voiced) {
        spectrum(voiced.delta, topHz * limit, mouth, sr, live, depth)
        for (let j = 0; j < GROUPS; j++) voiced.delta[j] = (voiced.delta[j] - voiced.gains[j]) / block
      }
      cluster?.update(topHz, mouth, torn, sr, block)
      tract?.tune(topHz, vowel, sr, block)
      for (let j = 0; j < GROUPS; j++) delta[j] = (delta[j] - gains[j]) / block
    }
    const a = hiPhase * W
    const whole = a | 0
    const next = (whole + 1) & (W - 1)
    const fraction = a - whole
    let raw = 0,
      shaped = 0
    for (let j = 0; j < GROUPS; j++) {
      gains[j] += delta[j]
      const l = bank[j * W + whole],
        r = bank[j * W + next]
      const sample = l + fraction * (r - l)
      raw += sample * gains[j]
      if (voiced) {
        voiced.gains[j] += voiced.delta[j]
        shaped += sample * voiced.gains[j]
      }
    }
    if (retune) {
      // Revoice the broad low, middle and high groups, retaining a shared-root residual.
      let pitched = 0,
        shapedPitch = 0
      for (let j = 0; j < GROUPS; j++) {
        const x = (j < 3 ? harmonic1 : j < 6 ? harmonic2 : harmonic3) * W
        const k = x | 0
        const l = bank[j * W + k],
          r = bank[j * W + ((k + 1) & (W - 1))]
        const sample = l + (x - k) * (r - l)
        pitched += sample * gains[j]
        if (voiced) shapedPitch += sample * voiced.gains[j]
      }
      raw = 0.52 * raw + 0.8 * pitched
      if (voiced) shaped = 0.52 * shaped + 0.8 * shapedPitch
      harmonic1 = (harmonic1 + (topHz * tuning[0] * revoice) / sr) % 1
      harmonic2 = (harmonic2 + (topHz * tuning[1]) / (revoice * sr)) % 1
      harmonic3 = (harmonic3 + (topHz * tuning[2] * Math.sqrt(revoice)) / sr) % 1
    }
    const source = raw
    if (voiced) raw = shaped
    const texture = raw
    let spreadSource = 0
    if (torn) {
      // Crossfade neighbouring stacks of integer harmonics. The ear can follow
      // a bend while no oscillator moves off the fundamental's harmonic grid.
      const partial = 4 + 4.2 * opening
      const lower = partial | 0
      const f = smooth(partial - lower)
      const phase = TAU * hiPhase
      const a = lower * phase,
        b = a + phase
      const bark = Math.sin(a) + 0.68 * Math.sin(a * 3 + 0.33) + 0.35 * Math.sin(a * 5 + 1.12)
      const yelp = Math.sin(b) + 0.68 * Math.sin(b * 3 + 0.33) + 0.35 * Math.sin(b * 5 + 1.12)
      const taper = smooth((sr * 0.45 - 45 * topHz) / (sr * 0.12))
      raw = 0.96 * raw + 0.84 * taper * (bark + f * (yelp - bark))
    } else {
      // A strong sixth partial binds the tearing surface to the bottom, its own
      // third harmonic moving in the opposite direction to the main vowel.
      const carrier = 6 * TAU * hiPhase
      const rasp = Math.sin(carrier) + (0.85 - 0.52 * opening) * Math.sin(3 * carrier + 0.37)
      raw = 0.9 * raw + (0.97 - 0.19 * live.grain) * rasp * smooth((sr * 0.45 - 18 * topHz) / (sr * 0.12))
    }
    // Drift a second bank through the first. Wide groups comb in and out
    // at different speeds while a pair of low partials ties them to the hit.
    if (live.tear > 0) {
      const x = twin * W,
        k = x | 0,
        next = (k + 1) & (W - 1)
      let doubled = 0
      for (let j = 0; j < GROUPS; j++) {
        const l = bank[j * W + k]
        const sample = l + (bank[j * W + next] - l) * (x - k)
        spreadSource += sample * gains[j]
        if (voiced) doubled += sample * voiced.gains[j]
      }
      if (!voiced) doubled = spreadSource
      const mouth = opening * opening * (3 - 2 * opening)
      const edge = Math.sin(TAU * hiPhase * 3 + 0.36) + 0.66 * Math.sin(TAU * hiPhase * 5 + 0.5)
      const teeth = Math.sin(TAU * twin * 7 + 0.21) + 0.55 * Math.sin(TAU * twin * 14 + 1.4)
      diffuse = doubled
      raw += live.tear * (0.88 * doubled + 1.35 * (1 - mouth * 0.65) * edge + (0.55 + 0.67 * mouth) * teeth)
      if (cluster) wander += speed * (drift() * 2 - 1 - wander)
      const deviation = Math.max(-0.08, Math.min(0.08, live.focus * 0.24 * wander))
      twin =
        (twin +
          (topHz *
            (1 + live.tear * (0.009 + 0.018 * originalOpening + 0.006 * Math.sin(TAU * 7.9 * t) + deviation))) /
            sr) %
        1
    }
    if (cluster) {
      const formant = cluster.next(hiPhase)
      const tooth = Math.sin(TAU * hiPhase * (torn ? 17 : 13) + 0.34)
      const rasp = (torn ? 0.72 : 0.47) * formant + (0.74 + 0.19 * push * live.pump) * tooth
      const spread = (torn ? 0.84 : 1.02) * live.tear * diffuse
      const focus = live.focus * depth
      raw = (1 - focus) * raw + focus * (rasp + (0.79 + 0.25 * mouth) * texture + spread)
    }
    if (tract) {
      const voice = tract.next(hiPhase, live.tear ? twin : hiPhase, texture, vowel, live.flow * (1 - push))
      raw += live.throat * depth * (voice - 0.79 * raw)
    }
    if (contactSource && i < contactSource.length) contactSource[i] = source + 0.53 * spreadSource
    const angle = TAU * loPhase
    if (binding) binding[i] = angle
    if (shove && i < shove.length) {
      // Lock the short punch to a low-mid harmonic of the actual body,
      // including its initial pitch sweep. It never restarts on a hold.
      const ring = angle * thump
      const knock = Math.sin(ring) + 0.34 * Math.sin(2 * ring + 0.27) + 0.21 * Math.sin(3 * ring)
      const level = smooth((t - 0.015) / 0.009) * smooth((0.1 - t) / 0.069)
      shove[i] = live.shove * level * smooth((n - 1 - i) / backFade) * 0.82 * knock
    }
    const bass = Math.sin(angle)
    const third = bass * (3 - 4 * bass * bass)
    const fifth = bass * (5 + bass * bass * (-20 + 16 * bass * bass))
    const end = smooth((n - 1 - i) / backFade)
    const weight = 0.638 * bass + (torn ? 0.139 : 0.174) * third + 0.067 * fifth
    const pocketDip = 0.25 * smooth(i / pocket) * (1 - smooth((i - pocket) / bloom))
    body[i] = weight * smooth(t * 820) * (1.03 + 0.14 * Math.exp(-t * 26) - pocketDip - 0.09 * pos) * end
    if (live.mass) {
      const floor = 0.995 * bass + 0.238 * third + 0.111 * fifth + 0.052 * Math.sin(7 * angle)
      const transfer = smooth(t / 0.023)
      const dense = floor * transfer * (1.03 - 0.105 * Math.cos(TAU * (phase + 0.14)) - 0.035 * pos) * end
      body[i] += live.mass * (dense - body[i])
    }

    if (i < duration || i < clickLength) {
      const punch = Math.sin(smack) + 0.47 * Math.sin(2 * smack + 0.25) + 0.31 * Math.sin(5 * smack)
      const snap = rng() * 2 - 1
      const tick = live.click * 0.86 * (snap - 0.72 * oldClick) * smooth(1 - i / clickLength)
      oldClick = snap
      front[i] =
        (Math.tanh(punch * 1.9) * 0.69 * Math.exp(-t * 54) * smooth(3 * (1 - i / duration)) + tick) *
        smooth(i / (sr * 0.00023)) *
        end
      if (live.smack) {
        const attack = smooth(t / 0.00033) * Math.exp(-t * 102) * smooth(1 - i / duration) * end
        const edge =
          0.48 * Math.sin(contact) + 0.33 * Math.sin(2.13 * contact + 0.1) + 0.26 * Math.sin(3.27 * contact)
        const swing = 0.48 * Math.sin(2.01 * smack) + 0.22 * Math.sin(5 * smack)
        front[i] += live.smack * attack * (edge + swing + 0.3 * punch)
        front[i] += live.smack * (1.32 * Math.tanh(front[i] / 1.32) - front[i])
        contact += (TAU * (410 + 1340 * Math.exp(-t * 155) + 2050 * Math.exp(-t * 995))) / sr
      }
      smack += (TAU * (103 + 149 * Math.exp(-t * 134) + (420 + 1600 * live.sweep) * Math.exp(-t * 1080))) / sr
    }

    // TPT state-variable filter. Moving notch splits the rasp. The optional narrow
    // parallel band is kept independent of the broad moving-EQ comparison.
    const center = live.mode === 'eq' ? shape * depth + 0.5 : opening
    const g = Math.tan((Math.PI * (345 * Math.pow(7, center))) / sr)
    const q = live.mode === 'eq' ? 0.99 : 0.57
    const b = (band + g * (raw - low)) / (1 + g * (g + q))
    const lp = low + g * b
    band = 2 * b - band
    low = 2 * lp - low
    raw = live.mode === 'eq' ? 0.31 * raw + 1.95 * b : raw - live.split * 0.57 * b
    if (live.whistle) {
      const w = Math.tan((Math.PI * (770 + 2800 * opening)) / sr)
      const bp = (narrow + w * (raw - under)) / (1 + w * (w + 0.085))
      under += 2 * w * bp
      narrow = 2 * bp - narrow
      raw += live.whistle * (0.83 * bp - 0.72 * raw)
    }
    const duty = varyDuty ? Math.cos(Math.PI * (0.07 + 0.86 * live.duty)) : fixedDuty
    const wave = Math.cos(TAU * ((i * v.rate) / beatFrames + fastShift + live.phase))
    if (varyRate) fastShift += (live.rate - v.rate) / beatFrames
    const gate = smooth(0.5 + (wave - duty) * (torn ? 0.72 : 1.3))
    // Tap the two pitched banks before the slower pump and the beat chops.
    fray?.write(i, source, spreadSource, hiPhase, live.tear ? twin : hiPhase, topHz, originalMouth, push)
    // Move pressure from the volume pulse into the formant sweep. The
    // fast gate still closes independently for explicit flutter accents.
    const pressure = live.pump * ((torn ? 1.36 : 1.16) * push - 0.98)
    const amp = (1 - live.flutter * (1 - gate)) * (1 + pressure + live.flow * live.pump * (0.62 - 0.83 * push))
    const envelope =
      smooth((i - (0.64 - 0.53 * live.pump) * pocket) / (bloom * (1 - 0.42 * live.pump))) *
      (0.99 + 0.05 * Math.cos(TAU * pos))
    const peakTime = Math.min(n * 0.58, sr * 0.165)
    const rise = peakTime + live.pump * (Math.min(n * 0.58, beatFrames * 1.16) - peakTime)
    const swell = 1 + live.bloom * (1.46 * smooth(i / rise) - 0.68)
    upper[i] =
      (torn ? 0.194 : 0.191) * raw * amp * envelope * end * swell * (1 + live.focus * (torn ? 0.15 : 0.38))
    if (gestureSource)
      gestureSource[i] = 0.19 * raspCarrier(hiPhase, topHz, sr, t) * amp * envelope * end * swell
    loPhase = (loPhase + freq / sr) % 1
    hiPhase = (hiPhase + topHz / sr) % 1
  }

  const impactCurve = voiceSamples(p.ink, 'impact', Math.min(n, Math.round(sr * 0.045)), v.impact)
  if (v.impact || impactCurve) impact(front, sr, v.color, v.impact, impactCurve)
  if (shove) for (let i = 0; i < shove.length; i++) front[i] += shove[i]
  if (contactSource) strike(front, contactSource, v.strike, sr, torn, strikeCurve)
  const punchCurve = voiceSamples(
    p.ink,
    'punch',
    Math.min(n, Math.max(Math.round(beatFrames * 0.78), Math.round(sr * 0.059))),
    v.punch ?? 0,
  )
  if (v.punch || punchCurve) beater(front, sr, torn, v.punch ?? 0, punchCurve)
  const depthCurve = gestureSource ? voiceSamples(p.ink, 'formant', n, baseDepth) : undefined
  const joint = v.routing === 'joint'
  // The independent drive uses a zero-phase filter. Edit after that stage
  // to keep its filter tails from bleeding across the gesture boundaries.
  // Joint drive must instead receive the complete performed upper.
  if (joint && spans && gestureSource) playGestures(upper, gestureSource, spans, sr, baseDepth, depthCurve)
  if (joint) fray?.mix(upper, v.fray, backFade, frayCurve)
  if (joint && binding) bind(upper, binding, sr, torn, v.bind, bindCurve)
  if (joint && (v.punch || punchCurve)) recess(upper, sr, beatFrames, v.punch ?? 0, punchCurve)
  const curves = driveInk(p.ink, n, v)
  if (v.routing !== 'dry' && (v.mix || curves?.mix)) {
    if (joint) for (let i = 0; i < n; i++) bus[i] = front[i] + body[i] + upper[i]
    // Use the internal oscillator, before the sequencer's independent
    // body gate. A hollow hit can still have the same ripped surface.
    const coupling = !joint ? voiceSamples(p.ink, 'coupling', n, v.coupling) : undefined
    const key =
      !joint && (v.coupling || coupling)
        ? body.map((x, i) => x * (coupling?.[i] ?? v.coupling) * 0.58)
        : undefined
    const fx = driveDelta(joint ? bus : upper, v, sr, key, curves)
    for (let i = 0; i < n; i++) {
      const trim = smooth(i / (sr * 0.0008)) * smooth((n - 1 - i) / backFade)
      if (joint) bus[i] = fx[i] * trim
      else upper[i] += fx[i] * trim
    }
  }
  if (!joint && spans && gestureSource) playGestures(upper, gestureSource, spans, sr, baseDepth, depthCurve)
  if (!joint) fray?.mix(upper, v.fray, backFade, frayCurve)
  if (!joint && binding) bind(upper, binding, sr, torn, v.bind, bindCurve)
  // Level is a listening control. Keep filtering and shaping exactly as in a
  // flat pass, then apply a playback envelope instead of modulating the drive.
  if (v.mode === 'level') {
    for (let i = 0; i < n; i++) {
      const scale = levelCurve ? 1 + 0.91 * levelCurve[i] : 1 + 0.91 * (openingAt(i) - 0.5) * v.motion
      upper[i] *= scale
    }
  }
  if (!joint && (v.punch || punchCurve)) recess(upper, sr, beatFrames, v.punch ?? 0, punchCurve)
  return { front, body, upper, bus }
}
