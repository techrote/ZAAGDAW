import { db, frame, master, render, ticks } from './engine.ts'
import { validate, type Score } from './score.ts'

export type Chain = {
  version: 'zaagdaw/chain-1'
  name: string
  scenes: Array<{ score: Score; repeat: number; transition: 'cut' | 'carry' }>
}

export function validateChain(c: Chain): Chain {
  if (c?.version !== 'zaagdaw/chain-1' || typeof c.name !== 'string' || !c.name.trim() || c.name.length > 99)
    throw Error('Invalid chain version or name')
  if (Object.keys(c).some((key) => !['version', 'name', 'scenes'].includes(key)))
    throw Error('Unsupported chain field')
  if (!Array.isArray(c.scenes) || !c.scenes.length || c.scenes.length > 16)
    throw Error('A chain needs 1–16 scenes')
  let bars = 0
  for (const scene of c.scenes) {
    if (!scene?.score || !['cut', 'carry'].includes(scene.transition))
      throw Error('Invalid scene or transition')
    if (Object.keys(scene).some((key) => !['score', 'repeat', 'transition'].includes(key)))
      throw Error('Unsupported scene field')
    if (!Number.isInteger(scene.repeat) || scene.repeat < 1 || scene.repeat > 8)
      throw Error('Use 1–8 repeats per scene')
    validate(scene.score)
    if (scene.score.sr !== c.scenes[0].score.sr) throw Error('All scenes must use the same sample rate')
    bars += (scene.score.hits.length / 4) * scene.repeat
    if (bars > 64) throw Error('A chain can contain at most 64 bars including repeats')
  }
  return c
}

// Render only one entry at a time. A loop normally prints the final drag
// across its own opening. Lift that contribution out for the first pass,
// retain it on repeats, and route it forward on an outgoing carry.
function material(s: Score, overlap: number) {
  const { out: loop, pre } = render(s)
  const opening = pre.slice(0, overlap)
  const last = s.hits.at(-1)!
  if (last.action !== 'drag') return { loop, opening }
  const hits = s.hits.slice()
  hits[hits.length - 1] = { ...last, action: 'rest' }
  const count = frame((hits.length + 0.48) * ticks, s.sr, s.bpm) - loop.length
  const plain = render({ ...s, hits })
  const clean = plain.out.slice(0, count)
  opening.set(plain.pre.subarray(0, Math.min(count, overlap)))
  // Take the difference before the safety knee so the old opening cannot
  // compress a tail now destined for a completely different downbeat.
  const gain = db(s.master)
  const tail = pre.subarray(0, count).map((x, i) => (x - plain.pre[i]) * gain)
  return { loop, opening, clean, tail }
}

export function renderChain(c: Chain): { out: Float32Array; sr: number; starts: number[] } {
  validateChain(c)
  const sr = c.scenes[0].score.sr
  let total = 0
  const starts = c.scenes.map(({ score, repeat }) => {
    const start = total
    total += frame(score.hits.length * ticks, sr, score.bpm) * repeat
    return start
  })
  const out = new Float32Array(total)
  const attack = Math.round(sr * 0.00025),
    release = Math.round(sr * 0.002)
  const fade = (i: number, n: number) => 0.5 - 0.5 * Math.cos((Math.PI * i) / n)
  const ramp = (at: number, step: number, n: number) => {
    for (let i = 0; i < n; i++) out[at + i * step] *= fade(i, n)
  }
  let carry: Float32Array | undefined
  for (const [i, { score, repeat, transition }] of c.scenes.entries()) {
    const { loop, opening, clean, tail } = material(score, carry?.length ?? 0)
    const wraps = tail?.some((x) => x !== 0)
    let pos = starts[i]
    for (let j = 0; j < repeat; j++) {
      out.set(loop, pos)
      if (!j) {
        if (clean) out.set(clean, pos)
        const abrupt = out[pos] !== 0
        if (abrupt) ramp(pos, 1, attack)
        if (carry) {
          // Retain each scene's own gain, then apply the destination safety
          // knee once to the overlap, exactly as for an internal repeat.
          const level = db(score.master)
          for (let k = 0; k < carry.length; k++) {
            const taper = abrupt && k < attack ? fade(k, attack) : 1
            opening[k] = opening[k] * level * taper + carry[k]
          }
          out.set(master(opening, 0, score.safety).out, pos)
        }
      } else if (!wraps && Math.abs(loop[0] - loop[loop.length - 1]) > 0.0001) {
        ramp(pos - 1, -1, release)
        ramp(pos, 1, attack)
      }
      pos += loop.length
    }
    carry = transition === 'carry' && i + 1 < c.scenes.length && wraps ? tail : undefined
    if (!carry) ramp(pos - 1, -1, release)
  }
  return { out, sr, starts }
}
