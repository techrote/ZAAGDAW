import type { Chain } from './chain.ts'
import { breakwater } from './breakwater.ts'
import type { Takebook } from './takebook.ts'
import type { Score } from './score.ts'

// The low and the pitch gestures follow the same score. Dry contact is
// independent of the rising, then receding scratch behind it.
function frontVoice(s: Score, row: number) {
  const v = s.voice
  const z = v.color === 'zaag'
  // Open with the higher knock and a round reply. On the return the
  // faster upper clock breaks against the same four low attacks.
  const drop = row === 8 || row === 9
  const call = row === 0 || row === 11
  Object.assign(v, {
    punch: z ? 0.83 : 0.92,
    space: z ? 0.98 : drop ? 1 : 0.92,
    pulseRatio: z || drop ? 1 : 0.5,
    motion: z ? 0.96 : 0.78,
    pump: call ? 0.83 : z ? 0.73 : drop ? 0.61 : 0.68,
    flow: z ? 0.28 : drop ? 0.27 : 0.32,
    focus: z ? 0.57 : 0.23,
    formant: call ? 0.76 : z ? 0.61 : drop ? 0.31 : 0.36,
    throat: call ? 0.45 : z ? 0.31 : 0.12,
    fray: z ? 0.7 : drop ? 0.74 : 0.68,
    smack: z ? 0.93 : 0.82,
    shove: z ? 0.62 : 0.79,
    impact: z ? 0.7 : 0.72,
    click: z ? 0.19 : 0.25,
    clickMs: z ? 6 : 7,
    pressure: 0.76,
    mass: 0.88,
    tilt: z ? 0.36 : drop ? 0.39 : 0.29,
    mix: z ? 0.6 : 0.53,
    bloom: drop ? 0 : 0.05,
    grain: 0.67,
    coupling: 0.17,
    drive: z ? 0.69 : 0.79,
  })
  Object.assign(s.levels, { front: z ? 1.49 : 1.72, upper: z ? 1.095 : 1.27, body: z ? 1.31 : 1.4 })
  for (const h of s.hits) {
    if (h.gesture) h.gesture.grit = h.gesture.grit.map((x, j) => 0.5 + (x - 0.5) * [0.6, 0.4, 0.84, 0.45][j])
    if (call && h.curve && h.upperPitch === 0) h.curve = [0.12, 0.19, 0.86, 0.27]
  }
  s.bind?.forEach((b) => (b.value *= call ? 0.42 : drop ? 0.77 : 0.58))
}

export function landfall(tight = true): Chain {
  const c = breakwater()
  c.name = tight ? 'Breakwater 0.10' : 'Breakwater 0.10 · Old timing'
  for (const [i, { score: s }] of c.scenes.entries()) {
    s.revision = 10
    frontVoice(s, i)
    // The off-grid hollow pickups are intentional. Only lock the
    // delayed main kicks. Preserve the bends and the empty downbeat.
    if (tight) for (const h of s.hits) if (h.attack && h.offset === 9) h.offset = 0
  }
  return c
}

export function frontPair(): Takebook {
  return {
    version: 'zaagdaw/takes-1',
    a: breakwater(),
    b: landfall(),
    selected: 1,
    beat: 0,
    favourite: null,
    reason: '',
    objection: '',
  }
}
