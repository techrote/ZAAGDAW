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

export function songs(): Chain[] {
  return [velvetTeeth(), lowTideRadio()]
}
