import type { Chain } from './chain.ts'
import { create, hit, type Gesture } from './score.ts'
import { defaultVoice } from './voice.ts'
import type { Width } from './width.ts'

// All four points of a stroke belong to the same running oscillator.
// The second and fourth subdivisions can lift while the low stays open.
const strokes = {
  crest: {
    resonance: [0.58, 0.65, 0.46, 0.39],
    grit: [0.94, 0.86, 0.67, 0.49],
    articulation: [0.23, 0.11, 0.06, 0.04],
  },
  rise: {
    resonance: [0.38, 0.44, 0.54, 0.61],
    grit: [0.51, 0.56, 0.82, 0.98],
    articulation: [0.05, 0.16, 0.38, 0.12],
  },
  roll: {
    resonance: [0.45, 0.64, 0.57, 0.48],
    grit: [0.58, 0.87, 0.89, 0.68],
    articulation: [0.08, 0.6, 0.88, 0.3],
  },
  turn: {
    resonance: [0.49, 0.7, 0.59, 0.34],
    grit: [0.72, 0.9, 0.6, 0.38],
    articulation: [0.14, 0.18, 0.29, 0.11],
  },
  sink: {
    resonance: [0.45, 0.33, 0.27, 0.43],
    grit: [0.63, 0.45, 0.36, 0.52],
    articulation: [0.05, 0.04, 0.03, 0.06],
  },
} satisfies Record<string, Gesture>

type Tone = [number, keyof typeof strokes, number?, number[]?]
type Bar = [Tone, Tone, Tone, Tone]
const crest = (n: number): Tone => [n, 'crest']
const rise = (n: number): Tone => [n, 'rise']
const sink = (n: number): Tone => [n, 'sink']
const roll = (n: number, rate: 2 | 3 | 4 | 6): Tone => [n, 'roll', rate]
const turn = (n: number, peak: number, end: number): Tone => [n, 'turn', 2, [0, 0, peak, end]]

// The end of the hook bends from A back through G# into the pedal.
const hook: Bar = [crest(0), rise(0), turn(3, 4, -1), sink(2)]
const answer: Bar = [crest(0), rise(3), roll(7, 3), turn(7, -2, -4)]
const low: Bar = [crest(0), sink(0), rise(-5), roll(-5, 2)]
const pull: Bar = [crest(0), roll(0, 3), rise(0), turn(2, 1, -2)]

function scene(
  name: string,
  color: 'zaag' | 'krach',
  chords: string,
  bars: [Bar, Bar, Bar, Bar],
  width: Width,
  [chorus, harmony, interval, rate]: [number, number, number, number],
  [surge, flutter, speed]: [number, number, number],
  bind: [number, number, number, number, number],
): Chain['scenes'][number] {
  const score = create(5)
  const saw = color === 'zaag'
  score.name = name
  score.bpm = 192
  score.revision = 11
  score.harmony.root = 30
  score.harmony.bass = 'pedal'
  chords.split(' ').forEach((s, i) => (score.harmony.regions[i].symbol = s))
  score.hits = bars.flat().map(([upperPitch, shape, repeats = 2, pitch], i) => ({
    ...hit(i, i ? 'hold' : 'turn'),
    attack: false,
    diction: 0,
    upperPitch,
    repeats,
    gesture: { ...structuredClone(strokes[shape]), ...(pitch ? { pitch: pitch.slice() } : {}) },
  }))
  score.voice = {
    ...defaultVoice(color),
    surge: Math.min(1, surge + (saw ? 0.07 : 0.05)),
    sweep: 0,
    click: 0,
    whistle: 0.64,
    mass: 0.91,
    pump: saw ? 0.68 : 0.63,
    flow: saw ? 0.74 : 0.87,
    pulseRatio: saw ? 1 : 0.5,
    focus: saw ? 0.36 : 0.31,
    motion: saw ? 0.74 : 0.56,
    formant: saw ? 0.42 : 0.27,
    throat: saw ? 0.14 : 0.05,
    grain: 0.77,
    tear: 1,
    fray: saw ? 0.7 : 0.64,
    tilt: saw ? 0.62 : 0.66,
    split: saw ? 0.28 : 0.16,
    flutter,
    rate: speed,
    duty: 0.64,
    phase: 0.08,
    pressure: saw ? 0.92 : 0.84,
    routing: saw ? 'band' : 'joint',
    drive: saw ? 0.72 : 0.91,
    mix: saw ? 0.34 : 0.54,
    coupling: saw ? 0.32 : 0.54,
    fold: saw ? 0.16 : 0.12,
  }
  score.bind = bind.map((value, i) => ({ beat: i * 4, value }))
  score.aux = { chorus, harmony, interval, rate }
  score.master = saw ? -15.9 : -15.5
  score.bind.forEach((p) => (p.value *= saw ? 0.31 : 0.19))
  score.aux.harmony *= 0.51
  score.aux.chorus *= saw ? 1.03 : 0.85
  Object.assign(score.levels, { body: saw ? 1.36 : 1.61, aux: saw ? 1.09 : 1, upper: saw ? 1.13 : 1.17 })
  return { score, repeat: 1, width, transition: 'cut' }
}

export function riptide(): Chain {
  // Four bars at a time on a single bass note. The fifth in the answer
  // becomes the floor of the next phrase, then drops an octave at 0:10.
  const swell = scene(
    'Long swell',
    'zaag',
    'F#m F#m D C#',
    [hook, answer, [crest(3), rise(3), turn(8, -1, -3), rise(5)], [crest(7), roll(7, 3), sink(2), rise(-1)]],
    [0.65, 0.95],
    [0.59, 0.36, 7, 1.6],
    [0.83, 0.13, 3],
    [0.41, 0.65, 0.34, 0.82, 0.5],
  )
  const catchUp = scene(
    'Catch the fifth',
    'zaag',
    'F#m A Bm C#m',
    [
      hook,
      [crest(3), roll(3, 3), rise(7), turn(10, 2, -2)],
      [crest(8), sink(5), roll(5, 4), rise(0)],
      [crest(2), rise(7), roll(7, 3), roll(7, 6)],
    ],
    [0.95, 0.73],
    [0.66, 0.31, -5, 2.4],
    [0.86, 0.2, 4],
    [0.5, 0.74, 0.85, 0.35, 0.88],
  )
  const tow = scene(
    'Low pull',
    'krach',
    'F#m F#m D E',
    [
      [crest(-5), rise(-5), sink(0), rise(0)],
      low,
      [crest(-4), sink(-4), rise(0), roll(0, 3)],
      [crest(-2), sink(-2), roll(2, 2), rise(2)],
    ],
    [0.73, 0.87],
    [0.49, 0.42, 12, 0.8],
    [0.94, 0.14, 2],
    [0.88, 0.67, 0.93, 0.62, 0.81],
  )
  // The tops accelerate in pairs and triplets over the same two-beat sway.
  const spiral = scene(
    'Three against two',
    'krach',
    'F#m D Bm C#',
    [
      low,
      [crest(0), roll(0, 2), rise(3), roll(3, 3)],
      [crest(5), roll(5, 3), sink(0), roll(0, 4)],
      [crest(-5), roll(-5, 4), turn(-1, 3, 3), roll(2, 6)],
    ],
    [0.87, 1],
    [0.61, 0.35, 7, 1.6],
    [0.89, 0.24, 3],
    [0.81, 0.52, 0.82, 0.59, 0.92],
  )
  const lift = scene(
    'High water',
    'zaag',
    'F#m D A E',
    [
      pull,
      [crest(3), rise(3), turn(8, 4, -1), roll(7, 3)],
      [crest(10), rise(10), turn(12, -2, -5), sink(7)],
      [crest(5), roll(5, 4), sink(2), turn(-2, -2, -3)],
    ],
    [1, 0.52],
    [0.68, 0.37, -5, 2.1],
    [0.81, 0.16, 4],
    [0.92, 0.31, 0.64, 0.48, 0.22],
  )
  const slack = scene(
    'Slack water',
    'krach',
    'F#m D F#m C#',
    [
      [sink(-5), sink(-5), rise(0), sink(0)],
      [sink(0), rise(0), turn(3, -3, -3), sink(0)],
      hook,
      [roll(2, 3), roll(2, 6), turn(7, -5, -7), sink(0)],
    ],
    [0.52, 0.08],
    [0.26, 0.22, 12, 0.4],
    [0.66, 0.08, 2],
    [0.22, 0.09, 0.26, 0.81, 0.1],
  )
  slack.score.hits[15] = { ...hit(15, 'rest'), attack: false }
  const returnWave = scene(
    'Full flood',
    'krach',
    'F#m F#m D C#',
    [hook, pull, [crest(0), roll(0, 4), rise(3), roll(3, 6)], [crest(2), rise(2), roll(7, 6), turn(7, -2, -7)]],
    [1, 0.91],
    [0.74, 0.42, 7, 1.6],
    [0.97, 0.21, 4],
    [0.94, 0.62, 0.79, 0.9, 0.7],
  )
  const home = scene(
    'Riptide',
    'zaag',
    'F#m F#m C# F#m',
    [hook, answer, [crest(2), roll(2, 3), rise(-1), roll(-1, 6)], [crest(0), rise(0), turn(3, 4, -3), sink(0)]],
    [0.91, 0.64],
    [0.63, 0.39, 7, 1.6],
    [0.85, 0.16, 3],
    [0.7, 0.59, 0.79, 0.56, 0.41],
  )
  // Push against the two-beat motion. Keep the first four kicks
  // low, then let the upper answer open out on the next bar.
  tow.score.voice.pump = 0.47
  tow.score.voice.split = 0.48
  spiral.score.voice.coupling = 0.24
  spiral.score.voice.tilt = 0.74
  spiral.score.aux.chorus = 0.62
  slack.score.voice.pump = 0.43
  slack.score.voice.tilt = 0.24
  slack.score.voice.fray = 0.08
  slack.score.voice.flow = 0.43
  slack.score.levels.upper = 0.84
  returnWave.score.master = -16.35
  returnWave.score.voice.flow = 0.96
  // Six flecks across 128 beats. The surrounding lead stays broad.
  for (const [row, i, depth] of [
    [swell, 6, 0.67],
    [catchUp, 15, 0.9],
    [spiral, 7, 0.71],
    [lift, 3, 0.74],
    [returnWave, 7, 0.86],
    [home, 14, 0.61],
  ] as const)
    row.score.hits[i].diction = depth
  return {
    version: 'zaagdaw/chain-1',
    name: 'Riptide',
    scenes: [swell, catchUp, tow, spiral, lift, slack, returnWave, home],
  }
}
