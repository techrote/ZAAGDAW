import { defaultVoice, GROUPS, makeBank, spectrum, W, type Voice } from './voice.ts'
import { defaultAux, type Aux } from './upperFx.ts'
import { isInkKey, keys, physical, type InkKey } from './parameters.ts'

// Warm one shared factory table on module load. No table builds, object creation,
// sorting or copying score data in render(). Each instance has its own voices,
// oscillator phases, automation overrides and effect memory.
const bank = makeBank(45)
const tau = Math.PI * 2
const wave = Float32Array.from({ length: W + 1 }, (_, i) => Math.sin((tau * i) / W))
const bark = Float32Array.from(
  wave,
  (x, i) => x + 0.68 * Math.sin((3 * tau * i) / W + 0.33) + 0.35 * Math.sin((5 * tau * i) / W + 1.12),
)
const cycle = (x: number) => x - Math.floor(x)
const clip = (x: number) => Math.min(1, Math.max(0, x))
const ease = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x))
const finite = (x: number, fallback = 0) => (Number.isFinite(x) ? x : fallback)
const mix = (a: number, b: number, x: number) => a + (b - a) * x

// Arguments in cycles. Linear interpolation also works for negative phases.
function read(table: Float32Array, x: number) {
  const u = W * x,
    k = Math.floor(u),
    i = k & (W - 1)
  return mix(table[i], table[i + 1], u - k)
}
function sin(x: number) {
  return read(wave, x)
}
function saw(x: number, step: number) {
  const p = cycle(x)
  if (p < step) return 2 * p - 1 + (1 - p / step) ** 2
  if (p > 1 - step) return 2 * p - 1 - (1 + (p - 1) / step) ** 2
  return 2 * p - 1
}
function trace(line: number[], x: number) {
  const u = 3 * clip(x),
    i = Math.min(2, u | 0)
  return mix(line[i], line[i + 1], ease(u - i))
}

type Controls = Voice & Record<InkKey, number>
function controls(): Controls {
  return {
    ...defaultVoice('zaag'),
    surge: 0,
    weave: 0,
    punch: 0,
    space: 0,
    contour: -1,
    pitch: 0,
    resonance: 0.5,
    grit: 0.5,
    articulation: 0,
    upper: 1,
    body: 1,
    chorus: 0,
    chorusRate: 1.6,
    harmoniser: 0,
  }
}
const initialAux = defaultAux()
class Rack {
  base = controls()
  current = controls()
  target = controls()
  moving: InkKey[] = []
  continuous = false
  beat = 0
  shift = 1
  bend = 1
  tuning = 1
  front = 1
  body = 1
  upper = 1
  aux = 1
  transpose = 1
  upperRatio = 1
  nextFront = 1
  nextBody = 1
  nextUpper = 1
  nextAux = 1
  preGain = 0
  gain = 0
  postGain = 0
  pitch = 1
  drive = -1
  emphasis = -1
  sheen = -1
  offset = 10
  sr: number
  step: number
  slew: number
  pre: number
  air: number
  bass: number
  floor: number
  ceiling: number
  edge: number
  high: number
  constructor(rate: number) {
    this.sr = rate
    this.step = 1 / rate
    this.beat = 3 / rate
    this.slew = 1 - Math.exp(-1 / (rate * 0.002))
    this.pre = 1 - Math.exp((-tau * 1250) / rate)
    this.air = 1 - Math.exp((-tau * 3500) / rate)
    this.bass = 1 - Math.exp((-tau * 145) / rate)
    this.floor = 1 - Math.exp((-tau * 460) / rate)
    this.ceiling = 1 - Math.exp((-tau * 5600) / rate)
    this.edge = 1 - Math.exp((-tau * 1300) / rate)
    this.high = 1 - Math.exp((-tau * 7400) / rate)
  }
  load(voice: Voice, bpm: number, aux: Aux) {
    const b = this.base
    Object.assign(b, voice)
    b.surge = voice.surge ?? 0
    b.weave = voice.weave ?? 0
    b.punch = voice.punch ?? 0
    b.space = voice.space ?? 0
    b.chorus = aux.chorus
    b.chorusRate = aux.rate
    b.harmoniser = aux.harmony
    this.tuning = 2 ** (aux.interval / 12)
    this.continuous = voice.surge !== undefined
    this.beat = Math.min(480, Math.max(1, finite(bpm, 180))) / (60 * this.sr)
    const c = this.current
    c.color = voice.color
    c.mode = voice.mode
    c.low = voice.low
    c.curve = voice.curve
    c.routing = voice.routing
    c.oversample = voice.oversample
  }
  set(key: InkKey, n: number, instant: boolean) {
    this.target[key] = n
    if (instant || key === 'contour') this.current[key] = n
    else if (this.current[key] !== n && !this.moving.includes(key)) this.moving.push(key)
  }
  snap() {
    this.upperRatio = this.transpose
    this.front = this.nextFront
    this.body = this.nextBody
    this.upper = this.nextUpper
    this.aux = this.nextAux
    for (let i = 0; i < this.moving.length; i++) {
      const k = this.moving[i]
      this.current[k] = this.target[k]
    }
    this.moving.length = 0
  }
  advance() {
    const slew = this.slew * 2
    this.front += slew * (this.nextFront - this.front)
    this.body += slew * (this.nextBody - this.body)
    this.upper += slew * (this.nextUpper - this.upper)
    this.aux += slew * (this.nextAux - this.aux)
    this.shift += this.slew * (this.bend - this.shift)
    this.upperRatio += this.slew * (this.transpose - this.upperRatio)
    for (let i = this.moving.length - 1; i >= 0; i--) {
      const key = this.moving[i]
      const d = this.target[key] - this.current[key]
      if (Math.abs(d) < 0.000001) {
        this.current[key] = this.target[key]
        this.moving[i] = this.moving[this.moving.length - 1]
        this.moving.pop()
      } else this.current[key] += d * this.slew
    }
    // The channel shares one control stream across all MIDI voices.
    const v = this.current
    if (v.emphasis !== this.emphasis) this.preGain = 10 ** (((this.emphasis = v.emphasis) - 0.5) * 0.98) - 1
    if (v.drive !== this.drive) this.gain = 2.8 * 10 ** ((this.drive = v.drive) * 0.98)
    if (v.air !== this.sheen) this.postGain = 10 ** (((this.sheen = v.air) - 0.5) * 0.98) - 1
    if (v.pitch !== this.offset) this.pitch = 2 ** ((this.offset = v.pitch) / 12)
  }
}

// First-order antiderivative antialiasing for the same knee and parallel
// fold as grind.ts. A causal sample pair replaces the offline two-sided FIR.
// Evaluate both endpoints with today's parameters to avoid control spikes.
const atThree = 0.5 + (4 / 3) * Math.log(12)
function integral(x: number) {
  const a = Math.abs(x)
  return a > 3 ? atThree + a - 3 : (x * x) / 18 + (4 / 3) * Math.log(3 + x * x)
}
function knee(x: number) {
  return x >= 3 ? 1 : x <= -3 ? -1 : (x * (27 + x * x)) / (27 + 9 * x * x)
}
function shape(x: number, prev: number, bias: number, fold: number, adaa: boolean) {
  const k = 1 + fold,
    d = x - prev
  let base, folded
  if (adaa && Math.abs(d) > 0.0001) {
    base = (integral(x + bias) - integral(prev + bias)) / d
    folded = (Math.cos(prev * k + bias) - Math.cos(x * k + bias)) / (k * d)
  } else {
    base = knee(x + bias)
    folded = Math.sin(x * k + bias)
  }
  return mix(base - knee(bias), folded - Math.sin(bias), fold * 0.72)
}
class Drive {
  floor = 0
  ceiling = 0
  pre = 0
  post = 0
  prev = 0
  prevKey = 0
  rumble = 0
  shelf = 0
  reset() {
    this.floor = this.ceiling = this.pre = this.post = this.prev = this.prevKey = this.rumble = this.shelf = 0
  }
  delta(x: number, key: number, r: Rack) {
    const v = r.current
    if (v.routing === 'dry' || !v.mix) return 0
    const joint = v.routing === 'joint'
    const band = v.routing === 'band'
    let src = x
    if (band) {
      this.floor += r.floor * (x - this.floor)
      this.ceiling += r.ceiling * (x - this.floor - this.ceiling)
      src = this.ceiling
    }
    this.pre += r.pre * (src - this.pre)
    const input = src + r.preGain * (src - this.pre) + key
    const gain = r.gain
    const b = (v.bias - 0.5) * 1.55
    const adaa = v.oversample > 1
    let wet = shape(gain * input, gain * this.prev, b, v.fold, adaa)
    if (key || this.prevKey) wet -= shape(gain * key, gain * this.prevKey, b, v.fold, adaa)
    this.prev = input
    this.prevKey = key
    wet *= joint ? 0.51 : 0.23
    this.post += r.air * (wet - this.post)
    wet += r.postGain * (wet - this.post)
    const change = wet - src
    this.rumble += (band ? r.floor : joint ? 16 * r.step * tau : r.bass) * (change - this.rumble)
    const delta = change - this.rumble
    if (!band) return v.mix * delta
    this.shelf += r.ceiling * (delta - this.shelf)
    return v.mix * this.shelf
  }
}

// A parallel upper-only return. Use a running delay line for chorus and
// two crossfaded pitch heads. Neither needs a future frame of the input.
class Returns {
  data: Float32Array
  write = 0
  age = 0
  phase = 0
  slow = 0
  head = 0
  tone = 0
  bass = 0
  constructor(sr: number) {
    this.data = new Float32Array(Math.ceil(sr * 0.05) + 4)
  }
  reset() {
    this.age = this.write = this.phase = this.slow = this.head = this.tone = this.bass = 0
  }
  tap(delay: number) {
    if (delay > this.age) return 0
    const x = this.write - delay
    const p = x < 0 ? x + this.data.length : x
    const i = p | 0
    return mix(this.data[i], this.data[(i + 1) % this.data.length], p - i)
  }
  next(x: number, r: Rack) {
    const v = r.current
    this.data[this.write] = x
    this.phase = cycle(this.phase + v.chorusRate * r.step)
    this.slow = cycle(this.slow + 0.793 * v.chorusRate * r.step)
    this.head = cycle(this.head + ((1 - r.tuning) * r.step) / 0.033)
    let y = 0
    if (v.chorus)
      y +=
        v.chorus *
        (0.71 * this.tap(r.sr * (0.009 + 0.0017 * sin(this.phase + 0.25))) +
          0.63 * this.tap(r.sr * (0.016 + 0.0021 * sin(this.slow + 0.188))))
    if (v.harmoniser) {
      const k = 0.5 - 0.5 * sin(this.head + 0.25)
      const a = this.tap(r.sr * (0.0018 + 0.033 * this.head))
      const b = this.tap(r.sr * (0.0018 + 0.033 * cycle(this.head + 0.5)))
      y += 1.18 * v.harmoniser * mix(b, a, k)
    }
    this.write = (this.write + 1) % this.data.length
    if (this.age < this.data.length) this.age++
    this.bass += r.bass * (y - this.bass)
    this.tone += r.high * (y - this.bass - this.tone)
    return this.tone
  }
}

// Shared clock for bass and lead. The top can bend independently without
// revisiting a note onset or stopping the low oscillator.
const detune = [-1, -0.59, -0.24, 0, 0.21, 0.63, 1]
const oscillator = [2, 4, 2, 1, 2, 4, 2]
const block = 24
class Note {
  gate = false
  id = 0
  hz = 0
  velocity = 0
  age = 0
  release = 0
  span = 1
  timed = false
  low = 0
  high = 0
  twin = 0
  stack = new Float64Array(7)
  travel = 0
  pulse = 0
  fast = 0
  contour = 0
  open = 0.5
  frontPhase = 0
  seed = 0
  snap = 0
  filter = 0
  band = 0
  piep = 0
  ring = 0
  cut = 0
  edge = 0
  treble = 0
  power = 0
  bind1 = 0
  bind2 = 0
  correction = 0
  last = 0
  aux = 0
  gain = new Float64Array(GROUPS)
  slope = new Float64Array(GROUPS)
  drive = new Drive()
  start(hz: number, velocity: number, id: number, length: number) {
    this.correction = this.last
    this.hz = hz
    this.velocity = velocity
    this.id = id
    this.timed = length > 0
    this.span = this.timed ? length : 1
    this.gate = true
    this.release = 1
    this.low = this.high = this.twin = this.travel = this.pulse = this.fast = this.contour = this.age = 0
    this.bind1 =
      this.bind2 =
      this.filter =
      this.band =
      this.piep =
      this.ring =
      this.cut =
      this.edge =
      this.treble =
      this.power =
        0
    this.frontPhase = this.snap = 0
    this.open = 0.5
    this.seed = 45 ^ 0x195b3712 ^ 0x6dd237d5
    this.drive.reset()
    this.gain.fill(0)
    for (let k = 0; k < 7; k++) this.stack[k] = cycle(k * 0.387 + 0.1 + detune[k] * 45 * 0.031)
  }
  silence() {
    this.gate = false
    this.release = this.aux = this.last = this.correction = 0
  }
  // Trapezoidal-integrator filters. Changing the centre frequency steers
  // the running states rather than replacing one resonator with another.
  vowel(x: number, hz: number, q: number, sr: number) {
    const g = Math.tan(Math.PI * Math.min(0.4, hz / sr))
    const b = (this.band + g * (x - this.filter)) / (1 + g * (g + q))
    this.filter += 2 * g * b
    this.band = 2 * b - this.band
    return b
  }
  peak(x: number, hz: number, sr: number) {
    const g = Math.tan(Math.PI * Math.min(0.38, hz / sr))
    const b = (this.ring + g * (x - this.piep)) / (1 + g * (g + 0.105))
    this.piep += 2 * g * b
    this.ring = 2 * b - this.ring
    return b
  }
  struck(r: Rack, t: number, hz: number, shape: number, fast: number, sub: number) {
    const v = r.current
    const zaag = v.color === 'zaag'
    const close = ease((this.pulse - 0.04) / 0.26)
    const reopen = ease((this.pulse - 0.36) / 0.51)
    const push = 1 - close + reopen
    const motion = v.mode === 'weights' || v.mode === 'retune' ? shape : 0
    const opening = clip(0.5 + v.formant * (motion + (v.resonance - 0.5) * 0.57))
    const mouth = clip(opening + v.formant * (zaag ? 0.28 : 0.24) * v.pump * (0.5 - push))
    const phase = this.high
    if (this.age % block === 0) {
      spectrum(this.slope, hz, mouth, r.sr, v, v.formant)
      for (let j = 0; j < GROUPS; j++) this.slope[j] = (this.slope[j] - this.gain[j]) / block
    }
    const a = phase * W,
      i = a | 0,
      ni = (i + 1) & (W - 1)
    const b = this.twin * W,
      k = b | 0,
      nk = (k + 1) & (W - 1)
    let raw = 0,
      doubled = 0
    for (let j = 0; j < GROUPS; j++) {
      const at = j * W
      const g = (this.gain[j] += this.slope[j])
      raw += mix(bank[at + i], bank[at + ni], a - i) * g
      if (v.tear) doubled += mix(bank[at + k], bank[at + nk], b - k) * g
    }
    const texture = raw
    const taper = ease((0.45 * r.sr - (zaag ? 45 : 18) * hz) / (0.12 * r.sr))
    if (zaag) {
      const band = 4 + 4.2 * opening
      const h = band | 0,
        f = ease(band - h)
      const p = h * phase,
        q = p + phase
      const first = read(bark, p)
      const second = read(bark, q)
      raw = 0.96 * raw + 0.84 * taper * mix(first, second, f)
    } else
      raw =
        0.9 * raw +
        (0.97 - 0.19 * v.grain) * (sin(phase * 6) + (0.85 - 0.52 * opening) * sin(phase * 18 + 0.059)) * taper
    const room = ease((0.43 * r.sr - 14 * hz) / (0.12 * r.sr))
    const edge = sin(phase * 3 + 0.057) + 0.66 * sin(phase * 5 + 0.08)
    const teeth = sin(this.twin * 7 + 0.033) + 0.55 * sin(this.twin * 14 + 0.223)
    raw += v.tear * (0.88 * doubled + room * (1.35 * (1 - 0.65 * mouth) * edge + (0.55 + 0.67 * mouth) * teeth))
    this.twin = cycle(this.twin + hz * r.step * (1 + v.tear * (0.009 + 0.018 * opening + 0.006 * sin(7.9 * t))))
    const center = v.mode === 'eq' ? shape * v.formant + 0.5 : mouth
    const g = this.vowel(raw, 345 * 7 ** center, v.mode === 'eq' ? 0.99 : 0.57, r.sr)
    raw = v.mode === 'eq' ? 0.31 * raw + 1.95 * g : raw - v.split * 0.57 * g
    raw +=
      v.formant *
      (0.78 * v.focus * (g + texture - 0.42 * raw) + v.throat * (0.84 * g + 0.47 * room * edge - 0.48 * raw))
    if (v.whistle) {
      const whistle = this.peak(raw, 770 + 2800 * opening, r.sr)
      raw += v.whistle * (0.64 * whistle - 0.64 * raw)
    }
    const duty = sin(0.25 + 0.5 * (0.07 + 0.86 * v.duty))
    const gate = ease(0.5 + (fast - duty) * (zaag ? 0.72 : 1.3))
    const pressure = v.pump * ((zaag ? 1.36 : 1.16) * push - 0.98)
    const amp = (1 - v.flutter * (1 - gate)) * (1 + pressure + v.flow * v.pump * (0.62 - 0.83 * push))
    const bloom = ease((t - (0.64 - 0.53 * v.pump) * 0.029) / (0.032 * (1 - 0.42 * v.pump)))
    const swell = 1 + v.bloom * (1.46 * ease(t / 0.165) - 0.68)
    const chop = 1 - v.articulation * ease(0.5 - 0.63 * sin(this.travel * 3 + 0.25))
    const grit = 2 * (v.grit - 0.5)
    if (v.fray || grit) {
      const fray = room * (0.8 * sin(phase * 11 + 0.08) + 0.47 * sin(phase * 17 + 0.23 * sub))
      raw += v.fray * fray * (1.55 - 0.79 * amp)
      if (grit) raw += 0.66 * grit * (Math.tanh(1.27 * raw) + fray)
    }
    const level = v.mode === 'level' ? 1 + 0.91 * shape : 1
    return 0.194 * raw * amp * bloom * swell * chop * level * (1 + 0.24 * v.focus)
  }
  surge(r: Rack, hz: number, shape: number, fast: number, sub: number) {
    const v = r.current
    const zaag = v.color === 'zaag'
    const step = Math.min(0.36, hz * r.step)
    const p = this.high,
      a = this.low
    const clock = cycle(this.travel + 0.11)
    const crest = ease(clock / 0.106) * (1 - ease((clock - 0.132) / 0.275))
    const swing = 0.5 + 0.5 * sin(this.pulse + 0.21)
    const arc = 0.5 + 0.5 * sin(this.travel * 0.5 + 0.165)
    const cut = ease((clock - 0.77) / 0.15) * (1 - ease((clock - 0.92) / 0.08))
    const flit = 0.5 * (v.articulation * sin(this.travel * 3 + 0.25) + v.flutter * fast)
    const lift =
      v.surge *
      ((zaag ? 0.84 : 0.39) * crest +
        (zaag ? 0.29 : 0.67) * swing -
        (zaag ? 0.57 : 0.49) * cut +
        (zaag ? 0.14 : 0.21) * arc +
        v.weave * (0.36 * crest - 0.37 * cut))
    const shine = ease(0.09 + 0.46 * v.resonance + 0.34 * lift + 0.51 * flit + 0.25 * shape)
    const bend = (0.015 + 0.037 * v.grit + 0.025 * shine) * sin(a + 0.0446 * sin(2 * p))
    const width = (0.003 + (0.009 + 0.024 * shine) * v.tear) * (zaag ? 0.48 : 0.165)
    let stack = 0
    for (let k = 0; k < 7; k++) {
      const det = detune[k]
      const inc = Math.min(0.39, step * oscillator[k] * (1 + width * det))
      const pos = this.stack[k] + bend * (0.4 + det) + 0.02 * sin(p * 2 + 0.115 * k)
      stack +=
        saw(pos, inc) - (0.28 + v.split * 0.59) * saw(pos + 0.48 + 0.27 * (shine - 0.5) + det * 0.045, inc)
      this.stack[k] = cycle(this.stack[k] + inc)
    }
    const lock = sin(2 * p + 0.11 * sub) + 0.66 * sin(3 * p + 0.053 * sub)
    const ridge = sin(5 * p + 0.092 * sub + 0.132 * sin(2 * p))
    const rasp = saw(4 * p + 0.072 * sub + 0.06 * ridge, Math.min(0.38, 4 * step))
    const lit = saw(8 * p + 0.14 * sub + 0.05 * lock, Math.min(0.39, 8 * step))
    const ring = ease((0.38 - 28 * step) / 0.13)
    const fray = sin(11 * p + (0.29 + shine * 0.41) * ridge + 0.32 * sub)
    const crush = saw(a + 0.028 * sub + 0.028 * sin(3 * a + 0.086 * shine), Math.min(0.38, this.hz * r.step))
    let raw
    if (zaag) {
      raw =
        0.19 * stack +
        0.47 * lock +
        0.16 * ridge +
        0.9 * rasp +
        ring * ((0.7 + 0.55 * shine) * lit + v.fray * 0.46 * fray)
    } else {
      const bite = ease(0.1 + 0.51 * shine + 0.47 * flit + 0.25 * v.resonance)
      const jaw = sin(6 * a + 0.073 * sub + (0.04 + 0.16 * shine) * sin(2 * a))
      const bit = sin(7 * p + 0.143 * ridge + 0.215 * sub)
      raw =
        (0.062 * stack +
          0.29 * lock +
          0.45 * rasp +
          ring * (0.47 * lit + (0.25 + 0.38 * shine) * bit + 0.21 * fray)) *
          (0.18 + 0.86 * bite) +
        1.57 * crush +
        jaw +
        0.36 * ring * sin(17 * a + 0.18 * sub)
    }
    if (v.weave) {
      const width = 0.09 + 0.24 * v.resonance + 0.14 * (1 - ease(Math.sqrt(this.power))) + 0.11 * crest
      const angle = p * 3 + 0.035 * crush
      const inc = Math.min(0.35, 3 * step)
      const pulse = saw(angle, inc) - saw(angle + width, inc)
      const reed =
        0.45 * stack +
        1.18 * pulse +
        0.88 * rasp +
        ring * (0.3 + 0.52 * v.grit + 0.85 * crest) * saw(angle * 3 + 0.16 * pulse, Math.min(0.38, 9 * step)) +
        (zaag ? 0.32 : 1.12) * crush
      raw = mix(raw, reed, v.weave)
    }
    const bp = this.vowel(
      raw,
      (zaag ? 540 : 197) * 2 ** (1.27 * shine + 0.42 * flit),
      0.22 + 0.37 * (1 - shine),
      r.sr,
    )
    const loaded =
      raw +
      (0.44 + 0.54 * shine) * (0.65 + v.focus * 1.66) * bp * (1 - 0.92 * v.weave) +
      ((zaag ? 0.35 : 1.36) + 1.1 * v.coupling) * sub * (1.3 - lift + v.weave * (lift - 0.91))
    const rip = Math.tanh(loaded * (2.55 + v.grit * 2.86 + lift * 1.3))
    this.cut += (v.low === 'open' ? tau * 9 * r.step : r.bass) * (rip - this.cut)
    const high = rip - this.cut
    this.edge += r.edge * (high - this.edge)
    const bright = 0.68 * high + (high - this.edge) * (0.36 + v.tilt * 0.72 + 0.6 * shine)
    const x = cycle(this.travel)
    const bell = v.whistle
      ? this.peak(bright, 680 + 310 * v.resonance + 145 * shine - 171 * ease(x / 0.4), r.sr)
      : 0
    const flash = v.whistle * ease(x / 0.035) * (1 - ease((x - 0.14) / 0.26))
    const fused = Math.tanh((1.22 + v.grit * 1.06) * (bright + flash * 3.9 * bell))
    this.treble += r.high * (fused - this.treble)
    const env = Math.max(
      0.085,
      (zaag ? 0.6 : 0.71) +
        0.27 * v.flow +
        v.pump * (lift - (zaag ? 0.28 : 0.37)) +
        (zaag ? 0.53 : 0.94) * flit,
    )
    const y =
      env *
      (0.84 + 0.21 * v.grit) *
      (0.62 + v.grain * (0.24 + 0.29 * v.grit)) *
      (0.79 * this.treble + 0.3 * bright + 0.086 * raw)
    const diff = y * y - this.power
    this.power += r.step * (diff > 0 ? 166 : 19) * diff
    return y
  }

  front(r: Rack, t: number, voice: number) {
    if (t > 0.1) return 0
    const v = r.current
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0
    const noise = (this.seed >>> 0) / 2147483648 - 1
    const tick = v.click * 0.86 * (noise - 0.72 * this.snap) * ease(1 - (1000 * t) / v.clickMs)
    this.snap = noise
    const p = this.frontPhase
    const punch = sin(p) + 0.47 * sin(2 * p + 0.04) + 0.31 * sin(5 * p)
    // Keep the unwrapped phase through contact. The subharmonic below
    // must be able to complete both halves before the phase resets.
    this.frontPhase =
      p + r.step * (103 + 149 * Math.exp(-134 * t) + (420 + 1600 * v.sweep) * Math.exp(-1080 * t))
    const pop = Math.tanh(1.9 * punch) * 0.69 * Math.exp(-54 * t) * ease(3 * (1 - t / 0.066))
    const smack = v.smack * Math.exp(-102 * t) * (0.48 * sin(4 * p) + 0.27 * sin(9 * p + 0.16) + 0.5 * punch)
    const knock =
      v.shove *
      ease((t - 0.015) / 0.009) *
      ease((0.1 - t) / 0.069) *
      0.82 *
      sin(this.low * Math.max(1, Math.round(134 / this.hz)))
    const snap =
      (v.impact * (0.36 * noise + 0.22 * sin(6 * p)) + v.strike * (0.31 * sin(9 * this.high) + voice)) *
      Math.exp(-47 * t)
    return (
      (tick + pop + smack + snap + knock + v.punch * sin(p * 0.5) * Math.exp(-36 * t)) *
      ease(t / 0.00023) *
      ease((0.1 - t) / 0.008)
    )
  }
  sample(r: Rack) {
    if (!this.release) return 0
    const v = r.current,
      t = this.age * r.step
    const zaag = v.color === 'zaag'
    const path = r.continuous ? 0.5 - 0.5 * sin(this.travel * 0.5 + 0.25) : this.contour
    const target = v.contour < 0 ? trace(v.curve, path) : v.contour
    this.open = this.age ? this.open + (target - this.open) * r.slew : target
    const shape = (this.open - 0.5) * v.motion
    const sweep = r.continuous || t > 0.2 ? 0 : v.sweep * (155 * Math.exp(-244 * t) + 28 * Math.exp(-70 * t))
    const slide = v.mode === 'slide' ? 2 ** (1.35 * shape) : 1
    const hz = this.hz * r.shift
    const low = Math.min(0.4 * r.sr, (hz + sweep) * slide)
    const shift = v.mode === 'retune' ? 2 ** (0.48 * shape) : 1
    const high = Math.min(
      0.4 * r.sr,
      ((v.follow * hz + (1 - v.follow) * 46.25) * r.pitch * r.upperRatio * shift + sweep * v.follow) * slide,
    )
    const sub = sin(this.low),
      fast = sin(this.fast + v.phase + 0.25)
    let upper = r.continuous ? this.surge(r, high, shape, fast, sub) : this.struck(r, t, high, shape, fast, sub)
    let body,
      front = 0
    if (r.continuous) {
      const gain = 0.9 + 0.32 * v.mass
      if (v.low === 'open') body = 0
      else if (v.low === 'follow')
        body =
          gain *
          (0.77 + 0.27 * ease((Math.sqrt(this.power) - 0.28) / 0.96)) *
          (sub + 0.083 * sin(2 * this.low + 0.054 * sub))
      else
        body =
          gain *
          (0.76 + v.surge * (0.09 * sin(this.travel * 0.5 + 0.165) + 0.13 * sin(this.pulse + 0.21) + 0.07)) *
          (Math.tanh((1.35 + v.mass * 0.88) * sub) + 0.105 * sin(3 * this.low + 0.051 * sub))
    } else {
      const s = sub * sub
      const third = sub * (3 - 4 * s),
        fifth = sub * (5 + s * (-20 + 16 * s))
      const pocket = 0.25 * ease(t / 0.029) * (1 - ease((t - 0.029) / 0.032))
      const weight = 0.638 * sub + (zaag ? 0.139 : 0.174) * third + 0.067 * fifth
      const floor = 0.995 * sub + 0.238 * third + 0.111 * fifth + 0.052 * sin(7 * this.low)
      const pos = Math.min(1, this.travel / this.span)
      body = mix(
        weight * ease(t * 820) * (1.03 + 0.14 * Math.exp(-t * 26) - pocket - 0.09 * pos),
        floor * ease(t / 0.023) * (1.03 - 0.105 * sin(this.travel + 0.39) - 0.035 * pos),
        v.mass,
      )
      front = this.front(r, t, upper) * r.front
    }
    if (v.bind) {
      const g =
        (zaag ? 1160 : 840) *
        Math.PI *
        r.step *
        2 ** (1.73 * sin(this.low - 0.054) + 0.48 * sin(2 * this.low + 0.148))
      const a = (g - 1) / (g + 1),
        b = Math.sqrt(1 - a * a)
      const w = a * upper + b * this.bind1
      this.bind1 = b * upper - a * this.bind1
      const z = a * w + b * this.bind2
      this.bind2 = b * w - a * this.bind2
      upper += v.bind * ease((t - 0.008) / 0.027) * (z * (0.96 + 0.31 * sin(2 * this.low + 0.148)) - upper)
    }
    const joint = v.routing === 'joint'
    if (!joint) upper += this.drive.delta(upper, r.continuous ? 0 : 0.58 * body * v.coupling, r)
    // When the sequencer knows the end, open the same early upper gap as
    // Tail space. A held MIDI key only starts closing after its note-off.
    if (v.space) {
      const gap = Math.min(0.048 * v.space * r.sr * r.beat, 0.42 * this.span)
      if (this.timed) upper *= ease(((this.span - this.travel) / gap - 0.19) / 0.81)
      else if (!this.gate) upper *= ease((this.release - 0.56 * v.space) / (1 - 0.56 * v.space))
    }
    upper *= v.upper
    body *= v.body * r.body
    // Keep the upper send independent of its mixer fader.
    let x = front + body + upper * r.upper
    if (joint) x += this.drive.delta(x, 0, r)
    if (v.routing !== 'dry' && v.pressure) {
      const limit = zaag ? 1.19 : 0.98
      const a = Math.abs(x) - 0.76 * limit
      if (a > 0)
        x +=
          Math.sign(x) *
          v.pressure *
          Math.min(1, 2 * v.mix) *
          (0.24 * limit * Math.tanh(a / (0.24 * limit)) - a)
    }
    this.low = cycle(this.low + low * r.step)
    this.high = cycle(this.high + high * r.step)
    this.travel += r.beat
    this.fast = cycle(this.fast + v.rate * r.beat)
    this.pulse = cycle(this.pulse + v.pulseRatio * r.beat)
    this.contour = Math.min(
      1,
      this.contour + (v.curveMs ? (1000 * r.step) / Math.max(1, v.curveMs) : r.beat / this.span),
    )
    const env = this.velocity * ease(this.release) * ease(t / (r.continuous ? 0.005 : 0.0004))
    this.age++
    if (!this.gate) this.release = Math.max(0, this.release - r.step / 0.014)
    this.aux = upper * env
    this.last = x * env + this.correction * (1 - ease(t / 0.0018))
    if (!this.release) this.silence()
    return this.last
  }
}

/** A self-contained, bounded-voice, mono performance engine. MIDI note
 * numbers can be fractional. A distinct ID allows overlapping unisons. */
export class LiveVoice {
  private rack: Rack
  private notes: Note[]
  private send: Returns
  private dc = 0
  constructor(rate: number, maxNotes = 6) {
    if (!Number.isFinite(rate) || rate < 8000 || rate > 384000) throw RangeError('Invalid audio rate')
    this.rack = new Rack(rate)
    this.notes = Array.from(
      { length: Math.max(1, Math.min(16, Math.floor(finite(maxNotes, 6)))) },
      () => new Note(),
    )
    this.send = new Returns(rate)
    this.patch(defaultVoice('zaag'), 180)
  }
  get active() {
    let count = 0
    for (let i = 0; i < this.notes.length; i++) if (this.notes[i].release) count++
    return count
  }
  patch(voice: Voice, bpm: number, aux: Aux = initialAux) {
    this.rack.load(voice, bpm, aux)
    this.clearParam()
  }
  levels(front: number, body: number, upper: number, aux = 1) {
    const r = this.rack
    r.nextFront = finite(front)
    r.nextBody = finite(body)
    r.nextUpper = finite(upper)
    r.nextAux = finite(aux)
  }
  param(key: InkKey, value: number) {
    if (isInkKey(key) && Number.isFinite(value)) this.rack.set(key, physical(key, clip(value)), !this.active)
  }
  clearParam(key?: InkKey) {
    const instant = !this.active
    if (key === undefined) {
      for (let j = 0; j < keys.length; j++) this.rack.set(keys[j], this.rack.base[keys[j]], instant)
    } else if (isInkKey(key)) this.rack.set(key, this.rack.base[key], instant)
  }
  // The beat's ±12 semitone transpose and the ±7 semitone local pitch
  // drawing add together, without retuning the low anchor.
  transposeUpper(semitones: number) {
    const n = Math.max(-12, Math.min(12, finite(semitones)))
    this.rack.transpose = n ? 2 ** (n / 12) : 1
  }
  bend(semitones: number) {
    this.rack.bend = 2 ** (Math.max(-48, Math.min(48, finite(semitones))) / 12)
    if (!this.active) this.rack.shift = this.rack.bend
  }
  noteOn(note: number, velocity: number, id = note, durationBeats = 0) {
    if (!Number.isFinite(note) || !Number.isFinite(id)) return
    if (!(velocity > 0)) return this.noteOff(id)
    if (!this.active || this.notes.length === 1) this.rack.snap()
    let best = this.notes[0]
    for (let i = 0; i < this.notes.length; i++) {
      const n = this.notes[i]
      if (n.release && n.id === id) {
        best = n
        break
      }
      if (n.release < best.release || (n.release === best.release && n.age > best.age)) best = n
    }
    const hz = 440 * 2 ** ((Math.min(127, Math.max(0, note)) - 69) / 12)
    best.start(hz, clip(velocity / 127), id, Math.max(0, finite(durationBeats)))
  }
  noteOff(id: number) {
    for (let i = 0; i < this.notes.length; i++) if (this.notes[i].id === id) this.notes[i].gate = false
  }
  panic() {
    for (let i = 0; i < this.notes.length; i++) this.notes[i].silence()
    this.send.reset()
    this.dc = 0
    this.rack.shift = this.rack.bend = 1
    this.rack.upperRatio = this.rack.transpose = 1
  }
  // The sequence already applies the scene master gain and its own
  // safety stage. Only the unaccompanied keyboard needs a monitor trim.
  render(out: Float32Array, start = 0, end = out.length, raw = false) {
    const r = this.rack
    if (!this.active) {
      this.dc = 0
      this.send.reset()
      out.fill(0, start, end)
      return
    }
    for (let i = start; i < end; i++) {
      r.advance()
      let x = 0,
        send = 0,
        release = 0
      for (let j = 0; j < this.notes.length; j++) {
        const n = this.notes[j]
        if (!n.release) continue
        x += n.sample(r)
        send += n.aux
        release = Math.max(release, n.release)
      }
      if (!release) {
        out.fill(0, i, end)
        this.send.reset()
        this.dc = 0
        break
      }
      // Gate delayed returns and the DC correction through the end of
      // the final release, then silence the whole channel exactly.
      const gate = ease(release * 2)
      x += gate * r.aux * this.send.next(send, r)
      this.dc += tau * 9 * r.step * (x - this.dc)
      const clean = x - this.dc * gate
      out[i] = raw ? clean : 0.88 * Math.tanh(0.47 * clean)
    }
  }
}
