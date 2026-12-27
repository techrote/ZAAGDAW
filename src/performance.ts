import { create, hit, resize, type Hit, type Score } from './score.ts'
import type { Chain } from './chain.ts'
import { dress, vowel } from './kicks06.ts'

type Beat = Partial<Hit>
type Sound = Parameters<typeof vowel>[0]

// Pitch offsets belong to the upper voice. The bottom lives on G throughout
// the call, even when the top leans into a D major chord.
function sing(pitch: number, sound: Sound, extra: Beat = {}): Beat {
  return { action: 'turn', upperPitch: pitch, gesture: vowel(sound), ...extra }
}
function hold(sound: Sound, repeats = 2, amount = 1): Beat {
  return { action: 'hold', repeats, gesture: vowel(sound, amount) }
}
function roll(n: number, pitch = 0): Beat {
  return {
    action: 'upper',
    repeats: n,
    upperPitch: pitch,
    attack: false,
    body: 0,
    tail: 0.76,
    velocity: 0.79,
    gesture: vowel('bite', 0.8),
  }
}
const rest: Beat = { action: 'rest' }
const pin: Beat = { locked: true, pinAttack: true }
const dry: Beat = { action: 'cut', tail: 0.52, body: 0.9, velocity: 0.95 }
const tap: Beat = { action: 'front', repeats: 2, tail: 0.05, body: 0.22, velocity: 0.84 }
const small: Beat = { action: 'plain', offset: 4, tail: 0.76, body: 0.91, velocity: 0.95 }
const floor: Beat = { action: 'plain', tail: 0.78 }
const flute: Beat = { action: 'reply', attack: false, velocity: 0 }
const hole = sing(7, 'hollow', { action: 'hollow', attack: false, offset: 12, tail: 0.66, velocity: 0.76 })
const carry = sing(-5, 'swell', { action: 'drag', velocity: 0.76, attack: false, body: 0.7 })
const knee = sing(0, 'call', { curve: [0.15, 0.19, 0.72, 0.28] })
const lift = sing(7, 'answer', { curve: [0.68, 0.11, 0.28, 0.97] })
const bend = sing(3, 'bite', {
  curve: [0.89, 0.41, 0.12, 0.19],
  tail: 0.98,
  gesture: vowel('bite', 0.58),
  offset: 4,
  velocity: 0.96,
})
const twist = sing(5, 'call', {
  curve: bend.curve,
  tail: 0.85,
  gesture: vowel('call', 0.72),
  offset: 10,
  velocity: 0.96,
})
const shade = sing(-2, 'hollow', { gesture: vowel('hollow', 0.77), tail: 0.88 })
const stop = { ...floor, gesture: vowel('hollow', 0.43) }
const low = sing(0, 'swell', { curve: [0.1, 0.18, 0.71, 0.59] })
const high = sing(10, 'bite', { tail: 0.51, velocity: 0.9, offset: 8 })
const slur = sing(-2, 'hollow', { attack: false, tail: 0.88 })
const off = sing(3, 'answer', { attack: false, body: 0, offset: 24, tail: 0.84 })
const chatter = hold('fracture', 6)

function section(
  name: string,
  color: 'zaag' | 'krach',
  intensity: number,
  chords: string,
  bars: Beat[][],
): Score {
  const beats = bars.flat()
  const s = create(5)
  const harmony = chords.split(' ')
  if (bars.length !== harmony.length || bars.some((bar) => bar.length !== 4))
    throw Error(name + ' needs four beats per chord')
  resize(s, harmony.length)
  s.name = name
  s.revision = 6
  s.bpm = 168
  s.harmony.root = 31
  s.harmony.regions.forEach((r, i) => {
    r.symbol = harmony[i]
    r.locked = i === 0 || i === harmony.length - 1
  })
  s.hits = beats.map((b, i) => Object.assign(hit(i), structuredClone(b)))
  s.slow = { period: color === 'zaag' ? 4 : 2, phase: 0, depth: color === 'zaag' ? 0.12 : 0.09 }
  s.support = { ...s.support, pad: 0, pluck: 0, sub: 0, tick: 0, motif: [0, 4, 2, 6] }
  dress(s, color, intensity)
  return s
}

/** 84 bars. Each line of the score is a bar. The four-beat false opening
 * is shifted one beat to the right. The final return restores the pulse. */
export function performanceSong(): Chain {
  const arch = 'Gm Gm Eb D Gm Bb Cm D'
  const fall = 'Gm F Eb D Gm Gm Cm D'
  const statement = [{ ...knee, ...pin }, small, lift, bend]
  const response = [floor, { ...off, body: 0.98, offset: 14 }, shade, dry]
  const swing = [low, hold('answer', 2), knee, hold('bite', 3)]
  const drag = [sing(-5, 'hollow'), hold('swell'), hold('call', 3), chatter]
  // First the kick has to deliver both halves of the conversation.
  const solo = section('Say it back', 'zaag', 0.75, arch, [
    statement,
    response,
    [knee, small, lift, twist],
    [floor, stop, hole, rest],
    statement,
    [low, hold('answer', 2), high, dry],
    [knee, bend, lift, off],
    [floor, slur, tap, rest],
  ])
  const echo = section('Counterword', 'zaag', 0.89, arch, [
    statement,
    [floor, off, slur, flute],
    [knee, dry, lift, high],
    [low, hold('fracture', 4), dry, rest],
    [knee, small, lift, bend],
    [floor, hole, flute, off],
    [low, hold('answer'), bend, hold('bite', 3)],
    [low, hold('call', 2), chatter, carry],
  ])
  Object.assign(echo.support, { pluck: 0.92, timbre: 'reed', tick: 0.67, decay: 0.74 })
  // Stretch the two-beat pickup into a slower pendulum and pass the hook
  // to the bass-heavy patch. Keep the same melody over the new stride.
  const sink = section('Lean back', 'krach', 0.74, arch, [
    [knee, hold('hollow'), lift, hold('bite', 3)],
    [floor, off, slur, hold('answer')],
    swing,
    [low, hold('answer'), bend, dry],
    [sing(-2, 'hollow', { curve: [0.83, 0.49, 0.17, 0.24] }), hold('swell', 2), lift, hold('bite', 4)],
    drag,
    [knee, hold('bite', 2), lift, hold('fracture', 4)],
    [low, hold('call', 3), roll(4, 3), dry],
  ])
  Object.assign(sink.support, { tick: 0.74, pad: 0.48 })
  const ground = section('Two under six', 'krach', 0.95, fall, [
    [{ ...low, ...pin }, hold('bite'), knee, hold('fracture', 3)],
    [
      sing(3, 'answer', { curve: [0.19, 0.81, 0.4, 0.89] }),
      hold('call', 2),
      hold('bite', 3),
      hold('hollow', 2),
    ],
    [sing(-5, 'bite', { curve: [0.78, 0.52, 0.12, 0.42] }), hold('answer', 3), low, hold('fracture', 4, 0.74)],
    [low, hold('bite', 4), sing(7, 'answer', { tail: 0.66, offset: 8 }), tap],
    [low, hold('swell', 2), shade, hold('call', 4)],
    [low, hold('bite', 2), slur, hold('fracture', 4)],
    [low, hold('bite', 3), hold('call', 4), chatter],
    [knee, hold('call'), dry, hole],
  ])
  // A single oscillator through twelve beats. The surface opens, breaks
  // into independent short strokes, hollows out, then closes in on itself.
  const long = section('One breath', 'krach', 0.86, 'Gm Gm Gm D Gm F Eb D', [
    [{ ...low, ...pin }, hold('hollow', 2, 0.7), hold('swell', 2), hold('bite', 2)],
    [hold('answer', 3), hold('fracture', 3), hold('call', 4), chatter],
    [hold('hollow'), hold('bite', 4), chatter, hold('answer', 2)],
    [{ ...knee, ...pin }, small, roll(3, 7), rest],
    swing,
    [low, hold('answer'), high, slur],
    [sing(-5, 'hollow', { velocity: 0.83 }), hold('call'), hold('answer'), hold('swell')],
    [dry, rest, off, rest],
  ])
  long.voice.pulseRatio = 0.5
  long.voice.bloom = 0.16
  const hush = section('Open water', 'zaag', 0.29, 'Eb Eb Bb F Cm Gm Eb D', [
    [rest, rest, flute, rest],
    [rest, rest, rest, off],
    [rest, flute, rest, rest],
    [hole, rest, rest, rest],
    [rest, rest, flute, rest],
    [{ ...knee, body: 0, velocity: 0.49 }, rest, hole, rest],
    [dry, rest, off, flute],
    [tap, rest, roll(3, 7), rest],
  ])
  Object.assign(hush.support, {
    pad: 0.96,
    pluck: 0.88,
    decay: 0.97,
    timbre: 'pluck',
    spread: 0.61,
    phrase: 'echo',
  })
  // Open the chord spacing under the kick's answer. The top voice
  // rocks G–F–G before leaning a semitone into the restart.
  const voicings = [
    [51, 58, 67],
    [51, 58, 67],
    [50, 58, 65],
    [48, 57, 65],
    [48, 63, 67],
    [50, 58, 67],
    [51, 58, 67],
    [50, 57, 66],
  ]
  hush.harmony.regions.forEach((region, i) => (region.pin = voicings[i]))
  // Pass the contour around the rests, starting with the same flat,
  // flat, up, down motion as the first four kick hits.
  hush.levels.pluck = 1.06
  hush.levels.pad = 1.8
  for (const [i, line] of [
    [2, [0, 0, 4, 2]],
    [9, [2, 4, 5, 4]],
    [18, [4, 2, 0, 1]],
    [27, [3, 1, 1, 0]],
  ] as const)
    hush.hits[i].curve = line.map((n) => n / 7)
  Object.assign(hush.hits[7], { velocity: 0.57, tail: 0.98, gesture: vowel('swell', 0.8) })
  Object.assign(hush.hits[12], { upperPitch: 3, velocity: 0.6, tail: 0.98 })
  Object.assign(hush.hits[13], { action: 'hold', gesture: vowel('answer', 0.65) })
  hush.routes.push({
    detector: 'pluck',
    target: 'pad',
    band: 'full',
    depth: 7,
    attack: 6,
    hold: 28,
    release: 185,
    lookahead: 4,
    enabled: true,
  })
  hush.levels.upper *= 0.67
  const wrong = section('A beat too late', 'zaag', 0.82, 'Gm Gm Eb D', [
    [rest, ...statement.slice(0, 3)],
    [bend, ...response.slice(0, 3)],
    [dry, knee, small, lift],
    [hole, roll(6, 10), dry, rest],
  ])
  const returnLow = section('Catch the floor', 'krach', 0.98, arch, [
    [{ ...knee, ...pin }, hold('bite'), lift, hold('fracture', 3)],
    [
      sing(3, 'answer', { curve: [0.52, 0.88, 0.42, 0.21] }),
      hold('swell'),
      hold('call', 3),
      hold('fracture', 4),
    ],
    [
      low,
      hold('answer'),
      sing(-5, 'hollow', { curve: [0.96, 0.35, 0.11, 0.62], gesture: vowel('hollow', 0.7) }),
      hold('fracture', 3, 0.69),
    ],
    [floor, { ...flute, velocity: 0.63, gesture: vowel('hollow', 0.8) }, low, hold('fracture', 4)],
    [low, hold('answer'), lift, hold('bite', 3)],
    [
      sing(3, 'bite', { gesture: vowel('bite', 0.61), curve: [0.85, 0.66, 0.21, 0.49] }),
      hold('fracture', 3, 0.83),
      sing(-2, 'swell', { gesture: vowel('swell', 0.85), curve: [0.3, 0.17, 0.41, 0.83] }),
      chatter,
    ],
    [knee, small, lift, bend],
    [floor, off, flute, carry],
  ])
  Object.assign(returnLow.support, { tick: 0.9, pluck: 0.91, timbre: 'brass', phrase: 'lead', pad: 0.38 })
  const duel = section('Trade places', 'zaag', 0.92, fall, [
    [knee, small, lift, bend],
    response,
    swing,
    [knee, tap, high, rest],
    [knee, small, high, lift],
    [bend, off, sing(-5, 'answer'), flute],
    [low, hold('bite'), lift, hold('fracture', 3)],
    [knee, small, roll(4, 7), rest],
  ])
  Object.assign(duel.support, { pluck: 0.95, timbre: 'reed', phrase: 'echo', tick: 0.87 })
  const turn = section('Down to a wire', 'krach', 0.87, 'Gm Gm F F Eb Eb Cm D', [
    [{ ...low, ...pin }, hold('hollow'), hold('call', 3), hold('answer', 4)],
    swing,
    drag,
    [knee, hold('call', 3), high, slur],
    [knee, hold('bite', 2), lift, hold('bite', 3)],
    [knee, small, lift, bend],
    [floor, dry, dry, tap],
    [roll(2), roll(3, 3), roll(6, 7), rest],
  ])
  const lastCall = sing(0, 'call', { ...pin, velocity: 1.1, curve: [0.13, 0.73, 0.93, 0.41] })
  const fullStop = sing(0, 'hollow', {
    ...pin,
    gesture: vowel('hollow', 0.67),
    velocity: 1.12,
    tail: 0.51,
    body: 0.54,
    curve: [0.68, 0.59, 0.22, 0.15],
  })
  const home = section('Two mouths', 'zaag', 1, 'Gm Gm Eb D Gm Bb D Gm', [
    statement,
    response,
    [knee, small, lift, bend],
    [floor, dry, hole, rest],
    statement,
    [knee, hold('fracture', 4), lift, high],
    [
      knee,
      { ...roll(3, 3), gesture: vowel('fracture', 0.76), attack: true, velocity: 1, tail: 1 },
      { ...lift, tail: 0.76 },
      rest,
    ],
    [lastCall, hold('answer', 2), hold('fracture', 3), fullStop],
  ])
  home.voice.pulseRatio = 2
  home.voice.flow = 0.59
  for (const i of [1, 9, 17])
    Object.assign(home.hits[i], { gesture: vowel('fracture', 0.9), repeats: 4, tail: 0.94 })
  for (const i of [2, 10, 18, 22]) Object.assign(home.hits[i], { gesture: vowel('swell'), repeats: 3 })
  Object.assign(home.support, { pad: 0.7, tick: 0.88, decay: 0.81 })
  return {
    name: 'Undertongue',
    version: 'zaagdaw/chain-1',
    scenes: [solo, echo, sink, ground, long, hush, wrong, returnLow, duel, turn, home].map((score) => ({
      score,
      repeat: 1,
      transition: score.hits.at(-1)?.action === 'drag' ? 'carry' : 'cut',
    })),
  }
}
