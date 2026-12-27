import type { Chain } from './chain.ts'
import { hit, type Hit, type Score } from './score.ts'

type Line = [number, number, number, number]

// Keep the movement on the struck or held beat that owns it.
function shape(s: Score, beat: number, resonance: Line, grit: Line, articulation: Line = [0, 0, 0, 0]) {
  s.hits[beat].gesture = { resonance, grit, articulation }
}

function phrase(s: Score, start: number, notes: Partial<Hit>[]) {
  notes.forEach((data, i) => Object.assign(s.hits[start + i], data))
}

/** The upper voice states the call over a pedal. Its clean answer comes later. */
export function velvet05(old: Chain): Chain {
  const c = structuredClone(old)
  const [call, groove, answer, lift, trick, home] = c.scenes.map((entry) => entry.score)
  for (const { score: s } of c.scenes) {
    s.revision = 5
    s.voice.shove = 0.7
    s.voice.impact = 0.77
    s.voice.flow = 0.35
    s.levels.front = 1.02
    s.levels.body = 1.06
    s.master = -8.55
  }

  // A four-syllable arch. Only the upper moves in pitch. The pluck
  // is withheld through the first two bars and completes the reprise.
  call.levels.upper = 1.02
  Object.assign(call.voice, {
    throat: 0.65,
    whistle: 0.09,
    focus: 0.73,
    pump: 0.73,
    curve: [0.08, 0.23, 0.88, 0.16],
  })
  Object.assign(call.support, { motif: [0, 2, 4, 0], pluck: 0.74, tick: 0.38, decay: 0.55 })
  phrase(call, 0, [
    { action: 'turn', diction: 1, pinAttack: true, curve: [0.09, 0.11, 0.36, 0.43] },
    {
      action: 'open',
      upperPitch: 3,
      attack: false,
      tail: 0.77,
      velocity: 0.94,
      curve: [0.34, 0.39, 0.72, 0.61],
    },
    {
      action: 'hollow',
      upperPitch: 7,
      diction: 0.88,
      tail: 0.86,
      velocity: 1.07,
      curve: [0.69, 0.75, 0.96, 0.62],
    },
    { action: 'close', attack: true, tail: 0.66, diction: 1, velocity: 1.08, curve: [0.37, 0.31, 0.19, 0.1] },
    { action: 'turn', diction: 1 },
    { action: 'hold' },
  ])
  shape(call, 0, [0.28, 0.34, 0.82, 0.63], [0.73, 0.84, 0.55, 0.33])
  shape(call, 2, [0.4, 0.71, 0.94, 0.4], [0.6, 0.62, 0.24, 0.12])
  shape(call, 5, [0.46, 0.88, 0.26, 0.12], [0.43, 0.38, 0.77, 0.2], [0, 0.03, 0.62, 0.84])
  phrase(call, 8, [
    { action: 'turn', diction: 1, curve: structuredClone(call.hits[0].curve) },
    {
      action: 'open',
      upperPitch: 3,
      attack: false,
      tail: 0.8,
      diction: 0.9,
      curve: structuredClone(call.hits[1].curve),
    },
    { action: 'hollow', upperPitch: 7, tail: 0.7, diction: 0.85, curve: structuredClone(call.hits[2].curve) },
  ])
  call.hits[10].gesture = structuredClone(call.hits[2].gesture)
  call.hits[14].repeats = 3

  // All three passes share the two-beat growl and its smaller answer.
  // Contract the mouth on the hold, keeping the original body continuous.
  for (const s of [groove, answer, home]) {
    s.voice.shove = 0.82
    s.levels.pluck = 0.71
    // Only the second pass inherits a scrape from the previous scene.
    s.hits[0].pinAttack = s !== answer
    shape(s, 0, [0.38, 0.44, 0.59, 0.75], [0.62, 0.84, 0.66, 0.48])
    shape(s, 1, [0.75, 0.93, 0.57, 0.16], [0.48, 0.27, 0.12, 0.17], [0, 0, 0.21, 0])
    phrase(s, 2, [
      { upperPitch: 3, diction: 0.46, tail: 0.85, attack: true, body: 0.97 },
      { upperPitch: 7, tail: 0.49 },
    ])
    shape(s, 4, [0.28, 0.52, 0.9, 0.24], [0.59, 0.8, 0.38, 0.23])
    shape(s, 6, [0.4, 0.37, 0.82, 0.98], [0.75, 0.6, 0.21, 0.08])
    shape(s, 8, [0.75, 0.28, 0.38, 0.73], [0.4, 0.91, 0.74, 0.49])
    shape(s, 9, [0.73, 0.91, 0.74, 0.23], [0.49, 0.35, 0.75, 0.24], [0, 0.19, 0.79, 0.32])
    s.hits[9].repeats = 3
    shape(s, 12, [0.25, 0.39, 0.83, 0.2], [0.72, 0.63, 0.42, 0.17])
  }
  groove.hits[7].curve = [0, 2 / 7, 4 / 7, 0]
  home.hits[7].curve = [0, 2 / 7, 4 / 7, 0]

  // Answer early on the second pass. The little voice gets the space
  // previously occupied by the rising scrape, then two dry front taps.
  const response = answer.hits[7]
  answer.hits[6] = { ...response, id: answer.hits[6].id, offset: 30, tail: 0.57 }
  answer.hits[7] = { ...hit(7, 'front'), offset: 12, repeats: 2, body: 0.58, tail: 0.07, velocity: 0.92 }
  answer.support.decay = 0.74
  answer.levels.pluck = 0.93
  answer.hits[9].repeats = 4
  shape(answer, 9, [0.73, 0.63, 0.44, 0.16], [0.49, 0.51, 0.64, 0.16], [0.08, 0.73, 0.86, 0.13])
  shape(answer, 15, [0.16, 0.74, 0.87, 0.44], [0.62, 0.52, 0.18, 0.4])

  // Retune the body with the harmony here, keeping the chord-bearing
  // middle long enough to hear before the last rapid surface roll.
  lift.voice.shove = 0.6
  lift.support.pluck = 0.75
  lift.hits[8].curve = [0.03, 0.47, 0.97, 0.17]
  shape(lift, 8, [0.31, 0.43, 0.6, 0.68], [0.22, 0.42, 0.84, 0.88])
  shape(lift, 9, [0.68, 0.81, 0.87, 0.38], [0.88, 0.52, 0.31, 0.13], [0, 0, 0.55, 0.74])
  lift.hits[9].repeats = 4

  // Expose the taps, hollow knock and clipped high reply. Nothing
  // underneath the last rest, including the support tick or chord bed.
  trick.support.tick = trick.support.pad = 0
  trick.support.pluck = 0.6
  trick.hits[4].action = 'turn'
  trick.hits[4].diction = 0.91
  trick.hits[5] = hit(5, 'hold')
  shape(trick, 5, [0.55, 0.62, 0.42, 0.19], [0.67, 0.37, 0.53, 0.58], [0, 0.23, 0.74, 0.35])
  trick.hits[10].repeats = 3
  trick.hits[12].bend = 0
  trick.hits[12].upperPitch = 7
  shape(trick, 12, [0.42, 0.84, 0.91, 0.28], [0.92, 0.25, 0.13, 0.36])
  trick.hits[14].tail = 0.41
  home.hits[14].curve = [4 / 7, 2 / 7, 1 / 7, 0]
  return c
}
