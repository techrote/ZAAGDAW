import type { Chain } from './chain.ts'
import { hit, type Gesture, type Hit, type Score } from './score.ts'
import { vowel } from './kicks06.ts'

// All changes stay in the score. A replacement starts with a clean hit so
// offsets, roll counts and held gestures cannot leak in from another role.
function set(s: Score, i: number, fields: Partial<Hit>) {
  s.hits[i] = { ...hit(i), ...fields }
}

function aside(pitch: number, kind: Parameters<typeof vowel>[0], tail: number, velocity = 0.85): Partial<Hit> {
  return {
    action: 'hollow',
    attack: false,
    body: 0,
    upperPitch: pitch,
    gesture: vowel(kind),
    tail,
    velocity,
  }
}

function sweep(from: number, to: number, grit: number, endGrit: number): Gesture {
  const line = (a: number, b: number) => [a, a * 0.7 + b * 0.3, a * 0.3 + b * 0.7, b]
  return { resonance: line(from, to), grit: line(grit, endGrit), articulation: [0, 0, 0, 0] }
}

/** Rewrite the last two verses of a fresh Undertongue score. */
export function reviseLate(c: Chain): void {
  const [, , , ground, long, hush, wrong, rebound, , turn, home] = c.scenes.map((s) => s.score)

  // Take the teeth out of the pickup. The next three bars share one
  // oscillator and a single downbeat. Move a vowel over the bar lines,
  // then let it fly apart in 2, 4, 6 strokes on the same bass.
  ground.hits[23].gesture = vowel('hollow', 0.76)
  ground.hits[25].gesture = vowel('swell', 0.55)
  ground.hits[26].gesture = sweep(0.55, 0.83, 0.52, 0.91)
  ground.hits[27].gesture = sweep(0.83, 0.11, 0.91, 0.18)
  set(ground, 31, { action: 'rest' })
  const bow = [
    [0.24, 0.13, 0.21, 0.28],
    [0.13, 0.21, 0.28, 0.47],
    [0.21, 0.27, 0.47, 0.36],
    [0.27, 0.39, 0.36, 0.42],
    [0.39, 0.7, 0.42, 0.61],
    [0.7, 0.96, 0.61, 0.86],
    [0.96, 0.61, 0.86, 0.91],
    [0.61, 0.18, 0.91, 0.48],
  ] as const
  bow.forEach(([a, b, x, y], i) => (long.hits[i].gesture = sweep(a, b, x, y)))
  long.hits[0].curve = [0.13, 0.27, 0.91, 0.16]
  for (const [i, n, amount] of [
    [8, 2, 0.71],
    [9, 4, 0.87],
    [10, 6, 1],
  ]) {
    Object.assign(long.hits[i], { repeats: n, gesture: vowel('fracture', amount) })
  }
  long.hits[11].gesture = sweep(0.82, 0.09, 0.81, 0.09)
  set(long, 13, aside(10, 'call', 0.61))
  set(long, 14, { ...aside(7, 'hollow', 0.56), offset: 15 })

  // The exposed upper remembers the opening's flat, flat, up, down.
  // Let the last note hang into the count before the floor comes back late.
  hush.routes.push({
    detector: 'upper',
    target: 'pad',
    band: 'full',
    depth: 10,
    attack: 5,
    hold: 72,
    release: 230,
    lookahead: 3,
    enabled: true,
  })
  for (const [i, pitch] of [0, 0, 7, 3].entries()) {
    set(hush, 26 + i, {
      ...aside(pitch, i === 2 ? 'answer' : i === 3 ? 'swell' : 'call', [0.79, 0.52, 0.95, 1][i], 0.85),
      curve: [0.14, 0.17, 0.82, 0.29],
    })
  }
  set(hush, 30, { action: 'hold', gesture: sweep(0.84, 0.08, 0.86, 0.12) })
  // Keep the first false statement intact. The expected low answer drops
  // out of the second. A tiny reed interrupts and the upper answers alone.
  Object.assign(wrong.support, { pluck: 1, timbre: 'reed', phrase: 'echo', decay: 0.85, spread: 0.63 })
  wrong.levels.pluck = 1.44
  set(wrong, 12, { ...aside(3, 'bite', 0.47), attack: true })
  set(wrong, 13, { action: 'reply', velocity: 0, attack: false, curve: [0, 0, 4 / 7, 2 / 7] })
  set(wrong, 14, { ...aside(10, 'answer', 0.66, 1), offset: 12 })

  // The next real downbeat claims two full beats. Save busy edges until
  // the second line to give the singer and the low some space.
  rebound.hits[1].gesture = vowel('swell', 0.74)
  rebound.hits[3].gesture = vowel('answer', 0.9)
  rebound.hits[7].gesture = vowel('hollow')
  rebound.hits[15].gesture = vowel('call')
  rebound.hits[23].gesture = vowel('bite', 0.82)
  rebound.hits[23].repeats = 3

  // Leave the low behind, landing the last syllable of the call late.
  turn.hits[11].gesture = vowel('hollow', 0.92)
  set(turn, 28, aside(0, 'swell', 0.94))
  set(turn, 29, { ...aside(7, 'bite', 0.65), offset: 18 })
  set(turn, 30, { ...aside(3, 'hollow', 0.55, 1), offset: 36 })

  // Three answers over the same footwork. Widen the first, split the
  // second and only then give all four teeth to the final pickup.
  for (const [i, repeats, gesture] of [
    [1, 2, vowel('swell', 0.76)],
    [9, 2, vowel('fracture', 0.85)],
    [17, 4, vowel('fracture')],
  ] as const)
    Object.assign(home.hits[i], { repeats, gesture })
  // A wide two-beat scoff over the gap. Keep the answer in the upper
  // voice while the bass sits out until the next statement.
  set(home, 13, {
    ...aside(-2, 'swell', 1, 1),
    offset: 8,
    curve: [0.08, 0.16, 0.47, 0.97],
    gesture: {
      resonance: [0.2, 0.25, 0.66, 0.98],
      grit: [0.27, 0.48, 0.57, 0.91],
      articulation: [0.05, 0.06, 0.04, 0.01],
    },
  })
  set(home, 14, {
    action: 'hold',
    gesture: {
      resonance: [0.98, 0.67, 0.19, 0.05],
      grit: [0.96, 0.79, 0.41, 0.16],
      articulation: [0.02, 0.23, 0.12, 0],
    },
  })
  Object.assign(home.hits[18], { upperPitch: 10, gesture: vowel('answer') })
  Object.assign(home.hits[19], { upperPitch: 5, gesture: vowel('hollow') })
  Object.assign(home.hits[21], { gesture: vowel('swell') })
  Object.assign(home.hits[22], { upperPitch: 3, gesture: vowel('call') })
  Object.assign(home.hits[23], { upperPitch: 7, gesture: vowel('answer') })
  Object.assign(home.hits[25], { repeats: 3, upperPitch: 10, gesture: vowel('bite') })
  Object.assign(home.hits[26], { upperPitch: 7, tail: 0.55, gesture: vowel('swell') })
  Object.assign(home.hits[28], { upperPitch: 3, gesture: vowel('answer') })
  home.hits[29].gesture = sweep(0.16, 0.99, 0.4, 0.93)
  home.hits[30].gesture = { ...sweep(0.99, 0.12, 0.93, 0.19), articulation: [0.93, 0.85, 0.39, 0.03] }
}
