import type { Lane, Route } from './mixer.ts'
import type { Score } from './score.ts'

export const backingNames: string[] = ['Offbeat pluck', 'Brass calls', 'Breathing wash']
const backing = new Set<Lane | 'return'>(['pad', 'pluck', 'sub', 'tick'])

/** Refit the accompaniment without changing the shared chord solver. Its
 * voicings also drive retuned kicks and may determine the bass inversion.
 */
export function applyBacking(s: Score, name: string): void {
  if (!backingNames.includes(name)) throw new RangeError('Unknown backing preset')
  // Replace keys in both directions, including the factory pluck -> upper cut.
  // Preserve independent routes in their original order. The score has eight slots.
  const routes = s.routes.filter((r) => !backing.has(r.target) && !backing.has(r.detector))
  const beat = 60000 / s.bpm
  const space = (
    detector: Route['detector'],
    target: 'pluck' | 'pad',
    band: Route['band'],
    depth: number,
    attack: number,
    hold: number,
    release: number,
  ) => {
    if (routes.length < 8) {
      routes.push({
        detector,
        target,
        band,
        depth,
        attack,
        hold: Math.round(hold * beat),
        release: Math.round(release * beat),
        lookahead: 3,
        enabled: true,
      })
    }
  }
  const sample = s.hits.some((h) => h.source === 'sample')
  Object.assign(s.levels, { pad: 1, pluck: 1, sub: 1, tick: 1 })
  if (name === 'Breathing wash') {
    s.support = {
      timbre: 'whistle',
      phrase: 'echo',
      motif: [0, 2, 4, 2],
      pluck: 0,
      pad: 1,
      sub: 0,
      tick: 0,
      decay: 0.95,
      spread: 0.23,
    }
    s.levels.pad = 2
    space('front', 'pad', 'full', 12, 1, 0.07, 0.18)
    if (sample) space('sample', 'pad', 'lowmid', 7, 2, 0.04, 0.17)
    space('upper', 'pad', 'mid', 6, 6, 0.03, 0.13)
  } else if (name === 'Brass calls') {
    // A kit without reply events can still play the brass immediately.
    const replies = s.hits.some((h) => h.action === 'reply')
    s.support = {
      timbre: 'brass',
      phrase: replies ? 'answer' : 'offbeat',
      motif: [4, 7, 4, 2],
      pluck: 1,
      pad: 0.36,
      sub: 0,
      tick: 0.84,
      decay: 0.84,
      spread: 0.49,
    }
    s.levels.pluck = replies ? 1.96 : 1.59
    s.levels.tick = 1.4
    space('front', 'pluck', 'full', 5, 1, 0.02, 0.06)
    if (sample) space('sample', 'pluck', 'lowmid', 4, 2, 0.02, 0.09)
    space('body', 'pad', 'lowmid', 5, 4, 0.04, 0.15)
  } else {
    s.support = {
      timbre: 'pluck',
      phrase: 'offbeat',
      motif: [0, 4, 2, 1],
      pluck: 0.94,
      pad: 0,
      sub: 0,
      tick: 0.24,
      decay: 0.47,
      spread: 0.21,
    }
    s.levels.pluck = 1.76
    // Full-band gain keeps the first half of a beat exactly silent.
    space('upper', 'pluck', 'full', 2, 4, 0.02, 0.07)
    if (sample) space('sample', 'pluck', 'full', 2, 4, 0.02, 0.07)
  }
  s.routes = routes
}
