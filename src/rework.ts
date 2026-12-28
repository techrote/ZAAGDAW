import { backwash } from './backwash.ts'
import { riptide } from './riptide.ts'
import type { Chain } from './chain.ts'
import type { Takebook } from './takebook.ts'

type Song = 'Riptide' | 'Backwash'

function original(song: Song) {
  return song === 'Riptide' ? riptide() : backwash()
}

export function rework(song: Song): Chain {
  const c = original(song)
  c.name += ' 0.12'
  for (const [i, { score: s }] of c.scenes.entries()) {
    s.revision = 12
    const z = s.voice.color === 'zaag'
    s.voice.low = 'follow'
    s.support.air = true
    s.levels.tick = 1.85
    s.routes.push({
      detector: 'tick',
      target: 'upper',
      band: 'high',
      depth: 4,
      attack: 1,
      hold: 6,
      release: 18,
      lookahead: 2,
      enabled: true,
    })
    if (song === 'Riptide') {
      s.support.tick = [0.74, 0.9, 0.76, 0.99, 0.69, 0.34, 1, 0.86][i]
      continue
    }
    s.support.tick = z ? 0.74 : 0.78
    if (z) s.aux.chorus = 0.62
    Object.assign(s.voice, {
      weave: 0.96,
      pump: z ? 0.61 : 0.48,
      flow: z ? 0.77 : 0.88,
      focus: z ? 0.1 : 0.16,
      mix: z ? 0.39 : 0.55,
      tear: z ? 0.87 : 0.38,
      tilt: z ? 0.5 : 0.39,
      fray: z ? 0.43 : 0.41,
      pulseRatio: z ? 1 : 0.5,
      coupling: z ? 0.16 : 0.02,
    })
    s.levels.body = z ? 1.36 : 1.51
    s.levels.upper = z ? 1.09 : 1.28
    s.master = z ? -14.7 : -15
    const pattern = z
      ? [1, 0, 3, 2, 1, 0, 0, 6, 1, 2, 1, 0, 0, 3, 2, 1]
      : [1, 0, 2, 0, 1, 3, 0, 4, 1, 0, 0, 2, 1, 2, 0, 6]
    for (const [k, h] of s.hits.entries()) {
      const kind = pattern[k]
      const g = h.gesture!
      if (kind === 0) {
        g.grit = [0.42, 0.52, 0.72, 0.92]
        g.articulation = [0.05, 0.06, 0.18, 0.1]
        g.resonance = [0.23, 0.44, 0.63, 0.81]
      } else if (kind === 1) {
        g.grit = [0.97, 0.88, 0.66, 0.42]
        g.articulation = [0.21, 0.03, 0.02, 0.02]
      } else {
        h.repeats = kind
        g.grit = [0.5, 0.87, 0.97, 0.37]
        g.articulation = [0.08, 0.59, 0.86, 0.28]
        g.resonance = [0.34, 0.51, 0.73, 0.32]
      }
    }
    s.hits[z ? 6 : 9].gesture!.pitch = z ? [0, 0, 2, -2] : [0, -1, -1, 2]
    s.hits[z ? 11 : 14].gesture!.pitch = [0, 0, -3, 0]
  }
  return c
}

// Keep the released synth, faders and routing. The only added signal
// is the hats lane, so pulling its fader to zero restores the 0.11 print.
export function onBeat(song: Song): Chain {
  const c = original(song)
  c.name += ' 0.12.1'
  for (const [i, { score: s }] of c.scenes.entries()) {
    s.revision = 13
    s.support.air = true
    s.support.onBeat = true
    s.support.tick = song === 'Riptide' ? [0.71, 0.87, 0.74, 0.8, 0.78, 0.35, 0.94, 0.85][i] : [0.56, 0.72][i]
    s.levels.tick = 1.62
  }
  return c
}

export function reworkPair(song: Song, beat = false): Takebook {
  return {
    version: 'zaagdaw/takes-1',
    a: original(song),
    b: beat ? onBeat(song) : rework(song),
    selected: 1,
    beat: 0,
    favourite: null,
    reason: '',
    objection: '',
  }
}
