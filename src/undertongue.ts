import { performanceSong } from './performance.ts'
import { vowel } from './kicks06.ts'
import { reviseLate } from './reprise.ts'
import type { Chain } from './chain.ts'
import { hit, type Hit } from './score.ts'

// Change the instrument on an otherwise identical chart for the control
// audition. Older scores have these extra controls at zero.
export function dress07(c: Chain) {
  for (const [i, { score: s }] of c.scenes.entries()) {
    const v = s.voice,
      zaag = v.color === 'zaag'
    s.revision = 7
    v.strike = zaag ? 0.81 : 0.68
    v.fray = [0.72, 0.74, 0.75, 0.83, 0.86, 0.19, 0.56, 0.91, 0.74, 0.87, 0.81][i]
    if (i !== 5) {
      v.pressure = zaag ? 0.88 : 0.77
      v.pump = zaag ? 0.76 : 0.91
      v.flow = i === 10 ? 0.58 : zaag ? 0.29 : 0.26
      s.levels.body *= zaag ? 1.2 : 1.18
      s.levels.front *= 1.09
    }
    v.shove *= zaag ? 0.78 : 0.87
    v.impact *= zaag ? 0.87 : 0.82
    s.levels.front *= zaag ? 0.95 : 0.98
    s.master -= i === 5 ? 0.45 : zaag ? 1.02 : 1.1
  }
}

export function undertongue(): Chain {
  const c = performanceSong()
  dress07(c)
  reviseLate(c)
  const [solo, echo, sink, , , , , , duel] = c.scenes.map((e) => e.score)
  const beat = (i: number, params: Partial<Hit>) => ({ ...hit(i), ...params })
  // Give the opening hook four square weight-bearing beats. Let the
  // second voice drag its answer over the beat instead of chopping twice.
  for (const s of [solo, echo, duel]) {
    for (const i of [0, 8, 16]) {
      if (s.hits[i].action !== 'turn') continue
      s.hits[i].gesture = vowel('call', 0.71)
      Object.assign(s.hits[i + 1], { body: 1, tail: 0.97, offset: 0, upperPitch: 0 })
    }
    for (const i of [3, 11, 19]) if (s.hits[i].action === 'turn') s.hits[i].tail = 0.98
  }
  Object.assign(solo.hits[4], { tail: 1, upperPitch: -5, curve: [0.3, 0.44, 0.87, 0.72] })
  solo.hits[5] = beat(5, { action: 'hold', gesture: vowel('swell', 0.8), repeats: 2 })
  solo.hits[6] = beat(6, { action: 'turn', gesture: vowel('answer'), upperPitch: 3, tail: 0.94 })
  solo.hits[7] = beat(7, { action: 'turn', gesture: vowel('hollow', 0.64), upperPitch: -2, tail: 0.86 })
  // A short high response takes the place of the expected bass. Repeat
  // its contour in the next scene, where the reed finally answers it.
  for (const s of [solo, echo]) {
    s.hits[13] = beat(13, { action: 'turn', gesture: vowel('call', 0.46), upperPitch: 3, tail: 0.91 })
    s.hits[14] = beat(14, {
      action: 'hollow',
      body: 0,
      attack: false,
      offset: 8,
      upperPitch: 10,
      gesture: vowel('answer'),
      tail: 0.69,
    })
  }
  // Defer the quick chatter until the sustained low has been established.
  echo.hits[30].gesture = vowel('bite', 0.36)
  echo.hits[30].repeats = 2
  echo.hits[31].tail = 1
  echo.hits[31].velocity = 0.92
  sink.hits[23].gesture = vowel('answer', 0.66)
  sink.hits[27].gesture = vowel('bite', 0.45)
  sink.hits[30] = beat(30, { action: 'hollow', attack: false, upperPitch: 7, gesture: vowel('swell', 0.63) })
  return c
}
