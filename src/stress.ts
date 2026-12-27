import type { Chain } from './chain.ts'
import { create, hit, resize, type Action, type Gesture, type Score } from './score.ts'
import { defaultVoice, type Voice } from './voice.ts'

type Shape = [number, number, number, number]
function draw(resonance: Shape, grit: Shape, articulation: Shape = [0, 0, 0, 0]): Gesture {
  return { resonance, grit, articulation }
}
function patch(name: string, color: Voice['color'], settings: Partial<Voice>, gesture: Gesture) {
  const voice: Voice = {
    ...defaultVoice(color),
    mass: 0.91,
    impact: 0.76,
    smack: 0.54,
    focus: 0.86,
    click: 0.16,
    sweep: 0.77,
    drive: 0.62,
    fold: 0.14,
    mix: 0.56,
    flutter: 0.09,
    pump: 0.79,
    coupling: 0.18,
    ...settings,
  }
  return { name, voice, gesture }
}

const library = [
  patch(
    'Piston',
    'zaag',
    {
      shove: 0.96,
      smack: 0.83,
      tear: 0.78,
      tilt: 0.5,
      mix: 0.4,
      throat: 0.28,
      flow: 0.21,
      curve: [0.81, 0.46, 0.19, 0.07],
    },
    draw([0.73, 0.43, 0.15, 0.13], [0.71, 0.51, 0.3, 0.24]),
  ),
  patch(
    'Copper',
    'zaag',
    {
      shove: 0.44,
      tear: 0.95,
      tilt: 0.65,
      throat: 0.72,
      flow: 0.42,
      motion: 1,
      mode: 'retune',
      split: 0.18,
      pulseRatio: 1.5,
      curve: [0.12, 0.34, 0.97, 0.64],
    },
    draw([0.24, 0.39, 0.92, 0.78], [0.18, 0.38, 0.6, 0.8], [0, 0, 0.15, 0.22]),
  ),
  patch(
    'Ratchet',
    'krach',
    {
      shove: 0.61,
      tear: 0.98,
      grain: 0.87,
      split: 0.39,
      throat: 0.34,
      flow: 0.35,
      rate: 6,
      pulseRatio: 2,
      pump: 0.54,
      mix: 0.73,
      drive: 0.8,
      curve: [0.71, 0.14, 0.91, 0.27],
    },
    draw([0.42, 0.58, 0.38, 0.22], [0.5, 0.82, 1, 0.93], [0.28, 0.76, 0.98, 0.96]),
  ),
  patch(
    'Undercurrent',
    'krach',
    {
      shove: 0.84,
      smack: 0.27,
      tear: 0.82,
      bloom: 0.71,
      throat: 0.74,
      flow: 0.77,
      pulseRatio: 0.5,
      flutter: 0,
      pump: 0.91,
      mix: 0.38,
      curve: [0.36, 0.02, 0.32, 0.92],
    },
    draw([0.42, 0.19, 0.11, 0.21], [0.31, 0.08, 0.2, 0.41]),
  ),
  patch(
    'Snapback',
    'zaag',
    {
      shove: 0.55,
      sweep: 0.92,
      tear: 0.67,
      throat: 0.59,
      flow: 0.16,
      mode: 'slide',
      motion: 0.96,
      fold: 0.36,
      split: 0.47,
      pump: 0.65,
      routing: 'band',
      curve: [0.11, 0.95, 0.87, 0.09],
    },
    draw([0.47, 0.98, 0.67, 0.14], [0.35, 0.79, 0.74, 0.11], [0, 0.19, 0.48, 0]),
  ),
]

export const patchNames: string[] = library.map((p) => p.name)

// Retain render quality and local overrides, including any imported sample.
// A gesture on a Hold changes just this portion of its preceding stroke.
export function applyPatch(s: Score, name: string, step: number): void {
  const preset = library.find((p) => p.name === name)
  if (!preset) throw Error('Unknown patch')
  if (!Number.isInteger(step) || !s.hits[step]) throw RangeError('Invalid patch step')
  const { voice, gesture } = structuredClone(preset)
  voice.oversample = s.voice.oversample
  s.voice = voice
  s.hits[step].gesture = gesture
}

function pair(name: string, chords: [string, string], actions: Action[]): Score {
  const s = create(5)
  resize(s, 2)
  s.name = name
  s.revision = 5
  s.master = -9.2
  s.hits = actions.map((action, i) => hit(i, action))
  s.hits[0].locked = true
  s.harmony.regions.forEach((region, i) => (region.symbol = chords[i]))
  s.harmony.root = 30
  applyPatch(s, name, 0)
  return s
}

/** Five patches over an F-sharp pedal. Compare a free carry at bar five
 * with the same tail length cut short by the pinned return at bar eleven. */
export function stressDemo(): Chain {
  const a = pair('Piston', ['Gbm', 'A'], ['turn', 'hold', 'plain', 'cut', 'turn', 'hold', 'plain', 'reply'])
  a.hits[0].pinAttack = true
  a.hits[1].gesture = draw([0.13, 0.25, 0.61, 0.71], [0.24, 0.34, 0.67, 0.83])
  a.hits[3].tail = 0.6
  a.hits[4].upperPitch = 3
  Object.assign(a.hits[7], { upperPitch: 7, attack: false })

  const b = pair('Copper', ['D', 'E'], ['turn', 'hold', 'hold', 'cut', 'turn', 'hold', 'cut', 'drag'])
  b.hits[1].gesture = draw([0.78, 0.66, 0.26, 0.18], [0.8, 0.51, 0.32, 0.29], [0.22, 0.19, 0, 0])
  b.hits[2].gesture = draw([0.18, 0.3, 0.67, 0.91], [0.29, 0.46, 0.83, 0.91], [0, 0.23, 0.41, 0.7])
  b.hits[4].curve = [0.87, 0.71, 0.57, 0.03]
  Object.assign(b.hits[7], { body: 0, attack: false, upperPitch: 7, velocity: 0.52 })

  const c = pair('Ratchet', ['Gbm', 'E'], ['turn', 'hold', 'hold', 'hold', 'turn', 'hold', 'front', 'rest'])
  c.hits[0].repeats = 2
  for (const [i, repeats] of [3, 4, 6].entries()) {
    Object.assign(c.hits[i + 1], { repeats, gesture: structuredClone(c.hits[0].gesture) })
  }
  c.hits[4].pinAttack = true
  Object.assign(c.hits[6], { repeats: 3, tail: 0, body: 0.65 })

  const d = pair('Undercurrent', ['Bm', 'D'], ['turn', 'hold', 'hold', 'hold', 'turn', 'hold', 'hold', 'close'])
  d.hits[1].gesture = draw([0.21, 0.36, 0.4, 0.51], [0.41, 0.53, 0.64, 0.72])
  d.hits[2].gesture = draw([0.51, 0.68, 0.85, 0.9], [0.72, 0.79, 0.85, 1], [0, 0.18, 0.29, 0.46])
  d.hits[3].gesture = draw([0.9, 0.62, 0.42, 0.14], [1, 0.93, 0.4, 0.19], [0.46, 0.62, 0.39, 0])
  d.hits[4].attack = false
  Object.assign(d.hits[6], { repeats: 4, chop: 0.87 })
  d.hits[7].tail = 0.41

  const e = pair('Snapback', ['E', 'Db'], ['turn', 'hold', 'turn', 'cut', 'hollow', 'rest', 'upper', 'drag'])
  e.hits[2].upperPitch = 5
  Object.assign(e.hits[4], { tail: 0.35, attack: false, upperPitch: 7 })
  Object.assign(e.hits[6], { repeats: 6, body: 0, attack: false })
  Object.assign(e.hits[7], { upperPitch: -5, velocity: 0.8 })

  const home = structuredClone(a)
  home.name = 'Piston returns'
  home.harmony.regions[1].symbol = 'Gbm'
  home.hits[4].upperPitch = 0
  Object.assign(home.hits[5], { gesture: structuredClone(c.hits[0].gesture), repeats: 6 })
  home.hits[6] = hit(6, 'cut')
  home.hits[7] = hit(7, 'rest')

  return {
    version: 'zaagdaw/chain-1',
    name: 'Pressure Test',
    scenes: [a, b, c, d, e, home].map((score) => ({
      score,
      repeat: 1,
      transition: score.hits.at(-1)?.action === 'drag' ? 'carry' : 'cut',
    })),
  }
}
