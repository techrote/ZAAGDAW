import { create, hit, type Action, type Score } from './score.ts'

// Reuse the 0.2 performance clock. Each interval belongs to the upper
// bank, so the downbeats and low pedal keep their place under the reply.
export function splitVoice(family: 'zaag' | 'krach'): Score {
  const zaag = family === 'zaag'
  const s = create(zaag ? 6 : 7)
  s.revision = 3
  const h = s.hits
  for (const step of h) {
    step.upperPitch = step.bend
    step.bend = 0
  }
  if (zaag) {
    Object.assign(s.voice, {
      impact: 0.76,
      click: 0.19,
      mode: 'retune',
      motion: 0.95,
      split: 0.31,
      curve: [0.06, 0.29, 0.98, 0.25],
    })
    s.levels.front = 1.14
    h[1].upperPitch = 3
    h[2].tail = 0.74
    h[6].upperPitch = -4
    h[7].upperPitch = 3
    h[10].upperPitch = 7
    h[14].upperPitch = 7
  } else {
    Object.assign(s.voice, {
      impact: 0.8,
      click: 0.14,
      clickMs: 14,
      flutter: 0.24,
      rate: 3,
      phase: 0.16,
      curve: [0.75, 0.12, 0.07, 0.63],
    })
    s.levels.front = 1.24
    h[4].upperPitch = -4
    h[6].upperPitch = 3
    h[7].upperPitch = -2
    h[8].upperPitch = -5
    h[11].upperPitch = 3
    h[14].upperPitch = -5
  }
  return s
}

export function soloVoice(family: 'zaag' | 'krach'): Score {
  const zaag = family === 'zaag'
  const s = create(zaag ? 6 : 7)
  s.name = zaag ? 'Trapdoor' : 'Quicksand'
  s.bpm = zaag ? 193 : 152
  s.harmony.root = zaag ? 31 : 27
  const symbols = zaag ? ['Gm', 'Eb', 'Cm', 'D'] : ['Ebm', 'B', 'Abm', 'Bb']
  s.harmony.regions.forEach((region, i) => (region.symbol = symbols[i]))
  s.slow.depth = zaag ? 0.22 : 0.13
  const actions: Action[] = zaag
    ? [
        'plain',
        'plain',
        'turn',
        'cut',
        'plain',
        'plain',
        'turn',
        'reply',
        'plain',
        'plain',
        'turn',
        'cut',
        'turn',
        'upper',
        'cut',
        'rest',
      ]
    : [
        'turn',
        'hold',
        'cut',
        'turn',
        'turn',
        'hold',
        'cut',
        'reply',
        'turn',
        'hold',
        'hold',
        'turn',
        'close',
        'cut',
        'hollow',
        'rest',
      ]
  const h = actions.map((action, i) => hit(i, action))
  s.hits = h
  if (zaag) {
    // A clipped backbeat with a late upwards bite. Strip the low from the triplet.
    s.voice = {
      ...s.voice,
      mass: 0.89,
      impact: 0.82,
      smack: 0.9,
      focus: 0.73,
      pump: 0.5,
      coupling: 0.62,
      sweep: 0.94,
      click: 0.38,
      clickMs: 7,
      grain: 0.44,
      tilt: 0.57,
      drive: 0.81,
      fold: 0.23,
      mix: 0.54,
      routing: 'band',
      tear: 0.93,
      bloom: 0.21,
      split: 0.35,
      flutter: 0.28,
      rate: 3,
      mode: 'retune',
      follow: 0.84,
      whistle: 0.12,
      motion: 0.99,
      curve: [0.04, 0.49, 0.99, 0.26],
    }
    s.levels.front = 1.16
    s.levels.upper = 1.19
    for (const i of [1, 5, 9]) Object.assign(h[i], { length: 0.72, tail: 0.7 })
    for (const i of [2, 6, 10]) h[i].velocity = 1.15
    Object.assign(h[7], { bend: 7, offset: 32 })
    h[10].curve = [0.75, 0.16, 0.13, 1]
    Object.assign(h[12], { velocity: 1.09, bend: 3 })
    Object.assign(h[13], { body: 0, repeats: 3, bend: 7, seed: 29 })
    Object.assign(h[14], { offset: 24, bend: -2, length: 0.66, velocity: 1.12 })
  } else {
    // The upper pulses across the held low. A delayed, higher answer becomes a feint.
    s.voice = {
      ...s.voice,
      mass: 1,
      impact: 0.88,
      smack: 0.58,
      focus: 0.83,
      pump: 0.58,
      coupling: 0.74,
      sweep: 0.68,
      click: 0.17,
      clickMs: 16,
      grain: 0.48,
      tilt: 0.43,
      drive: 0.78,
      fold: 0.09,
      mix: 0.42,
      routing: 'upper',
      tear: 0.73,
      bloom: 0.28,
      split: 0.4,
      flutter: 0.67,
      rate: 3,
      duty: 0.5,
      phase: 0.3,
      follow: 0.92,
      whistle: 0.12,
      motion: 1,
      curve: [0.94, 0.27, 0.08, 0.73],
    }
    s.levels.front = 1.22
    s.levels.upper = 1.22
    Object.assign(h[3], { offset: 24, length: 0.7, bend: 5, curve: [0.09, 0.17, 0.53, 0.93] })
    Object.assign(h[7], { offset: 24, bend: 5, attack: false })
    Object.assign(h[8], { curve: [0.09, 0.8, 0.21, 0.06], seed: 63 })
    Object.assign(h[11], { length: 0.71, bend: -2 })
    Object.assign(h[13], { tail: 0.12, velocity: 1.08 })
    Object.assign(h[14], { offset: 24, curve: [0.16, 0.96, 0.13, 0.48], bend: 7, attack: false })
  }
  return s
}
