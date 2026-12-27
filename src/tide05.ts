import type { Chain } from './chain.ts'
import { hit, type Hit, type Score } from './score.ts'

type Shape = [number, number, number, number]
function draw(h: Hit, resonance: Shape, grit: Shape, articulation: Shape = [0, 0, 0, 0]) {
  h.gesture = { resonance, grit, articulation }
}

// One uninterrupted G. The rise in the second half belongs to the surface.
// Keep these four beats identical at the start and at the real return.
function opening(s: Score) {
  const h = s.hits
  Object.assign(s.voice, {
    curve: [0.48, 0.08, 0.24, 0.94],
    pulseRatio: 1,
    pump: 0.78,
    flow: 0.47,
    throat: 0.46,
    tilt: 0.56,
    focus: 0.88,
    shove: 0.7,
    tear: 0.91,
    drive: 0.63,
    mix: 0.61,
    flutter: 0.05,
  })
  h[0].pinAttack = true
  draw(h[0], [0.56, 0.41, 0.27, 0.16], [0.43, 0.29, 0.24, 0.31])
  draw(h[1], [0.16, 0.15, 0.29, 0.38], [0.31, 0.45, 0.46, 0.64])
  h[2].repeats = 3
  draw(h[2], [0.38, 0.48, 0.61, 0.82], [0.64, 0.72, 0.84, 0.89], [0, 0.08, 0.26, 0.48])
  h[3].repeats = 4
  draw(h[3], [0.82, 0.92, 0.81, 0.53], [0.89, 0.91, 0.74, 0.48], [0.48, 0.53, 0.13, 0])
  h[4].diction = 0.42
  h[6].repeats = 3
  h[7].attack = false
  h[7].tail = 0.21
  h[8].curve = [0.09, 0.15, 0.92, 0.34]
  h[9].repeats = 2
  draw(h[9], [0.39, 0.33, 0.21, 0.55], [0.36, 0.31, 0.51, 0.81], [0, 0.18, 0.56, 0.49])
  h[10].repeats = 6
  draw(h[10], [0.55, 0.74, 0.93, 0.72], [0.81, 0.67, 0.69, 0.94], [0.49, 0.86, 0.9, 0.24])
  h[11].chop = 0.38
}

/** Fifth performance of Low Tide Radio. Preserve the saved scene boundaries
 * and tempo so every edition can switch on the same sample clock. */
export function tide05(old: Chain): Chain {
  const chain = structuredClone(old)
  const [anchor, calls, under, snap, home] = chain.scenes.map(({ score: s }) => {
    s.revision = 5
    s.voice.shove = 0.62
    s.master = -8.7
    return s
  })
  opening(anchor)
  opening(home)

  // The answer gets the roughest edge. Its first statement remains sparse.
  Object.assign(calls.voice, { flow: 0.54, pump: 0.76, throat: 0.39, flutter: 0.07 })
  calls.hits[0].diction = 0.62
  calls.hits[3].tail = 0.58
  calls.hits[9].repeats = 4
  draw(calls.hits[9], [0.26, 0.38, 0.73, 0.91], [0.24, 0.41, 0.79, 0.9], [0, 0.08, 0.68, 0.86])
  calls.hits[11].tail = 0.39
  calls.hits[13].chop = 0.5
  draw(calls.hits[13], [0.64, 0.72, 0.44, 0.19], [0.38, 0.67, 0.88, 0.52], [0, 0.37, 0.58, 0.2])
  Object.assign(calls.hits[15], { diction: 0.55, velocity: 0.56 })

  // Half-time pressure underneath a faster opening and closing edge. In
  // bar ten, tighten the divisions from two to three to six without a
  // single fresh low attack. Bar eleven answers with the reverse motion.
  const u = under.hits
  Object.assign(under.voice, { pulseRatio: 0.5, shove: 0.84, throat: 0.56, flow: 0.58, pump: 0.85, tilt: 0.58 })
  // Leave room for the last Radio check drag to cross the scene boundary.
  draw(u[0], [0.2, 0.08, 0.16, 0.27], [0.42, 0.18, 0.16, 0.34])
  draw(u[2], [0.37, 0.45, 0.72, 0.98], [0.41, 0.63, 0.81, 0.86])
  draw(u[3], [0.98, 0.72, 0.42, 0.23], [0.86, 0.54, 0.25, 0.32])
  u[4].repeats = 2
  u[5].repeats = 3
  u[6].repeats = 6
  draw(u[4], [0.29, 0.33, 0.56, 0.78], [0.31, 0.39, 0.61, 0.68], [0, 0.14, 0.44, 0.54])
  draw(u[5], [0.78, 0.93, 0.72, 0.46], [0.68, 0.73, 0.91, 0.84], [0.54, 0.7, 0.79, 0.87])
  draw(u[6], [0.46, 0.24, 0.16, 0.19], [0.84, 0.99, 0.95, 0.72], [0.87, 1, 0.94, 0.8])
  u[7].chop = 0
  draw(u[7], [0.19, 0.32, 0.54, 0.8], [0.72, 0.53, 0.21, 0.19], [0.8, 0.33, 0.08, 0])
  u[8].tail = 0.96
  u[9].repeats = 4
  draw(u[9], [0.78, 0.65, 0.38, 0.27], [0.29, 0.65, 0.83, 0.86], [0.15, 0.92, 0.82, 0.69])
  u[10].repeats = 3
  draw(u[10], [0.27, 0.22, 0.41, 0.63], [0.86, 0.6, 0.31, 0.22], [0.69, 0.66, 0.46, 0.34])
  Object.assign(u[11], { chop: 0.24, repeats: 2 })
  draw(u[11], [0.63, 0.91, 0.65, 0.31], [0.22, 0.45, 0.59, 0.64], [0.34, 0.27, 0.19, 0])

  // Establish two same-length bars, then put a tiny hollow on the third
  // downbeat. Borrow the actual opening strike one beat late, including
  // its pitch, gain and phase. Fracture it on the following downbeat.
  const h = snap.hits
  snap.voice = structuredClone(anchor.voice)
  snap.slow.phase = 1
  for (const beat of h.slice(0, 4)) beat.velocity = 0.84
  h[3].tail = 0.56
  h[7].tail = 0.36
  h[8] = Object.assign(hit(8, 'hollow'), { attack: false, upperPitch: 7, tail: 0.16, velocity: 0.83 })
  for (let j = 0; j < 4; j++)
    h[9 + j] = { ...structuredClone(anchor.hits[j]), id: 'h' + (j + 9), locked: false }
  Object.assign(h[12], { repeats: 6, chop: 0.85 })
  draw(h[12], [0.82, 0.93, 0.53, 0.06], [0.89, 1, 0.94, 0.17], [0.48, 0.95, 1, 0.4])
  h[13] = hit(13, 'rest')
  Object.assign(h[14], { attack: false, offset: 0, tail: 0.45, upperPitch: 7 })
  h[15] = hit(15, 'rest')
  // Leave the final return intact for a full bar. Its second answer
  // takes a different route back to the low.
  home.hits[6].upperPitch = -5
  home.hits[8].upperPitch = 3
  home.hits[9].gesture = null
  home.hits[10].gesture = null
  home.hits[11].chop = 0
  home.hits[13].chop = 0.37
  home.hits[14].chop = 0.7
  draw(home.hits[14], [0.56, 0.78, 0.97, 0.28], [0.45, 0.77, 0.94, 0.65], [0.2, 0.77, 0.98, 0.5])
  return chain
}
