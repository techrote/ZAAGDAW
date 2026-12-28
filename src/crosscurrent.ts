import type { Chain } from './chain.ts'
import { create, hit, type Gesture, type Hit, type Score } from './score.ts'
import { defaultVoice } from './voice.ts'

type Note = Partial<Hit>
type Bar = [Note, Note, Note, Note]
type Point = [beat: number, value: number]

// Keep the resonance close to neutral. The notes, pitch of the rip and
// short breaks in its edge carry the hook above a straight kick pulse.
const rise: Gesture = {
  resonance: [0.42, 0.48, 0.59, 0.72],
  grit: [0.68, 0.94, 0.89, 0.82],
  articulation: [0.07, 0, 0, 0.07],
}
const fall: Gesture = {
  resonance: [0.67, 0.61, 0.51, 0.36],
  grit: [0.79, 0.86, 0.85, 0.61],
  articulation: [0.04, 0.03, 0.05, 0],
}
const cup: Gesture = {
  resonance: [0.45, 0.32, 0.31, 0.49],
  grit: [0.84, 0.72, 0.57, 0.85],
  articulation: [0, 0, 0.04, 0.09],
}
const skip: Gesture = {
  resonance: [0.52, 0.67, 0.59, 0.46],
  grit: [0.89, 0.67, 0.91, 0.74],
  articulation: [0.16, 0.87, 0.99, 0.58],
}
const arc: Gesture = {
  resonance: [0.43, 0.58, 0.56, 0.39],
  grit: [0.98, 0.84, 0.73, 0.69],
  articulation: [0.07, 0, 0.21, 0.14],
}

function note(upperPitch: number, gesture = arc, patch: Note = {}): Note {
  return { action: 'turn', upperPitch, gesture, curve: [0.21, 0.84, 0.57, 0.14], ...patch }
}
function air(pitch: number, gesture = fall, offset = 0): Note {
  return note(pitch, gesture, { action: 'hollow', attack: false, body: 0, offset, tail: 0.81 })
}
function hold(gesture: Gesture, repeats = 2): Note {
  return { action: 'hold', gesture, repeats }
}
function reply(curve: number[]): Note {
  return { action: 'reply', velocity: 0, attack: false, body: 0, curve: curve.map((n) => n / 7) }
}
const rest: Note = { action: 'rest' }
const snip: Note = { action: 'cut', tail: 0.48, body: 0.84, velocity: 0.92 }
const one = note(0, rise, { pinAttack: true, locked: true, curve: [0.11, 0.39, 0.95, 0.4] })
const flick = note(7, fall, { tail: 0.79, velocity: 0.94 })
const crest = note(10, rise, { curve: [0.18, 0.72, 0.92, 0.25], velocity: 1.05 })
const slip = note(2, cup, { offset: 4, tail: 0.92 })
const step: Note = { action: 'plain', tail: 0.95, velocity: 0.98 }
const call: Bar = [one, step, flick, crest]
const answer: Bar = [note(10, fall), note(7, cup, { tail: 0.84 }), note(3), slip]
const reed = reply([6, 4, 2, 1])

function section(
  name: string,
  color: 'zaag' | 'krach',
  chords: string,
  points: Point[],
  bars: [Bar, Bar, Bar, Bar],
): Score {
  const s = create(5)
  s.name = name
  s.bpm = 192
  s.revision = 8
  s.harmony.root = 28 // E1 pedal
  const symbols = chords.split(' ')
  s.harmony.regions.forEach((r, i) => (r.symbol = symbols[i]))
  s.hits = bars.flat().map((b, i) => ({ ...hit(i), ...structuredClone(b) }))
  s.slow = { period: color === 'zaag' ? 8 : 2, phase: 0, depth: color === 'zaag' ? 0.11 : 0.16 }
  Object.assign(s.support, {
    pad: 0,
    pluck: 0,
    sub: 0,
    tick: 0,
    timbre: 'reed',
    phrase: 'echo',
    spread: 0.43,
    decay: 0.79,
  })
  const broad = color === 'zaag'
  s.voice = {
    ...defaultVoice(color),
    bind: 0.3,
    formant: broad ? 0.29 : 0.17,
    sweep: 0.84,
    click: 0.14,
    clickMs: 6,
    mass: 0.97,
    impact: broad ? 0.63 : 0.72,
    strike: broad ? 0.85 : 0.69,
    shove: broad ? 0.61 : 0.79,
    smack: broad ? 0.89 : 0.49,
    pressure: broad ? 0.79 : 0.87,
    fray: broad ? 0.88 : 0.95,
    tear: 0.98,
    grain: broad ? 0.69 : 0.83,
    tilt: broad ? 0.46 : 0.31,
    focus: broad ? 0.22 : 0.11,
    throat: broad ? 0.06 : 0,
    split: broad ? 0.18 : 0.14,
    flow: broad ? 0.54 : 0.45,
    pump: broad ? 0.31 : 0.43,
    pulseRatio: broad ? 1 : 0.5,
    rate: 3,
    flutter: 0.04,
    phase: 0.03,
    routing: broad ? 'band' : 'joint',
    coupling: 0.23,
    mix: broad ? 0.66 : 0.49,
    motion: broad ? 0.32 : 0.19,
    drive: 0.82,
    fold: broad ? 0.19 : 0.14,
    bias: 0.48,
    emphasis: 0.53,
    air: 0.42,
  }
  s.aux = broad
    ? { chorus: 0.46, harmony: 0.26, interval: 7, rate: 2.3 }
    : { chorus: 0.24, harmony: 0.13, interval: -5, rate: 1.34 }
  s.bind = points.map(([beat, value]) => ({ beat, value }))
  Object.assign(s.levels, { front: 1.1, body: broad ? 1.18 : 1.28, upper: broad ? 1.18 : 1.31 })
  s.master = broad ? -10.3 : -9.7
  return s
}

/** Crosscurrent. Above the straight pulse, accents group in threes
 * then twos. Only the upper voice jumps the minor seventh. */
export function crosscurrent(): Chain {
  const first = section(
    'Against four',
    'zaag',
    'Em C Em B',
    [
      [0, 0.07],
      [3, 0.19],
      [5, 0.74],
      [8, 0.12],
      [11, 0.34],
      [14, 0.91],
      [16, 0.28],
    ],
    [call, answer, call, [note(10, skip, { repeats: 2 }), note(7), snip, rest]],
  )
  const echo = section(
    'Upstream',
    'zaag',
    'Em D C B',
    [
      [0, 0.3],
      [3, 0.14],
      [5, 0.84],
      [8, 0.29],
      [12, 0.9],
      [16, 0.75],
    ],
    [
      call,
      [note(10, cup), note(7, fall), air(3, rise), reed],
      [one, note(3), flick, note(12, rise, { curve: [0.11, 0.46, 0.88, 0.82] })],
      [step, note(3, skip), snip, note(-5, cup, { action: 'drag', body: 0.42, attack: false, velocity: 0.72 })],
    ],
  )
  Object.assign(echo.support, { pluck: 0.96, pad: 0.47, tick: 0.64 })
  echo.levels.pluck = 1.34
  echo.aux = { chorus: 0.33, harmony: 0.31, interval: -5, rate: 2.8 }
  const pull = section(
    'Rip line',
    'krach',
    'Em D Am B',
    [
      [0, 0.76],
      [4, 0.95],
      [7, 0.45],
      [10, 0.13],
      [12, 0.77],
      [15, 0.94],
      [16, 0.11],
    ],
    [
      [note(0, arc), step, note(0, rise), step],
      [note(0, fall), step, note(3), note(3, cup)],
      call,
      [note(10, cup), note(7, skip, { repeats: 4 }), note(3, fall), snip],
    ],
  )
  pull.support.tick = 0.84

  // One uninterrupted low for twelve beats. As Bind pulls the edge in
  // and lets go again, the upper starts to break into shorter strokes.
  const span = section(
    'Through the undertow',
    'krach',
    'Em Em Em B',
    [
      [0, 0.06],
      [2, 0.06],
      [6, 1],
      [8, 0.92],
      [11, 0.09],
      [12, 0.08],
      [14, 0.82],
      [16, 0.16],
    ],
    [
      [
        note(0, cup, { pinAttack: true, locked: true, curve: [0.1, 0.35, 0.94, 0.23] }),
        hold(rise),
        hold(fall),
        hold(cup),
      ],
      [hold(rise), hold(arc), hold(rise), hold(fall)],
      [hold(skip, 2), hold(skip, 3), hold(skip, 6), hold(cup)],
      [one, step, air(7, arc, 8), rest],
    ],
  )
  span.aux = { chorus: 0.56, harmony: 0.19, interval: 7, rate: 1.75 }
  const gap = section(
    'Wrong bank',
    'zaag',
    'C G Am B',
    [
      [0, 0.11],
      [5, 0.46],
      [8, 0.72],
      [10, 0.23],
      [12, 0.04],
      [16, 0.09],
    ],
    [
      [rest, reed, rest, air(10, rise)],
      [hold(fall), rest, reply([2, 1, 0, 4]), rest],
      [one, step, flick, rest],
      [rest, rest, air(10, cup, 36), air(7, fall, 24)],
    ],
  )
  Object.assign(gap.support, { timbre: 'pluck', pluck: 1, decay: 0.92 })
  gap.levels.pluck = 1.49
  gap.aux = { chorus: 0.14, harmony: 0, interval: 7, rate: 0.92 }
  gap.voice.formant = 0.64
  const low = section(
    'Counterweight',
    'krach',
    'Em D C B',
    [
      [0, 0.99],
      [2, 0.92],
      [5, 0.58],
      [7, 0.1],
      [9, 0.3],
      [12, 0.99],
      [16, 0.83],
    ],
    [
      [one, step, step, step],
      [note(0, cup), step, note(3), note(3, arc)],
      [one, note(0, skip, { repeats: 2 }), note(-5, cup), step],
      [note(0, rise), note(0, skip, { repeats: 4 }), snip, air(10, fall, 12)],
    ],
  )
  const home = section(
    'Double current',
    'zaag',
    'Em C B Em',
    [
      [0, 0.72],
      [3, 0.92],
      [5, 0.24],
      [8, 0.11],
      [11, 0.39],
      [13, 0.95],
      [15, 0.31],
      [16, 0.87],
    ],
    [
      call,
      [note(10, skip), note(7, cup), note(3), slip],
      [one, step, note(7, arc), note(12, rise, { curve: [0.13, 0.92, 0.77, 0.22] })],
      [
        note(12, skip, { repeats: 4 }),
        air(7, fall, 16),
        rest,
        note(0, cup, { tail: 0.59, body: 0.68, pinAttack: true }),
      ],
    ],
  )
  Object.assign(home.support, { pad: 0.64, tick: 0.87 })
  home.voice.flow = 0.55
  low.aux = { chorus: 0.12, harmony: 0, interval: -5, rate: 1.27 }
  home.aux = { chorus: 0.5, harmony: 0.4, interval: 7, rate: 2.9 }
  home.voice.formant = 0.34
  return {
    version: 'zaagdaw/chain-1',
    name: 'Crosscurrent',
    scenes: [first, echo, pull, span, gap, low, home].map((score) => ({
      score,
      repeat: 1,
      transition: score === echo ? 'carry' : 'cut',
    })),
  }
}
