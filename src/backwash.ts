import type { Chain } from './chain.ts'
import { riptide } from './riptide.ts'

// A short study in how much of the beat a single pitch can carry.
// Start with Riptide's low and high registrations, then narrow the
// detuning and tie the bite to one F pedal for each four-bar line.
export function backwash(): Chain {
  const c = riptide()
  c.name = 'Backwash'
  c.scenes = [c.scenes[2], c.scenes[7]]
  for (const [i, row] of c.scenes.entries()) {
    const s = row.score,
      z = i === 1
    s.name = z ? 'Loose wire' : 'Black tide'
    s.bpm = 164
    s.harmony.root = 29
    for (const chord of s.harmony.regions) chord.symbol = 'Fm'
    delete s.bind
    Object.assign(s.voice, {
      bind: 0.05,
      split: 0.38,
      mass: 1,
      follow: 1,
      grain: 0.84,
      pressure: 1,
      focus: 0.35,
      fray: 0.51,
      tilt: z ? 0.62 : 0.53,
      surge: 1,
      rate: 4,
      tear: 0.17,
      flutter: 0.008,
      flow: z ? 0.67 : 0.74,
      pump: z ? 0.78 : 0.73,
      pulseRatio: 1,
      whistle: z ? 0.45 : 0.53,
      mix: z ? 0.32 : 0.75,
      drive: 0.74,
      coupling: 0.02,
      phase: 0.25,
    })
    Object.assign(s.levels, { body: z ? 1.2 : 1.06, upper: z ? 1.03 : 1.38, bus: z ? 1 : 1.09, aux: 0.73 })
    Object.assign(s.aux, { harmony: z ? 0.18 : 0.08, chorus: z ? 0.5 : 0.36, interval: 12, rate: 0.75 })
    row.width = [0.79, 0.88]
    s.master = z ? -13.75 : -11.5
    const line = z
      ? [0, 0, 3, 0, 0, 0, 7, 3, 0, 0, 0, 0, 7, 3, 2, 0]
      : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0]
    for (const [k, h] of s.hits.entries()) {
      const hot = z ? k === 4 || k === 10 : k === 7
      h.upperPitch = line[k]
      h.diction = hot ? 0.8 : 0
      const moving = k % 4 === 3
      h.repeats = moving ? 4 : 2
      h.gesture = {
        resonance: moving ? [0.38, 0.29, 0.58, 0.7] : [0.72, 0.49, 0.29, 0.52],
        grit: [0.72, 0.41, 0.37, 0.62],
        articulation: moving ? [0.15, 0.52, 0.72, 0.24] : [0, 0, 0.08, 0.16],
      }
    }
    if (z) s.hits[14].gesture!.pitch = [0, -3, -1, 1]
    s.hits[15].gesture!.articulation = z ? [0.75, 0.35, 0.09, 0] : [0, 0.75, 0.86, 0.1]
    s.hits[15].repeats = z ? 3 : 6
  }
  return c
}
