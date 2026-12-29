import { db, schedule, voiceAt, type Render } from './engine.ts'
import { solve } from './harmony.ts'
import { inkBase, inkPoints, inkDuration, inkPrevious, inkValue } from './lanes.ts'
import type { InkKey } from './parameters.ts'
import type { Score } from './score.ts'

export type Curves = Partial<Record<InkKey, Float32Array>>
export function liveCurve(s: Score, i: number, key: InkKey) {
  const lane = s.hits[i].lanes?.[key]
  if (!lane) return Float32Array.from(inkPoints(inkBase(s, i, key), false))
  if (!lane.fade) return Float32Array.from(lane.points)
  const duration = inkDuration(s, i),
    previous = inkPrevious(s, i, key)
  return Float32Array.from({ length: 128 }, (_, n) => inkValue(lane, n / 127, duration, previous))
}

// Only tiny control curves cross into the worklet. Keep prerecorded material,
// sidechain detectors and the long PCM arrays on the main playback path.
export function livePlan(s: Score) {
  const harmony = solve(s.harmony)
  const beats = s.hits.map((h, i) => {
    const curves: Curves = {}
    const keys = new Set(Object.keys(h.lanes ?? {}) as InkKey[])
    if (h.gesture) for (const key of Object.keys(h.gesture) as InkKey[]) keys.add(key)
    if (s.bind && h.source === 'patch') keys.add('bind')
    for (const k of keys) curves[k] = liveCurve(s, i, k)
    return { curves, keys: [...keys], pitch: h.upperPitch }
  })
  const events = schedule(s).flatMap((ev, i) => {
    const h = s.hits[i],
      a = h.action
    if (!ev.velocity || h.source === 'sample') return []
    let last = i
    while (s.hits[last + 1]?.action === 'hold') last++
    const start = i + h.offset / 96
    const end =
      last > i || a === 'drag' || h.length > 1
        ? i + Math.max(last + 1 - i, a === 'drag' ? 1.48 : h.length)
        : start + h.length * (1 - h.offset / 96)
    const count = a === 'double' ? 2 : 1,
      duration = (end - start) / count
    const voice = voiceAt(s, h)
    const note = 69 + 12 * Math.log2(harmony[ev.bar].bassHz / 440) + h.bend
    return Array.from({ length: count }, (_, j) => {
      const at = start + j * duration
      const len = duration * (a === 'cut' ? 0.42 : 1)
      const bottom = at + Math.min(len, a === 'drag' ? 1 - h.offset / 96 : len) * ev.body
      const top = at + len * h.tail * (a === 'reply' ? 0.46 : 1)
      return {
        at,
        end: Math.max(top, bottom, at + (h.attack ? Math.min(len, 0.11) : 0)),
        bottom,
        top,
        i,
        last,
        start,
        duration,
        stop: end,
        voice,
        note,
        shared: h.source === 'patch',
        attack: h.attack,
        action: a,
        repeats: h.repeats,
        velocity: Math.min(127, Math.round(ev.velocity * (j ? 104 : 116))),
      }
    })
  })
  return { beats, events, aux: s.aux, bpm: s.bpm, gain: db(s.master), levels: s.levels }
}
export type LivePlan = ReturnType<typeof livePlan>
export type LiveClock = {
  when: number
  offset: number
  first: number
  end: number
  loop: boolean
  plan: LivePlan
}
export type LiveMessage =
  | { kind: 'patch'; voice: Score['voice']; aux: Score['aux']; bpm: number }
  | { kind: 'on'; note: number; id: number; velocity: number }
  | { kind: 'off'; id: number }
  | { kind: 'bend'; value: number }
  | { kind: 'panic' | 'muteKeys' | 'pause' }
  | { kind: 'clock'; clock: LiveClock }
  | { kind: 'touch' | 'shared'; key: InkKey; value: number }
  | { kind: 'release'; key: InkKey }
  | { kind: 'curve'; i: number; key: InkKey; curve: Float32Array }

export function liveBacking(s: Score, r: Render) {
  const out = new Float32Array(r.out.length)
  for (const key of ['pluck', 'pad', 'sub', 'tick', 'sample'] as const) {
    const stem = r.stems[key],
      gain = s.levels[key] * db(s.master)
    for (let i = 0; i < out.length; i++) out[i] += stem[i] * gain
  }
  return out
}
