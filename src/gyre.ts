import { create, hit, resize, type Action, type Gesture, type Score } from './score.ts'
import { MotionLogic, type MotionFrame } from './motionLogic.ts'
import { LiveWrite } from './liveWrite.ts'

// A hand-authored board part, in degrees at half-beat intervals. The second
// pass curls under the first answer before climbing to its opposite corner.
type Pose = [roll: number, pitch: number]
const orbit: Pose[] = [
  [0, 0],
  [12, 3],
  [22, 15],
  [26, 27],
  [13, 22],
  [3, 12],
  [-14, 5],
  [-22, -16],
  [-27, -25],
  [-14, -21],
  [8, -15],
  [19, -4],
  [9, 17],
  [-11, 24],
  [-19, 5],
  [0, 0],
  [0, 0],
]
const rebound: Pose[] = [
  [0, 0],
  [-18, 17],
  [-27, 21],
  [-8, 5],
  [18, -17],
  [25, -24],
  [7, -9],
  [-7, 7],
  [-23, 24],
  [-5, 13],
  [16, 24],
  [29, 26],
  [25, 5],
  [9, -21],
  [-16, -8],
  [0, 0],
  [0, 0],
]

function perform(s: Score, start: number, path: Pose[]) {
  const write = new LiveWrite(s)
  const board = new MotionLogic()
  // Same travel as the Rubber Choir mapping. Begin at the actual patch.
  board.arm(true, (s.voice.split - 0.08) / 0.85, (s.voice.grain - 0.25) / 0.71)
  const frame: MotionFrame = {
    seq: 0,
    ms: 0,
    epoch: 1,
    ready: true,
    left: false,
    right: false,
    pitch: 0,
    roll: 0,
    gx: 0,
    gy: 0,
    gz: 0,
    accel: 1,
  }
  board.feed(frame, 0)
  const step = 30000 / s.bpm
  const end = (path.length - 1) * step
  for (let t = 0; t < end; t += 8) {
    const p = t / step,
      i = Math.floor(p)
    const u = (1 - Math.cos((p - i) * Math.PI)) / 2
    const angle = (k: 0 | 1) => path[i][k] * (1 - u) + path[i + 1][k] * u
    const beat = start + t / (step * 2)
    const sample = { ...frame, left: true, seq: t / 8 + 1, ms: t + 8, roll: angle(0), pitch: angle(1) }
    for (const event of board.feed(sample, sample.ms)) {
      if (event.kind !== 'move') continue
      write.write('split', beat, 0.08 + 0.85 * event.x)
      write.write('grain', beat, 0.25 + 0.71 * event.y)
    }
    write.advance(beat)
  }
  write.stop(start + (path.length - 1) / 2)
}

const strokes = {
  shout: {
    resonance: [0.59, 0.87, 0.53, 0.37],
    grit: [0.86, 0.9, 0.6, 0.47],
    articulation: [0.12, 0.28, 0.09, 0.04],
  },
  tuck: {
    resonance: [0.48, 0.24, 0.19, 0.43],
    grit: [0.54, 0.37, 0.32, 0.5],
    articulation: [0.06, 0.03, 0.07, 0.11],
  },
  reach: {
    resonance: [0.26, 0.44, 0.83, 0.72],
    grit: [0.37, 0.6, 0.89, 0.88],
    articulation: [0.04, 0.08, 0.22, 0.05],
    pitch: [0, 0, 1, 2],
  },
  hook: {
    resonance: [0.54, 0.93, 0.66, 0.22],
    grit: [0.73, 0.93, 0.61, 0.39],
    articulation: [0.05, 0.19, 0.46, 0.04],
    pitch: [0, 0, -2, -4],
  },
  skip: {
    resonance: [0.46, 0.74, 0.33, 0.65],
    grit: [0.77, 0.55, 0.87, 0.63],
    articulation: [0.2, 0.95, 0.77, 0.17],
  },
} satisfies Record<string, Gesture>

// Upper pitches are semitones above the F pedal. The fourth beat finishes
// the question by dipping below the pedal. Its reply starts a fifth up.
const plan: [string, number[], (keyof typeof strokes)[]][] = [
  ['Fm', [0, 0, 3, -2], ['shout', 'tuck', 'reach', 'tuck']],
  ['Bb', [7, 5, 0, 0], ['hook', 'skip', 'shout', 'reach']],
  ['Fm', [0, 0, 3, -2], ['shout', 'tuck', 'reach', 'skip']],
  ['C', [7, 7, 2, -1], ['shout', 'hook', 'tuck', 'reach']],
  ['Db', [3, 3, 8, 7], ['shout', 'reach', 'hook', 'tuck']],
  ['Bb', [5, 5, 0, 2], ['shout', 'skip', 'tuck', 'reach']],
  ['Fm', [0, 0, 3, -2], ['shout', 'skip', 'reach', 'skip']],
  ['C', [7, 7, 7, 2], ['shout', 'skip', 'skip', 'hook']],
  ['Fm', [0, -5, -5, 0], ['shout', 'tuck', 'tuck', 'reach']],
  ['Eb', [-2, -2, 5, 0], ['tuck', 'skip', 'reach', 'tuck']],
  ['Ab', [0, 10, 8, 0], ['tuck', 'shout', 'hook', 'tuck']],
  ['C', [0, 0, 7, 0], ['shout', 'tuck', 'skip', 'tuck']],
  ['Fm', [0, 0, 3, -2], ['shout', 'tuck', 'reach', 'tuck']],
  ['Bb', [7, 5, 0, 3], ['hook', 'skip', 'shout', 'reach']],
  ['Db', [8, 8, 7, 3], ['shout', 'skip', 'hook', 'tuck']],
  ['C', [7, 2, -1, -1], ['hook', 'reach', 'skip', 'reach']],
]
const breaks: Partial<Record<number, Action>> = {
  31: 'cut',
  39: 'reply',
  40: 'rest',
  41: 'hollow',
  42: 'turn',
  43: 'rest',
  44: 'cut',
  45: 'rest',
  46: 'upper',
  47: 'rest',
  63: 'cut',
}

export function gyre(): Score {
  const s = create(5)
  resize(s, 16)
  s.name = 'Gyre'
  s.bpm = 200
  s.master = -14.2
  s.seed = 1703
  s.fill = { ...s.fill, from: 44, to: 47, land: 48 }
  s.slow.depth = 0.09
  s.voice = {
    ...s.voice,
    surge: 0.89,
    mass: 0.91,
    pump: 0.72,
    flow: 0.77,
    pressure: 0.71,
    focus: 0.33,
    sweep: 0,
    click: 0,
    whistle: 0.29,
    formant: 0.32,
    tear: 0.97,
    fray: 0.62,
    tilt: 0.59,
    split: 0.42,
    grain: 0.68,
    flutter: 0.15,
    rate: 4,
    phase: 0.04,
    coupling: 0.26,
    drive: 0.78,
    routing: 'band',
    fold: 0.19,
    mix: 0.36,
    bind: 0.18,
  }
  s.aux = { chorus: 0.37, harmony: 0.15, interval: 7, rate: 1.1 }
  s.levels.body = 1.34
  s.levels.upper = 1.14
  s.support = {
    ...s.support,
    pluck: 0.94,
    motif: [5, 2, 3, 0],
    decay: 0.71,
    tick: 0.46,
    air: true,
    onBeat: true,
  }
  s.levels.pluck = 1.45
  s.hits = plan.flatMap(([chord, notes, shapes], bar) => {
    s.harmony.regions[bar].symbol = chord
    return notes.map((upperPitch, slot) => {
      const i = bar * 4 + slot,
        shape = shapes[slot]
      const h = hit(i, breaks[i] ?? (i % 8 === 0 ? 'turn' : 'hold'))
      h.upperPitch = upperPitch
      h.attack = false
      h.diction = shape === 'shout' ? 0.84 : 0.12
      h.repeats = shape === 'skip' ? ([30, 62].includes(i) ? 6 : i % 2 ? 3 : 4) : 2
      h.gesture = structuredClone(strokes[shape])
      // Briefly double the high answer, then let it sing alone again.
      if ([4, 12, 52, 56].includes(i)) h.lanes = { harmoniser: { points: [0.15, 0.71, 0.41, 0.15], fade: 8 } }
      if (i >= 32 && i <= 38) {
        const air = [0.91, 0.67, 0.42, 0.76, 0.53, 0.35, 0.58, 0.14]
        h.lanes = { upper: { points: [air[i - 32], air[i - 31]], fade: 11 } }
      }
      if (i === 41) h.offset = 24
      if (i === 46) Object.assign(h, { body: 0, tail: 0.55, velocity: 0.72 })
      if (i === 48) Object.assign(h, { pinAttack: true, velocity: 1.08 })
      return h
    })
  })
  perform(s, 16, orbit)
  perform(s, 48, rebound)
  return s
}
