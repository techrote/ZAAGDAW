import { db, frame, master, pinReleaseSeconds, render, schedule, ticks } from './engine.ts'
import { lanes, validate, type Score } from './score.ts'
import type { Lanes } from './mixer.ts'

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
function material(s: Score, overlap: number, print: boolean, canCarry: boolean) {
  const { out: loop, pre, stems } = render(s)
  const parts = print ? stems : undefined
  const opening = pre.slice(0, overlap)
  const last = s.hits.at(-1)!
  if (last.action !== 'drag') return { loop, opening, parts }
  const hits = s.hits.slice()
  hits[hits.length - 1] = { ...last, action: 'rest' }
  const count = frame((hits.length + 0.48) * ticks, s.sr, s.bpm) - loop.length
  const plain = render({ ...s, hits })
  const clean = plain.out.slice(0, count)
  opening.set(plain.pre.subarray(0, Math.min(count, overlap)))
  // Take the difference before the safety knee so the old opening cannot
  // compress a tail now destined for a completely different downbeat.
  const gain = db(s.master)
  // A pin at the top of the source protects its repeats. The final pass
  // instead answers to the pin in the destination.
  const free =
    canCarry && s.hits[0].pinAttack
      ? render({ ...s, hits: s.hits.map((h, i) => (i ? h : { ...h, pinAttack: false })) })
      : undefined
  const tail = (free?.pre ?? pre).subarray(0, count).map((x, i) => (x - plain.pre[i]) * gain)
  const prefix = print ? ({} as Lanes) : undefined
  if (prefix) for (const name of lanes) prefix[name] = plain.stems[name].slice(0, count)
  return { loop, opening, clean, tail, parts, prefix, free }
}

export function renderChain(c: Chain): { out: Float32Array; sr: number; starts: number[] } {
  return assemble(c)
}

// Only the archive path allocates full-length lanes. Keep the master
// calculation independent of any track summation or export rounding.
export function renderChainStems(c: Chain) {
  const stems = {} as Lanes
  return { ...assemble(c, stems), stems }
}

function assemble(c: Chain, stems?: Lanes) {
  validateChain(c)
  if (stems && c.scenes.reduce((n, e) => n + e.score.hits.length * e.repeat, 0) > 32 * 4)
    throw Error('Chain stem packs support up to 32 bars including repeats')
  const sr = c.scenes[0].score.sr
  let total = 0
  const starts = c.scenes.map(({ score, repeat }) => {
    const start = total
    total += frame(score.hits.length * ticks, sr, score.bpm) * repeat
    return start
  })
  const out = new Float32Array(total)
  if (stems) for (const name of lanes) stems[name] = new Float32Array(total)
  const exitFrames = Math.round(sr * pinReleaseSeconds)
  const attack = Math.round(sr * 0.00025),
    release = Math.round(sr * 0.002)
  const fade = (i: number, n: number) => 0.5 - 0.5 * Math.cos((Math.PI * i) / n)
  const ramp = (at: number, step: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const index = at + i * step,
        gain = fade(i, n)
      out[index] *= gain
      if (stems) for (const name of lanes) stems[name][index] *= gain
    }
  }
  let carry: Float32Array | undefined
  let tails: Lanes | undefined
  for (const [i, { score, repeat, transition }] of c.scenes.entries()) {
    const next = transition === 'carry' ? c.scenes[i + 1]?.score : undefined
    const barrier = next
      ? (schedule(next).find((event, k) => next.hits[k].pinAttack && event.velocity > 0)?.start ?? Infinity)
      : 0
    const { loop, opening, clean, tail, parts, prefix, free } = material(
      score,
      carry?.length ?? 0,
      !!stems,
      barrier > 0,
    )
    const wraps = tail?.some((x) => x !== 0)
    let pos = starts[i]
    for (let j = 0; j < repeat; j++) {
      out.set(loop, pos)
      const exit = free && j === repeat - 1 ? free : undefined
      if (exit) out.set(exit.out.subarray(-exitFrames), pos + loop.length - exitFrames)
      if (stems && parts) {
        for (const name of lanes) {
          const gain = score.levels[name] * db(score.master)
          if (!gain) continue
          const dst = stems[name],
            src = parts[name]
          const first = j === 0 && prefix ? prefix[name] : undefined
          if (first) for (let k = 0; k < first.length; k++) dst[pos + k] = first[k] * gain
          for (let k = first?.length ?? 0; k < src.length; k++) dst[pos + k] = src[k] * gain
          if (exit)
            for (let k = src.length - exitFrames; k < src.length; k++) dst[pos + k] = exit.stems[name][k] * gain
        }
      }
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
          // The incoming ramp affects only the new scene. Tail levels have
          // already been set by their own scene, even if this fader is muted.
          if (stems && tails)
            for (const name of lanes) {
              const dst = stems[name],
                src = tails[name]
              for (let k = 0; k < src.length; k++) dst[pos + k] += src[k]
            }
        }
      } else if (
        (!wraps || (score.hits[0].pinAttack && !score.hits[0].offset)) &&
        Math.abs(loop[0] - loop[loop.length - 1]) > 0.0001
      ) {
        ramp(pos - 1, -1, release)
        ramp(pos, 1, attack)
      }
      pos += loop.length
    }
    carry = barrier && wraps ? tail : undefined
    tails = undefined
    if (carry && parts && prefix) {
      // Subtract post-duck taps individually, including the joint bus and
      // any support lane whose detector responded to the original wrap.
      tails = {} as Lanes
      for (const name of lanes) {
        const gain = score.levels[name] * db(score.master)
        const src = (free?.stems ?? parts)[name]
        tails[name] = prefix[name].map((x, k) => (src[k] - x) * gain)
      }
    }
    if (carry && barrier < carry.length) {
      const trim = (src: Float32Array) => {
        const cut = src.subarray(0, barrier)
        for (let n = 0; n < Math.min(release, barrier); n++) cut[barrier - 1 - n] *= fade(n, release)
        return cut
      }
      carry = trim(carry)
      if (tails) for (const name of lanes) tails[name] = trim(tails[name])
    }
    if (!carry) ramp(pos - 1, -1, release)
  }
  return { out, sr, starts }
}
