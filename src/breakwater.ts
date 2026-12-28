import type { Chain } from './chain.ts'
import { create, hit, type Gesture, type Hit, type Score } from './score.ts'
import { defaultVoice } from './voice.ts'

type Stroke = Partial<Hit>
type Bar = [Stroke, Stroke, Stroke, Stroke]
type Depth = [number, number, number, number, number]

// The middle stays rough. Let the tips flare for the high answers and
// bring the bite forward on a short hit without moving the low note.
const edge: Gesture = {
  resonance: [0.47, 0.58, 0.55, 0.51],
  grit: [0.73, 0.91, 0.95, 0.87],
  articulation: [0, 0.04, 0.03, 0],
}
const spark: Gesture = {
  resonance: [0.53, 0.64, 0.72, 0.57],
  grit: [0.94, 0.99, 0.76, 0.65],
  articulation: [0.06, 0.1, 0.04, 0.12],
}
const dark: Gesture = {
  resonance: [0.41, 0.37, 0.31, 0.39],
  grit: [0.78, 0.65, 0.56, 0.84],
  articulation: [0.03, 0.02, 0.03, 0.01],
}
const rattle: Gesture = {
  resonance: [0.42, 0.52, 0.61, 0.49],
  grit: [0.83, 0.72, 0.97, 0.92],
  articulation: [0.3, 0.95, 0.89, 0.31],
}
const rip = (upperPitch: number, gesture = edge, patch: Stroke = {}): Stroke => ({
  action: 'turn',
  upperPitch,
  gesture,
  curve: [0.24, 0.42, 0.79, 0.67],
  ...patch,
})
const high = (pitch: number, tail = 0.9) => rip(pitch, spark, { curve: [0.73, 0.83, 0.51, 0.32], tail })
// The shortened low fourth sets up a slightly late, harder minor third.
const third = { ...high(3), offset: 9, velocity: 1.07 }
const ghost = (pitch: number, offset = 0) =>
  rip(pitch, spark, { action: 'hollow', body: 0, attack: false, tail: 0.84, offset })
const repeat = (pitch: number, repeats: number) => rip(pitch, rattle, { repeats, tail: 0.97 })
const reply = (...line: [number, number, number, number]): Stroke => ({
  action: 'reply',
  velocity: 0,
  body: 0,
  attack: false,
  curve: line.map((v) => v / 7),
})
const lead = rip(0, edge, { velocity: 1.09, pinAttack: true, locked: true })
const heel = rip(-5, dark, { tail: 0.66, velocity: 0.97 })
const root: Stroke = { action: 'plain', tail: 0.99 }
const off: Stroke = { action: 'rest' }
const clipped: Stroke = { action: 'cut', tail: 0.68, velocity: 0.96 }
const knock: Stroke = { action: 'front', repeats: 2, tail: 0.05, body: 0.19, velocity: 0.91 }
const splash = rip(7, edge, { action: 'drag', body: 0.68, attack: false, velocity: 0.7 })
const shout = reply(0, 4, 2, 1)
const question: Bar = [lead, heel, root, third]
const answer: Bar = [root, heel, third, rip(2, dark)]
const march: Bar = [lead, root, root, root]
const two: Bar = [lead, root, rip(-5, dark), root]

function row(
  name: string,
  color: 'zaag' | 'krach',
  symbols: string,
  bind: Depth,
  [chorus, harmony, interval, rate]: [number, number, number, number],
  bars: [Bar, Bar, Bar, Bar],
): Score {
  const s = create(5),
    saw = color === 'zaag'
  s.name = name
  s.revision = 9
  s.bpm = 200
  s.harmony.root = 30
  const chords = symbols.split(' ')
  s.harmony.regions.forEach((r, i) => (r.symbol = chords[i]))
  s.hits = bars.flat().map((h, i) => ({ ...hit(i), ...structuredClone(h) }))
  s.slow = { period: saw ? 4 : 2, phase: 0, depth: saw ? 0.14 : 0.21 }
  s.bind = bind.map((value, i) => ({ beat: i * 4, value }))
  s.voice = {
    ...defaultVoice(color),
    sweep: 0.82,
    click: 0.17,
    clickMs: saw ? 5 : 9,
    impact: 0.68,
    shove: saw ? 0.7 : 0.83,
    strike: saw ? 0.86 : 0.74,
    smack: saw ? 0.83 : 0.56,
    pressure: saw ? 0.87 : 0.9,
    mass: 0.98,
    bind: 0.52,
    formant: saw ? 0.29 : 0.12,
    throat: saw ? 0.045 : 0,
    tilt: saw ? 0.51 : 0.31,
    tear: 1,
    fray: saw ? 0.93 : 0.87,
    grain: saw ? 0.79 : 0.87,
    split: saw ? 0.25 : 0.1,
    focus: saw ? 0.25 : 0.09,
    flow: saw ? 0.44 : 0.38,
    pump: saw ? 0.51 : 0.62,
    pulseRatio: 1,
    flutter: 0.015,
    rate: 3,
    phase: 0.1,
    motion: saw ? 0.25 : 0.16,
    routing: saw ? 'band' : 'joint',
    coupling: 0.3,
    drive: saw ? 0.75 : 0.8,
    emphasis: 0.58,
    air: saw ? 0.47 : 0.33,
    mix: saw ? 0.68 : 0.56,
    fold: saw ? 0.16 : 0.12,
    bias: 0.52,
  }
  Object.assign(s.aux, { chorus, harmony, interval, rate })
  Object.assign(s.levels, { body: saw ? 1.23 : 1.34, front: 1.13, upper: saw ? 1.26 : 1.36, pluck: 1.28 })
  Object.assign(s.support, {
    tick: 0,
    pluck: 0,
    pad: 0,
    sub: 0,
    decay: 0.77,
    timbre: 'brass',
    phrase: 'echo',
    spread: 0.38,
  })
  s.master = (saw ? -10.62 : -10.06) - 0.8 * (chorus + harmony)
  return s
}

/** A low fourth, a quick recovery and a high third. The answer leans
 * on the second until the next downbeat. All twelve rows are editable. */
export function breakwater(): Chain {
  const home = 'F#m Bm D C#'
  const bare: [number, number, number, number] = [0, 0, 7, 1]
  const line = row('Sea level', 'zaag', home, [0.26, 0.61, 0.14, 0.53, 0.71], bare, [
    question,
    answer,
    question,
    [root, heel, high(7, 0.66), clipped],
  ])
  line.master -= 0.7
  const wake = row(
    'White line',
    'zaag',
    'F#m A Bm C#',
    [0.46, 0.18, 0.72, 0.53, 0.94],
    [0.29, 0.23, 7, 2.15],
    [
      question,
      [root, heel, third, shout],
      [lead, rip(2), third, rip(7)],
      [root, repeat(0, 2), clipped, splash],
    ],
  )
  Object.assign(wake.support, { tick: 0.81, pluck: 1, pad: 0.45 })

  // Keep the floor in straight quarters as the repeated note passes from
  // the saw to the krach. The last subdivision rides a single body.
  const wall = row(
    'Stone steps',
    'krach',
    'F#m F#m D C#',
    [0.96, 0.59, 0.93, 0.8, 0.39],
    [0.1, 0.18, -5, 0.85],
    [[root, root, root, root], two, march, [root, root, repeat(0, 3), rip(-5, dark)]],
  )
  const foam = row(
    'Over the wall',
    'krach',
    home,
    [0.45, 0.94, 0.21, 0.72, 0.66],
    [0.38, 0.24, -5, 1.54],
    [two, [lead, heel, root, repeat(3, 2)], question, [root, heel, repeat(3, 3), repeat(2, 4)]],
  )
  foam.support.tick = 0.87
  const crest = row(
    'High mark',
    'zaag',
    'D A E F#m',
    [0.27, 0.79, 0.33, 0.65, 0.76],
    [0.51, 0.32, 7, 2.34],
    [
      [lead, rip(2), third, high(7)],
      [rip(5), third, rip(2), heel],
      [lead, rip(2), third, high(10)],
      [high(7), rip(5), third, reply(4, 5, 2, 0)],
    ],
  )
  Object.assign(crest.support, { pad: 0.83, pluck: 1, tick: 0.76, timbre: 'reed' })
  crest.harmony.bass = 'steps'
  const split = row(
    'Spray',
    'zaag',
    home,
    [0.49, 0.17, 0.86, 0.28, 0.9],
    [0.62, 0.29, 12, 1.93],
    [
      question,
      [root, heel, repeat(3, 3), high(2)],
      [lead, heel, repeat(0, 4), third],
      [high(7), repeat(5, 3), knock, off],
    ],
  )
  split.support.tick = 0.86

  // The effects vanish. Strip the phrase down to a single repeating
  // pitch and let the little brass player steal the expected downbeat.
  const dry = row('On the stones', 'krach', 'F#m F#m Bm C#', [0.91, 0.53, 0.08, 0.25, 0.14], bare, [
    march,
    two,
    [lead, root, clipped, root],
    [clipped, root, clipped, knock],
  ])
  dry.voice.formant = 0.04
  const trick = row('Mind the step', 'krach', 'D Bm F#m C#', [0.11, 0.23, 0.54, 0.22, 0.08], bare, [
    [shout, off, ghost(3), off],
    [reply(4, 2, 1, 0), off, knock, off],
    [lead, heel, root, off],
    [off, ghost(3, 42), ghost(2, 24), off],
  ])
  Object.assign(trick.support, { pluck: 1, decay: 0.94 })
  trick.levels.pluck = 1.64

  // Give the same krach its full attack back, now with a pair of
  // moving taps and a lower fifth on the upper return.
  const land = row(
    'All in',
    'krach',
    'F#m F#m D C#',
    [0.99, 0.87, 0.57, 0.93, 0.77],
    [0.69, 0.36, -7, 1.72],
    [march, [lead, root, rip(-5, dark), repeat(0, 2)], march, [lead, heel, repeat(0, 3), rip(3)]],
  )
  Object.assign(land.voice, { smack: 0.77, strike: 0.87, tilt: 0.42 })
  land.master -= 0.65
  const chase = row(
    'Break line',
    'krach',
    'F#m E D C#',
    [0.78, 0.29, 0.98, 0.22, 0.51],
    [0.39, 0.25, 5, 2.12],
    [question, answer, [lead, heel, rip(0), high(7)], [rip(3), repeat(3, 2), repeat(0, 4), splash]],
  )
  chase.support.tick = 0.9
  const crown = row(
    'Clear the crest',
    'zaag',
    'D A E C#',
    [0.91, 0.61, 0.19, 0.76, 0.86],
    [0.72, 0.43, 7, 2.72],
    [
      [root, rip(2), third, high(7)],
      [rip(5), third, rip(2), heel],
      [lead, rip(3), { ...high(7), offset: 9, velocity: 1.07 }, high(12)],
      [repeat(10, 2), high(7), high(2), reply(4, 2, 1, 0)],
    ],
  )
  Object.assign(crown.support, { pad: 0.85, tick: 0.79, pluck: 0.93, timbre: 'reed' })
  crown.harmony.bass = 'steps'
  const last = row(
    'Breakwater',
    'zaag',
    'F#m Bm C# F#m',
    [0.74, 0.34, 0.79, 0.93, 0.17],
    [0.41, 0.35, 7, 1.31],
    [
      question,
      answer,
      [lead, heel, repeat(0, 3), third],
      [root, ghost(7, 12), off, rip(0, dark, { pinAttack: true, velocity: 1.09, tail: 0.65, body: 0.76 })],
    ],
  )
  // Hold the opening statement straight. On the answer reach up from
  // the second to the fifth, then let the next heel take back the weight.
  const turn = (s: Score, i: number, pitch: number[]) => {
    s.hits[i].gesture = { ...s.hits[i].gesture!, pitch }
  }
  turn(line, 7, [0, 0, 5, 1])
  turn(line, 11, [0, 0, -1, -3])
  turn(wake, 3, [0, 0, -1, -3])
  turn(wake, 11, [0, 0, 3, 5])
  turn(wake, 15, [0, 0, -5, -7])
  turn(foam, 11, [0, 0, -1, -3])
  turn(crest, 3, [0, 0, -2, -2])
  turn(crest, 11, [0, 0, 2, 2])
  turn(split, 7, [0, 0, 5, 1])
  // Let the interruption make the widest bend in the most exposed spot.
  turn(trick, 14, [0, 3, -2, -7])
  turn(land, 15, [0, 0, -1, -3])
  turn(chase, 7, [0, 0, 5, 1])
  turn(chase, 15, [0, 0, 3, 5])
  turn(crown, 11, [0, 0, 0, -2])
  turn(crown, 14, [0, 1, -2, -2])
  turn(last, 7, [0, 0, 5, 1])
  turn(last, 13, [0, 0, -4, -7])

  // Spread only the return. Close the field before the exposed call,
  // open it on the krach downbeat and centre the last short answer.
  const rows: [Score, number, number][] = [
    [line, 0, 0],
    [wake, 0.15, 0.65],
    [wall, 0.65, 0.24],
    [foam, 0.24, 0.63],
    [crest, 0.63, 0.91],
    [split, 0.91, 0],
    [dry, 0, 0],
    [trick, 0, 0],
    [land, 0.94, 1],
    [chase, 1, 0.54],
    [crown, 0.68, 1],
    [last, 1, 0],
  ]
  return {
    version: 'zaagdaw/chain-1',
    name: 'Breakwater',
    scenes: rows.map(([score, start, end]) => ({
      score,
      repeat: 1,
      width: [start, end],
      transition: score.hits.at(-1)?.action === 'drag' ? 'carry' : 'cut',
    })),
  }
}
