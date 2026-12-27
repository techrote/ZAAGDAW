import type { Chain } from './chain.ts'
import { create, hit, type Action, type Score } from './score.ts'

type Entry = Chain['scenes'][number]

function scene(source: 6 | 7, name: string, symbols: string, parts: Action[][]): Score {
  const s = create(source)
  s.voice.impact = source === 6 ? 0.76 : 0.8
  s.voice.click = source === 6 ? 0.19 : 0.14
  s.levels.front = source === 6 ? 1.14 : 1.24
  s.revision = 3
  s.name = name
  s.hits = parts.flat().map((action, i) => hit(i, action))
  const chords = symbols.split(' ')
  s.harmony.regions.forEach((r, i) => (r.symbol = chords[i]))
  s.harmony.root = source === 6 ? 29 : 31
  s.hits[0].locked = true
  return s
}

function entry(score: Score, repeat = 1): Entry {
  return { score, repeat, transition: score.hits.at(-1)?.action === 'drag' ? 'carry' : 'cut' }
}

// One shape is first heard on an exposed pluck, then inside a held kick.
// A shorter whistle interrupts the beat before the first gesture comes back.
function velvetTeeth(): Chain {
  const part = (name: string, chords: string, ...bars: Action[][]) => {
    const s = scene(6, name, chords, bars)
    s.support = { ...s.support, pad: 0.46, tick: 0.57, pluck: 0.96, motif: [1, 2, 6, 3], decay: 0.72 }
    s.voice.curve = s.support.motif.map((x) => x / 7)
    return s
  }
  const call = part(
    'Small talk',
    'Fm Db Bbm C',
    ['cut', 'rest', 'plain', 'reply'],
    ['cut', 'rest', 'plain', 'cut'],
    ['plain', 'plain', 'cut', 'reply'],
    ['open', 'plain', 'front', 'rest'],
  )
  call.levels.upper = 0.56
  call.hits[3].attack = call.hits[11].attack = false
  call.hits[14].tail = 0.15

  const groove = part(
    'Velvet teeth',
    'Fm Fm Db C',
    ['turn', 'plain', 'plain', 'cut'],
    ['turn', 'plain', 'open', 'reply'],
    ['turn', 'hold', 'plain', 'close'],
    ['turn', 'plain', 'cut', 'drag'],
  )
  groove.support.phrase = 'echo'
  groove.hits[6].upperPitch = 3
  groove.hits[7].upperPitch = 7
  groove.hits[11].upperPitch = -4
  groove.hits[15].body = 0
  groove.hits[15].curve = [0.8, 0.23, 0.16, 0.72]

  const lift = part(
    'Up the stairs',
    'Db Eb Fm Ab',
    ['turn', 'plain', 'cut', 'turn'],
    ['turn', 'plain', 'double', 'cut'],
    ['turn', 'hold', 'turn', 'reply'],
    ['plain', 'flutter', 'close', 'cut'],
  )
  lift.harmony.bass = 'root'
  lift.support.timbre = 'brass'
  lift.hits[6].velocity = 0.85
  lift.hits[14].upperPitch = 5

  const trick = part(
    'Missing step',
    'Bbm Db Gb C',
    ['plain', 'plain', 'plain', 'cut'],
    ['plain', 'plain', 'plain', 'cut'],
    ['plain', 'plain', 'front', 'rest'],
    ['hollow', 'upper', 'reply', 'rest'],
  )
  trick.harmony.bass = 'steps'
  trick.hits[10].tail = 0.08
  Object.assign(trick.hits[12], { bend: 7, tail: 0.65 })
  Object.assign(trick.hits[13], { body: 0, repeats: 4 })
  trick.support.timbre = 'whistle'
  trick.support.pluck = 0.71
  trick.support.pad = 0.2

  const home = structuredClone(groove)
  home.name = 'Back on the one'
  home.hits[11] = hit(11, 'double')
  home.hits[14] = hit(14, 'reply')
  home.hits[15] = hit(15, 'cut')
  home.harmony.regions[3].symbol = 'Fm'
  return {
    version: 'zaagdaw/chain-1',
    name: 'Velvet Teeth',
    scenes: [entry(call), entry(groove, 2), entry(lift), entry(trick), entry(home)],
  }
}

// A slower count. Long pulses become shorter without changing the tempo.
// The middle passage gives the upper voices room to turn over a fixed G.
function lowTideRadio(): Chain {
  const part = (name: string, chords: string, ...bars: Action[][]) => {
    const s = scene(7, name, chords, bars)
    s.support = { ...s.support, pad: 0.7, tick: 0.25, pluck: 0.87, timbre: 'brass', motif: [5, 3, 2, 0] }
    s.slow = { period: 8, depth: 0.21, phase: 0 }
    return s
  }
  const long: Action[] = ['turn', 'hold', 'hold', 'hold']
  const anchor = part('Long wave', 'Gm Eb Cm D', long, ['turn', 'hold', 'flutter', 'cut'], long, [
    'turn',
    'hold',
    'close',
    'rest',
  ])
  anchor.hits[8].curve = [0.04, 0.17, 0.82, 1]
  anchor.hits[8].seed = 50
  anchor.hits[6].upperPitch = 3
  anchor.hits[8].upperPitch = -5

  const calls = part(
    'Radio check',
    'Gm Bb Eb D',
    ['turn', 'hold', 'plain', 'reply'],
    ['turn', 'hold', 'plain', 'close'],
    ['turn', 'hold', 'plain', 'reply'],
    ['turn', 'hold', 'flutter', 'drag'],
  )
  calls.harmony.bass = 'steps'
  calls.support.phrase = 'lead'
  calls.hits[2].tail = calls.hits[10].tail = 0.11
  calls.hits[15].body = 0

  const under = part(
    'Below the surface',
    'Gm Cm Eb D',
    long,
    long,
    ['turn', 'hold', 'turn', 'hold'],
    ['close', 'hold', 'hollow', 'rest'],
  )
  under.voice.mode = 'retune'
  under.voice.motion = 0.63
  under.harmony.regions[1].inversion = 2
  under.hits[4].curve = [0.8, 0.22, 0.36, 0.88]
  under.hits[10].upperPitch = -4
  under.hits[14].upperPitch = 7
  under.hits[14].tail = 0.62

  const snap = part(
    'Short circuit',
    'Eb Cm Gm D',
    ['turn', 'plain', 'turn', 'cut'],
    ['turn', 'plain', 'flutter', 'cut'],
    ['turn', 'plain', 'front', 'cut'],
    ['hollow', 'rest', 'reply', 'drag'],
  )
  snap.harmony.bass = 'root'
  snap.support.pad = 0.28
  snap.hits[10].repeats = 4
  snap.hits[10].tail = 0.19
  snap.hits[12].bend = 7
  Object.assign(snap.hits[15], { attack: false, body: 0, curve: [0.92, 0.73, 0.21, 0.12] })

  const returnWave = structuredClone(anchor)
  returnWave.name = 'Surface again'
  returnWave.harmony.regions[3].symbol = 'Gm'
  returnWave.hits[12].curve = [0.06, 0.84, 0.43, 0.08]
  returnWave.hits[14] = hit(14, 'hold')
  returnWave.hits[15] = hit(15, 'cut')
  return {
    version: 'zaagdaw/chain-1',
    name: 'Low Tide Radio',
    scenes: [entry(anchor), entry(calls), entry(under), entry(snap), entry(returnWave)],
  }
}

export function priorSongs(): Chain[] {
  return [velvetTeeth(), lowTideRadio()]
}

// The two performances keep their original clocks so the listener can
// switch takes without losing a beat. Leave the old scores intact above.
function develop(c: Chain, zaag: boolean) {
  for (const { score: s } of c.scenes) {
    s.revision = 4
    s.master += 0.4
    Object.assign(
      s.voice,
      zaag
        ? {
            throat: 0.67,
            flow: 0.25,
            tilt: 0.54,
            pump: 0.84,
            impact: 0.87,
            click: 0.18,
            flutter: 0.13,
            tear: 0.9,
            mix: 0.66,
            coupling: 0.14,
            drive: 0.64,
            air: 0.56,
          }
        : {
            throat: 0.62,
            flow: 0.52,
            tilt: 0.57,
            flutter: 0.09,
            rate: 3,
            pump: 0.83,
            impact: 0.83,
            tear: 0.93,
            mix: 0.69,
            coupling: 0.22,
            drive: 0.66,
            air: 0.61,
          },
    )
    for (const h of s.hits) {
      if (h.action === 'plain' || h.action === 'cut') h.diction = 0.18
      if (h.action === 'front' || h.action === 'upper') h.diction = 0.32
      if (h.action === 'reply') h.diction = 0.44
    }
  }
  return c.scenes.map((e) => e.score)
}

function teeth() {
  const c = velvetTeeth()
  const [call, groove, lift, trick, home] = develop(c, true)
  call.voice.throat = 0.36
  call.support.pad = 0.29
  call.hits[3].tail = 0.38
  call.hits[11].tail = 0.53
  call.hits[12].curve = [0.12, 0.24, 0.93, 0.32]
  // Put the short syllable over the trailing pedal. Only the very last
  // breakdown takes away a complete beat and a half of the bottom.
  for (const s of [groove, home]) {
    Object.assign(s.voice, { curve: [0.07, 0.14, 0.94, 0.29], motion: 1, pulseRatio: 1.5 })
    s.hits[1] = hit(1, 'hold')
    s.hits[2].attack = false
    Object.assign(s.hits[3], { action: 'plain', tail: 0.56, body: 0.96, velocity: 0.9 })
    Object.assign(s.hits[6], { length: 1.48, tail: 0.66, attack: false, curve: [0.22, 0.29, 0.86, 0.97] })
    Object.assign(s.hits[7], { offset: 10, tail: 0.4, attack: false })
    Object.assign(s.hits[8], { curve: [0.8, 0.09, 0.77, 0.16], seed: 21 })
    Object.assign(s.hits[12], { curve: [0.07, 0.18, 0.82, 0.37] })
    s.hits[13].velocity = 0.84
    s.levels.pluck = 0.87
  }
  Object.assign(groove.hits[14], { action: 'plain', tail: 0.26 })
  Object.assign(groove.hits[15], { body: 0.86, attack: false, upperPitch: -2 })
  // Repeat the invitation, change the answer. The reed takes the
  // pluck's place before the high roll jumps the boundary.
  const answer = structuredClone(groove)
  answer.name = 'Second bite'
  Object.assign(answer.support, { timbre: 'reed', decay: 0.82, spread: 0.69 })
  Object.assign(answer.hits[7], { offset: 0, curve: [0.18, 0.76, 0.52, 0.14] })
  Object.assign(answer.hits[8], { curve: [0.18, 0.76, 0.52, 0.14], upperPitch: 3 })
  Object.assign(answer.hits[11], { action: 'turn', curve: [0.98, 0.49, 0.08, 0.23], tail: 0.65, attack: false })
  Object.assign(answer.hits[13], {
    action: 'upper',
    repeats: 3,
    body: 1,
    tail: 0.81,
    upperPitch: 7,
    attack: false,
  })
  Object.assign(answer.hits[14], { action: 'front', repeats: 2, body: 0.45, tail: 0, velocity: 0.83 })
  Object.assign(answer.hits[15], {
    offset: 39,
    attack: true,
    body: 0,
    upperPitch: 5,
    curve: [0.08, 0.77, 0.92, 0.13],
  })
  c.scenes[1].repeat = 1
  c.scenes.splice(2, 0, entry(answer))
  lift.voice.mode = 'retune'
  lift.voice.throat = 0.51
  lift.voice.flow = 0.4
  lift.hits[5].attack = false
  lift.hits[13].tail = 0.67
  trick.voice.throat = 0.5
  trick.hits[13].upperPitch = 3
  trick.hits[13].tail = 0.63
  trick.hits[14].attack = false
  home.hits[10].attack = false
  home.hits[14].offset = 12
  return c
}

function tide() {
  const c = lowTideRadio()
  const [anchor, calls, under, snap, home] = develop(c, false)
  for (const s of [anchor, home]) {
    s.voice.curve = [0.68, 0.12, 0.24, 0.83]
    s.voice.throat = 0.49
    s.voice.flow = 0.38
    s.voice.pulseRatio = 1.5
    s.hits[4].curve = [0.7, 0.13, 0.16, 0.72]
    s.hits[6].diction = 0.44
    Object.assign(s.hits[7], { action: 'plain', body: 1, tail: 0.31, diction: 0.1 })
    Object.assign(s.hits[11], { chop: 0.61, repeats: 3 })
  }
  Object.assign(calls.support, { timbre: 'reed', spread: 0.7, decay: 0.76 })
  calls.voice.throat = 0.46
  calls.hits[6].attack = false
  Object.assign(calls.hits[13], { chop: 0.73, repeats: 4 })
  // Long, uninterrupted low cycles. Let the top turn just once before
  // the subdivisions arrive. No new pitch sweep on the held beats.
  Object.assign(under.voice, {
    throat: 0.74,
    flow: 0.68,
    motion: 0.89,
    flutter: 0.08,
    curve: [0.08, 0.19, 0.89, 0.66],
    pulseRatio: 2,
  })
  under.hits[4].curve = [0.84, 0.66, 0.21, 0.07]
  under.hits[4].attack = false
  Object.assign(under.hits[7], { chop: 0.45, repeats: 2 })
  Object.assign(under.hits[8], { attack: false, tail: 0.64, curve: [0.11, 0.27, 0.98, 0.27] })
  Object.assign(under.hits[10], { attack: false, curve: [0.63, 0.11, 0.88, 0.65] })
  Object.assign(under.hits[11], { chop: 0.94, repeats: 4 })
  under.hits[12].attack = false
  under.hits[14].attack = false
  snap.voice.throat = 0.47
  snap.voice.flow = 0.21
  snap.hits[5].attack = false
  snap.hits[6].tail = 0.67
  // Fake the start of the long wave, fracture just its surface, then
  // leave the answer high and dry before the low really comes back.
  Object.assign(snap.hits[8], { action: 'turn', velocity: 1.11, curve: [0.68, 0.12, 0.24, 0.83] })
  snap.hits[9] = hit(9, 'hold')
  snap.hits[10] = Object.assign(hit(10, 'hold'), { chop: 0.98, repeats: 6 })
  Object.assign(snap.hits[11], { attack: false, tail: 0.32, body: 0.56 })
  snap.hits[14].offset = 9
  Object.assign(snap.hits[15], { action: 'close', upperPitch: -5, tail: 0.34, offset: 8 })
  c.scenes[3].transition = 'cut'
  Object.assign(home.hits[13], { chop: 0.66, repeats: 3 })
  Object.assign(home.hits[14], { chop: 0.88, repeats: 6 })
  return c
}

export function songs04(): Chain[] {
  return [teeth(), tide()]
}
