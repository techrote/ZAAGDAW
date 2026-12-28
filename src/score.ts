import { validateLanes, type HitLanes } from './lanes.ts'
import { defaultAux, type Aux } from './upperFx.ts'
import { depthAt, trimDepth, type BindPoint } from './automation.ts'
import { defaultVoice, extension, type Voice } from './voice.ts'
import type { Gesture } from './gesture.ts'
export type { Gesture } from './gesture.ts'
import { defaultRoutes, type Route, type Lane } from './mixer.ts'
import { defaultSupport, type Support } from './support.ts'
import { defaultHarmony, solve, type Harmony } from './harmony.ts'

export const version = 'zaagdaw/1'
export const lanes: Lane[] = ['front', 'body', 'upper', 'bus', 'sample', 'pluck', 'pad', 'sub', 'tick', 'aux']
export const actions = {
  turn: 'Drawn turn',
  plain: 'Plain',
  open: 'Open',
  close: 'Close',
  cut: 'Short cut',
  flutter: 'Flutter',
  hollow: 'Hollow',
  double: 'Double',
  upper: 'Upper roll',
  front: 'Front roll',
  hold: 'Hold over',
  reply: 'Reply',
  drag: 'Drag tail',
  rest: 'Rest',
}
export type Action = keyof typeof actions
export type Hit = {
  id: string
  action: Action
  source: 'patch' | 'zaag' | 'krach' | 'sample'
  locked: boolean
  velocity: number
  length: number
  body: number
  tail: number
  attack: boolean
  offset: number
  bend: number
  upperPitch: number
  diction: number
  chop: number
  gesture: Gesture | null
  lanes?: HitLanes
  pinAttack: boolean
  curve: number[] | null
  seed: number
  repeats: number
}
export type Clip = { name: string; rate: number; data: string }
export interface Score {
  version: typeof version
  name: string
  bpm: number
  sr: number
  seed: number
  revision: number
  voice: Voice
  bind?: BindPoint[]
  aux: Aux
  support: Support
  harmony: Harmony
  routes: Route[]
  hits: Hit[]
  slow: { period: number; phase: number; depth: number }
  fill: { from: number; to: number; land: number; positionSeed: number; contentSeed: number }
  levels: Record<Lane, number>
  master: number
  safety: boolean
  clip: Clip | null
}
export const curves: Record<string, number[]> = {
  plain: [0.48, 0.48, 0.48, 0.48],
  open: [0.08, 0.26, 0.61, 0.98],
  close: [0.95, 0.72, 0.38, 0.06],
  turn: [0.24, 0.85, 0.38, 0.72],
  dip: [0.8, 0.35, 0.13, 0.74],
  late: [0.16, 0.25, 0.96, 0.19],
}
export const patterns = [
  'Rubber Choir',
  'Switchback',
  'Slow Burner',
  'Straight Eight',
  'High Contrast',
  'Bare Metal',
  'Jawbreaker',
  'Undertow',
  'Switchback - Restrained',
  'Switchback - Playful',
] as const
export function hit(i: number, action: Action = 'plain'): Hit {
  return {
    id: 'h' + i,
    action,
    source: 'patch',
    locked: false,
    velocity: 1,
    length: 1,
    body: 1,
    tail: 1,
    attack: true,
    offset: 0,
    bend: 0,
    upperPitch: 0,
    diction: 1,
    chop: 0,
    gesture: null,
    pinAttack: false,
    curve: null,
    seed: 45,
    repeats: action === 'double' ? 2 : 3,
  }
}
export function create(index = 0, original = false): Score {
  // These versions diverge only in bar twelve. Bar thirteen keeps the same attack.
  if (index === 8 || index === 9) {
    const s = create(1)
    s.name = patterns[index]
    if (index === 8) swerve(s, 'clear')
    else {
      const end = s.fill.land
      Object.assign(s.hits[end - 4], { action: 'double', bend: 3 })
      Object.assign(s.hits[end - 3], { action: 'front', repeats: 3, tail: 0.21 })
      Object.assign(s.hits[end - 2], { action: 'reply', curve: [0.14, 0.86, 0.57, 0.28], attack: false })
      Object.assign(s.hits[end - 1], { action: 'upper', repeats: 4, tail: 0.68, body: 0, bend: -5 })
    }
    return s
  }
  const bars = [4, 16, 4, 8, 16, 4][index] || 4
  const voice = defaultVoice(index === 2 || index === 4 || index === 7 ? 'krach' : 'zaag')
  const support = defaultSupport(),
    harmony = defaultHarmony(bars)
  const a: Action[] = [
    'plain',
    'plain',
    'plain',
    'plain',
    'plain',
    'plain',
    'plain',
    'plain',
    'turn',
    'plain',
    'turn',
    'close',
    'turn',
    'cut',
    'upper',
    'hollow',
  ]
  const hits = Array.from({ length: bars * 4 }, (_, i) =>
    hit(i, index === 3 || index === 5 ? 'plain' : a[i % 16]),
  )
  if (index === 0) {
    Object.assign(voice, { tear: 0.52, bloom: 0.51, mix: 0.47 })
    hits[0].action = 'turn'
    hits[3].action = 'cut'
    hits[5].action = 'open'
    hits[7].action = 'flutter'
    hits[12].action = 'plain'
    hits[14].action = 'reply'
    hits[15].action = 'hollow'
    support.phrase = 'answer'
  }
  if (bars === 16) {
    const sections: Action[][] = [
      [
        'plain',
        'plain',
        'plain',
        'plain',
        'plain',
        'plain',
        'plain',
        'cut',
        'plain',
        'plain',
        'plain',
        'plain',
        'plain',
        'plain',
        'open',
        'cut',
      ],
      [
        'turn',
        'plain',
        'plain',
        'cut',
        'turn',
        'plain',
        'open',
        'reply',
        'turn',
        'plain',
        'plain',
        'cut',
        'turn',
        'flutter',
        'close',
        'rest',
      ],
      [
        'turn',
        'hold',
        'plain',
        'close',
        'turn',
        'hold',
        'plain',
        'close',
        'turn',
        'plain',
        'turn',
        'cut',
        'hollow',
        'upper',
        'reply',
        'rest',
      ],
      [
        'plain',
        'plain',
        'plain',
        'cut',
        'plain',
        'open',
        'turn',
        'reply',
        'plain',
        'plain',
        'turn',
        'plain',
        'plain',
        'plain',
        'open',
        'cut',
      ],
    ]
    for (const [i, h] of hits.entries()) {
      h.action = sections[i >> 4][i % 16]
      if (i >= 32 && i < 44) h.source = index === 1 ? 'krach' : 'zaag'
      if (index === 4 && [7, 23, 39, 55].includes(i)) h.action = 'double'
    }
    support.phrase = 'echo'
    harmony.bass = 'steps'
  }
  if (index === 2) {
    hits.forEach(
      (h, i) => (h.action = i % 4 === 1 ? 'hold' : i % 4 === 2 ? 'flutter' : i === 15 ? 'rest' : 'turn'),
    )
    support.phrase = 'offbeat'
  }
  if (index === 5) Object.assign(support, { pad: 0, pluck: 0, sub: 0, tick: 0 })
  if (index === 6 || index === 7) {
    Object.assign(voice, {
      tear: 0.91,
      bloom: 0.83,
      click: 0.27,
      grain: 0.82,
      tilt: 0.56,
      sweep: 0.8,
      flutter: 0.51,
      rate: 4,
      duty: 0.67,
      drive: 0.64,
      fold: 0.18,
      mix: 0.24,
      curve: [0.06, 0.17, 0.9, 0.39],
      split: 0.3,
    })
    Object.assign(support, { pad: 0, pluck: 0, sub: 0, tick: 0 })
    const moves: Action[] = [
      'turn',
      'turn',
      'plain',
      'cut',
      'turn',
      'hold',
      'turn',
      'close',
      'plain',
      'turn',
      'turn',
      'cut',
      'hollow',
      'front',
      'upper',
      'rest',
    ]
    for (const [i, action] of moves.entries()) hits[i] = hit(i, action)
    hits[6].curve = [0.84, 0.4, 0.09, 0.58]
    hits[9].bend = 3
    hits[13].tail = 0.46
    hits[14].body = 0
    hits[14].bend = -5
    if (index === 7) {
      voice.rate = 6
      voice.flutter = 0.63
      voice.curve = [0.73, 0.6, 0.06, 0.84]
      hits[1].action = 'hold'
      hits[8].action = 'turn'
      hits[9].action = 'hold'
      hits[13] = hit(13, 'rest')
      hits[14] = hit(14, 'drag')
      hits[14].body = 0
      hits[15] = hit(15, 'plain')
      hits[15].tail = 0.33
    }
  }
  const land = bars === 16 ? 48 : hits.length
  const score: Score = {
    version,
    name: patterns[index] || patterns[0],
    bpm: [180, 185, 150, 180, 195, 180, 174, 166][index] || 180,
    sr: 48000,
    seed: 45,
    revision: 1,
    aux: defaultAux(),
    voice,
    support,
    harmony,
    routes: defaultRoutes(),
    hits,
    slow: { period: 4, phase: 0, depth: 0.17 },
    fill: { from: land - 4, to: land - 1, land, positionSeed: 912, contentSeed: 47 },
    levels: Object.fromEntries(lanes.map((n) => [n, 1])) as Record<Lane, number>,
    master: index >= 6 ? -8.5 : index === 0 ? -7 : -6,
    safety: true,
    clip: null,
  }
  if (!original && (index === 6 || index === 7)) revise(score, index === 6)
  return score
}

// These two sessions retain the original clock and arrival. Keep the patch
// and the revision to the performance separable for the listening bench.
function revise(s: Score, jaw: boolean) {
  s.revision = 2
  const h = s.hits
  if (jaw) {
    Object.assign(s.voice, {
      mass: 0.95,
      smack: 0.71,
      focus: 0.87,
      pump: 0.78,
      coupling: 0.22,
      tear: 0.8,
      bloom: 0.16,
      grain: 0.71,
      tilt: 0.56,
      flutter: 0.14,
      drive: 0.74,
      fold: 0.12,
      mix: 0.43,
      split: 0.21,
      curve: [0.1, 0.21, 0.87, 0.38],
    })
    s.levels.upper = 1.12
    h[1].curve = [0.3, 0.45, 0.2, 0.72]
    h[6].curve = [0.74, 0.66, 0.24, 0.13]
    h[10].curve = [0.25, 0.27, 0.44, 0.93]
    h[12].tail = 0.87
    h[13].tail = 0.18
    Object.assign(h[14], { seed: 23, velocity: 1.13, tail: 0.91 })
  } else {
    Object.assign(s.voice, {
      mass: 0.97,
      smack: 0.39,
      focus: 0.96,
      pump: 0.86,
      coupling: 0.31,
      tear: 0.86,
      bloom: 0.1,
      grain: 0.59,
      tilt: 0.55,
      flutter: 0.16,
      drive: 0.73,
      fold: 0.15,
      mix: 0.46,
      split: 0.22,
      curve: [0.46, 0.07, 0.36, 0.69],
    })
    s.levels.upper = 1.19
    h[2] = hit(2, 'hold')
    h[3] = hit(3, 'hold')
    h[6] = hit(6, 'flutter')
    h[6].seed = 41
    h[7].action = 'turn'
    h[7].curve = [0.93, 0.23, 0.58, 0.1]
    h[8].curve = [0.04, 0.17, 0.82, 1]
    h[8].seed = 50
    h[9].bend = 0
    h[10] = hit(10, 'hold')
    h[11].action = 'turn'
    h[12].bend = 7
    h[12].tail = 0.98
    h[12].velocity = 1.2
    h[14].attack = false
  }
}
export function curveFor(v: Voice, h: Hit) {
  if (h.curve) return h.curve
  if (h.action === 'turn') return v.curve
  if (['plain', 'cut', 'double', 'front'].includes(h.action)) return curves.plain
  return curves[h.action] || v.curve
}
export const maxBars = 64
export const validBars = (n: number) => n === 1 || n === 2 || (n >= 4 && n <= maxBars && n % 4 === 0)
export function resize(s: Score, bars: number) {
  if (!validBars(bars)) throw Error('Choose 1, 2 or a multiple of 4 up to 64 bars')
  const old = s.hits.length
  if (s.bind) {
    const next = 4 * bars
    if (next <= old) s.bind = trimDepth(s.bind, next)
    else {
      const prior = s.bind
      const repeated = prior.slice()
      for (let i = old; i < next; i += old) {
        if (repeated.at(-1)!.beat < i) repeated.push({ beat: i, value: depthAt(prior, old) })
        for (const p of prior) if (p.beat > 0) repeated.push({ ...p, beat: p.beat + i })
      }
      s.bind = trimDepth(repeated, next)
    }
  }
  s.hits = Array.from({ length: 4 * bars }, (_, i) =>
    i < old ? s.hits[i] : { ...structuredClone(s.hits[i % old]), id: 'h' + i },
  )
  const r = s.harmony.regions
  s.harmony.regions = Array.from({ length: bars }, (_, i) => structuredClone(r[i % r.length]))
  const land = bars * 4
  s.fill = { ...s.fill, from: land - 4, to: land - 1, land }
}
export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}
export type Trick = 'clear' | 'hole' | 'break' | 'burst' | 'drag' | 'linked' | 'detour' | 'scatter' | 'surprise'
export function swerve(s: Score, kind: Trick) {
  const f = s.fill,
    a = rng(f.positionSeed),
    b = rng(f.contentSeed)
  const candidates = s.hits
    .map((_, i) => i)
    .filter(
      (i) =>
        i >= f.from &&
        i <= f.to &&
        i < f.land &&
        !s.hits[i].locked &&
        !s.hits[i].pinAttack &&
        i !== f.land % s.hits.length,
    )
  if (!candidates.length) throw Error('No unlocked beats before this landing')
  if ((kind === 'linked' || kind === 'detour') && candidates.length < 4)
    throw Error('Give the bridge at least four unlocked beats')
  if (kind === 'scatter' && candidates.length < 3) throw Error('Scatter needs three unlocked beats')
  for (const i of candidates) Object.assign(s.hits[i], { action: 'plain', curve: null, bend: 0, upperPitch: 0 })
  const n = candidates.length
  const set = (i: number, action: Action, bend = 0) => Object.assign(s.hits[candidates[i]], { action, bend })
  if (kind === 'clear') return
  if (kind === 'linked' || kind === 'detour') {
    const steps = kind === 'linked' ? [7, 5, 3, 1] : [7, 3, 5, 1]
    steps.forEach((pitch, i) => set(n - 4 + i, 'turn', pitch))
  } else if (kind === 'scatter') {
    const pool = Array.from({ length: n }, (_, i) => i)
    for (const act of ['cut', 'upper', 'hollow'] as Action[])
      set(pool.splice(Math.floor(a() * pool.length), 1)[0], act)
  } else if (kind === 'surprise') {
    const types: Action[] = ['hollow', 'upper', 'rest', 'reply', 'cut', 'double', 'front', 'drag']
    const i = Math.floor(a() * n)
    set(i, types[Math.floor(b() * types.length)])
  } else set(n - 1, ({ hole: 'hollow', break: 'rest', burst: 'upper', drag: 'drag' } as const)[kind])
}
function assertRule(ok: unknown, label: string): asserts ok {
  if (!ok) throw Error('Invalid score field · ' + label)
}
const num = (x: number, min: number, max: number, tag: string) =>
  assertRule(Number.isFinite(x) && x >= min && x <= max, tag)
const one = (x: unknown, options: readonly unknown[], tag: string) => assertRule(options.includes(x), tag)
function shape(actual: object, schema: object, tag: string) {
  assertRule(actual && typeof actual === 'object' && !Array.isArray(actual), tag)
  const a = actual as Record<string, unknown>
  for (const k of Object.keys(actual)) assertRule(Object.hasOwn(schema, k), tag + '.' + k + ' unsupported')
  for (const [k, v] of Object.entries(schema))
    assertRule(Object.hasOwn(actual, k) && (v == null || typeof a[k] === typeof v), tag + '.' + k)
}
function line(xs: number[], n: number, lo = 0, hi = 1) {
  assertRule(Array.isArray(xs) && xs.length === n, 'curve length')
  xs.forEach((x) => num(x, lo, hi, 'curve value'))
}
export function nextAttack(s: Score, after: number) {
  for (let d = 1; d <= s.hits.length; d++) {
    const i = (after + d) % s.hits.length
    const h = s.hits[i]
    if (h.attack && h.velocity > 0 && !['hold', 'rest'].includes(h.action)) return i
  }
  return -1
}

// Never run a loaded object as code. Check limits before allocating render buffers.
export function validate(s: Score) {
  const d = create()
  if (s && typeof s === 'object' && !Object.hasOwn(s, 'aux')) s.aux = defaultAux()
  if (s?.levels && typeof s.levels === 'object' && !Object.hasOwn(s.levels, 'aux')) s.levels.aux = 1
  if (s && Object.hasOwn(s, 'bind')) d.bind = []
  shape(s, d, 'score')
  one(s.version, [version], 'version')
  one(s.sr, [44100, 48000], 'sample rate')
  assertRule(Number.isInteger(s.bpm), 'tempo')
  num(s.bpm, 100, 250, 'tempo')
  assertRule(s.name.length > 0 && s.name.length < 100, 'name')
  for (const v of [s.revision, s.seed]) num(v, 0, 4294967295, 'seed or revision')
  num(s.master, -36, 6, 'master')
  shape(s.aux, d.aux, 'upper effects')
  num(s.aux.chorus, 0, 1, 'chorus')
  num(s.aux.harmony, 0, 1, 'harmony send')
  num(s.aux.rate, 0.1, 6, 'chorus rate')
  one(s.aux.interval, [-12, -7, -5, 3, 4, 5, 7, 12], 'harmony interval')
  shape(s.levels, d.levels, 'levels')
  lanes.forEach((l) => num(s.levels[l], 0, 2, 'mix'))
  assertRule(Array.isArray(s.hits), 'events')
  assertRule(validBars(s.hits.length / 4), 'beats')
  if (Object.hasOwn(s, 'bind')) {
    assertRule(Array.isArray(s.bind) && s.bind.length > 0 && s.bind.length <= s.hits.length + 1, 'Bind points')
    let previous = -1
    for (const p of s.bind) {
      shape(p, { beat: 0, value: 0 }, 'Bind point')
      assertRule(Number.isInteger(p.beat) && p.beat > previous && p.beat <= s.hits.length, 'Bind beat')
      num(p.value, 0, 1, 'Bind depth')
      previous = p.beat
    }
  }
  shape(s.fill, d.fill, 'fill')
  shape(s.slow, d.slow, 'slow')
  for (const v of Object.values(s.fill))
    assertRule(Number.isInteger(v) && v >= 0 && v <= 4294967295, 'fill positions/seeds')
  assertRule(
    s.fill.from <= s.fill.to && s.fill.to < s.fill.land && s.fill.land <= s.hits.length,
    'variation window',
  )
  num(s.slow.period, 1, 32, 'cycle')
  num(s.slow.depth, 0, 1, 'sway')
  num(s.slow.phase, 0, 31, 'phase')
  if (s.voice && Object.keys(extension).every((k) => !Object.hasOwn(s.voice, k))) {
    Object.assign(s.voice, extension)
  }
  // The first 0.2 projects predate the optional second striker.
  if (s.voice && typeof s.voice === 'object' && !Object.hasOwn(s.voice, 'impact')) s.voice.impact = 0
  if (s.voice && typeof s.voice === 'object') {
    if (Object.hasOwn(s.voice, 'surge')) d.voice.surge = 0
    if (Object.hasOwn(s.voice, 'low')) d.voice.low = 'classic'
    if (Object.hasOwn(s.voice, 'weave')) d.voice.weave = 0
    if (!Object.hasOwn(s.voice, 'throat')) s.voice.throat = 0
    if (!Object.hasOwn(s.voice, 'flow')) s.voice.flow = 0
    if (!Object.hasOwn(s.voice, 'formant')) s.voice.formant = 1
    if (!Object.hasOwn(s.voice, 'bind')) s.voice.bind = 0
    if (!Object.hasOwn(s.voice, 'pressure')) s.voice.pressure = 0
    if (!Object.hasOwn(s.voice, 'fray')) s.voice.fray = 0
    if (!Object.hasOwn(s.voice, 'strike')) s.voice.strike = 0
    if (!Object.hasOwn(s.voice, 'shove')) s.voice.shove = 0
    if (!Object.hasOwn(s.voice, 'pulseRatio')) s.voice.pulseRatio = 1
  }
  if (s.voice && Object.hasOwn(s.voice, 'punch')) d.voice.punch = 0
  if (s.voice && Object.hasOwn(s.voice, 'space')) d.voice.space = 0
  shape(s.voice, d.voice, 'voice')
  const v = s.voice
  if (v.low !== undefined) one(v.low, ['classic', 'follow', 'open'], 'bass source')
  one(v.color, ['zaag', 'krach'], 'color')
  one(v.routing, ['dry', 'upper', 'band', 'joint'], 'route')
  one(v.mode, ['weights', 'eq', 'retune', 'slide', 'level'], 'motion type')
  one(v.oversample, [1, 2, 4, 8], 'oversampling')
  one(v.pulseRatio, [0.5, 1, 1.5, 2, 3], 'upper pulse rate')
  for (const [k, x] of Object.entries(v))
    if (typeof x === 'number' && k !== 'oversample' && k !== 'pulseRatio')
      num(
        x,
        k === 'rate' || k === 'clickMs' ? 1 : 0,
        k === 'rate' ? 12 : k === 'clickMs' ? 30 : k === 'curveMs' ? 1200 : 1,
        k,
      )
  line(v.curve, 4)
  if (s.support && Object.hasOwn(s.support, 'air')) d.support.air = false
  if (s.support && Object.hasOwn(s.support, 'onBeat')) d.support.onBeat = false
  shape(s.support, d.support, 'support')
  for (const k of ['pluck', 'pad', 'tick', 'sub', 'decay', 'spread'] as const) num(s.support[k], 0, 1, k)
  line(s.support.motif, 4, 0, 7)
  assertRule(s.support.motif.every(Number.isInteger), 'motif')
  one(s.support.timbre, ['pluck', 'brass', 'whistle', 'reed'], 'support mode')
  one(s.support.phrase, ['answer', 'echo', 'lead', 'offbeat'], 'phrase')
  const h = s.harmony
  shape(h, d.harmony, 'harmony')
  assertRule(Array.isArray(h.regions) && h.regions.length * 4 === s.hits.length, 'regions')
  for (const r of h.regions) {
    shape(r, d.harmony.regions[0], 'region')
    assertRule(r.symbol.length <= 12, 'symbol')
    num(r.cents, -100, 100, 'cents')
    if (r.pin !== null) line(r.pin, 3, 24, 100)
  }
  one(h.bass, ['pedal', 'steps', 'root', 'inversion'], 'bass')
  line(h.tuning, 12, -100, 100)
  num(h.root, 20, 43, 'root')
  num(h.low, 24, 84, 'minimum')
  num(h.high, h.low + 1, 100, 'maximum')
  solve(h)
  assertRule(Array.isArray(s.routes) && s.routes.length <= 8 && s.routes.length > 0, 'route count')
  for (const r of s.routes) {
    shape(r, d.routes[0], 'sidechain')
    one(r.detector, [...lanes, 'return'], 'key')
    one(r.target, lanes, 'target')
    one(r.band, ['full', 'low', 'lowmid', 'mid', 'high'], 'band')
    for (const [k, limit] of Object.entries({
      attack: 150,
      hold: 300,
      release: 1000,
      depth: 36,
      lookahead: 50,
    }) as [keyof typeof r, number][])
      num(r[k] as number, 0, limit, k)
  }
  if (s.clip !== null) {
    shape(s.clip, { rate: 0, name: '', data: '' }, 'clip')
    assertRule(s.clip.data.length > 0 && s.clip.data.length < 1400000 && s.clip.name.length < 300, 'sample')
    one(s.clip.rate, [44100, 48000], 'sample rate')
  }
  s.hits.forEach((h, i) => {
    if (h && typeof h === 'object') {
      if (!Object.hasOwn(h, 'upperPitch')) h.upperPitch = 0
      if (!Object.hasOwn(h, 'diction')) h.diction = 1
      if (!Object.hasOwn(h, 'chop')) h.chop = 0
      if (!Object.hasOwn(h, 'gesture')) h.gesture = null
      if (!Object.hasOwn(h, 'pinAttack')) h.pinAttack = false
    }
    const fields = hit(i)
    if (h && Object.hasOwn(h, 'lanes')) {
      validateLanes(h.lanes)
      fields.lanes = {}
    }
    shape(h, fields, 'event')
    if (h.gesture !== null) {
      const pitch = h.gesture && Object.hasOwn(h.gesture, 'pitch')
      shape(
        h.gesture,
        { resonance: [], grit: [], articulation: [], ...(pitch ? { pitch: [] } : {}) },
        'gesture',
      )
      if (pitch) line(h.gesture.pitch!, 4, -7, 7)
      line(h.gesture.resonance, 4)
      line(h.gesture.grit, 4)
      line(h.gesture.articulation, 4)
    }
    assertRule(h.id === 'h' + i, 'event ID')
    one(h.action, Object.keys(actions), 'action')
    one(h.source, ['patch', 'zaag', 'krach', 'sample'], 'source')
    if (h.source === 'sample') assertRule(s.clip, 'missing sample')
    num(h.velocity, 0, 1.25, 'velocity')
    num(h.offset, 0, 72, 'offset')
    num(h.bend, -12, 12, 'transpose')
    num(h.upperPitch, -12, 12, 'grind pitch')
    num(h.diction, 0, 1, 'diction')
    num(h.chop, 0, 1, 'hold chop')
    num(h.length, 0.12, 1.5, 'length')
    num(h.tail, 0, 1, 'tail')
    num(h.body, 0, 1, 'body')
    num(h.seed, 0, 4294967295, 'hit seed')
    one(h.repeats, [2, 3, 4, 6], 'repeats')
    if (h.curve !== null) line(h.curve, 4)
  })
  return s
}
