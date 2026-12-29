import { inkBase, inkDuration, inkPoints } from './lanes.ts'
import { isInkKey, type InkKey } from './parameters.ts'
import type { Score } from './score.ts'

type Window = { index: number; start: number; end: number }
type Touch = { at: number; until: number; value: number }
const unit = (x: number) => Math.max(0, Math.min(1, x))

// Short imported polylines can have corners between the normal 64 samples.
// Subdivide each original segment equally so a partial take leaves those
// corners exactly where they were. Existing long drawings keep their grid.
function expand(source: number[]) {
  if (source.length >= 64) return source.slice()
  const steps = Math.ceil(63 / (source.length - 1))
  const points: number[] = []
  for (let i = 1; i < source.length; i++) {
    const a = source[i - 1]
    for (let j = 0; j < steps; j++) points.push(a + ((source[i] - a) * j) / steps)
  }
  points.push(source.at(-1)!)
  return points
}

// One take mutates only the hit lanes of a detached draft. The host owns
// transport, inactivity timeouts, the undo snapshot and the final render.
// All public positions are absolute fractional beats in the score.
export class LiveWrite {
  readonly keys = new Set<InkKey>()
  private draft: Score
  private windows: Window[] = []
  private touches = new Map<InkKey, Touch>()
  private owned = new WeakSet<number[]>()
  private touched?: (index: number, key: InkKey) => void
  private framesPerBeat: number

  constructor(draft: Score, touched?: (index: number, key: InkKey) => void) {
    this.draft = draft
    this.touched = touched
    this.framesPerBeat = (60 * draft.sr) / draft.bpm
    let sounding = false
    for (const [index, h] of draft.hits.entries()) {
      const held = h.action === 'hold'
      if (!held) sounding = h.action !== 'rest' && h.source !== 'sample' && h.velocity > 0
      if (!sounding || h.locked || h.source === 'sample') continue
      // An offset belongs to the strike alone. The first Hold begins on the
      // next grid boundary. Short hits and extended tails use their own span.
      const start = this.frame(index + (held ? 0 : h.offset / 96))
      const end = start + Math.round((inkDuration(draft, index) * draft.sr) / 1000)
      this.windows.push({ index, start, end })
    }
  }

  get changed() {
    return this.keys.size > 0
  }

  private frame(beat: number) {
    return Math.round(this.framesPerBeat * beat)
  }

  // The last point of one beat and first of the next sample the same
  // interpolated value. A release at a boundary never opens the next lane.
  private patch(key: InkKey, from: number, a: number, to: number, b: number, input: boolean) {
    for (const { index, start, end } of this.windows) {
      if (start > to || (!input && start === to)) break
      if (end <= from) continue
      const hit = this.draft.hits[index]
      const lane = hit.lanes?.[key]
      const points = lane
        ? this.owned.has(lane.points)
          ? lane.points
          : expand(lane.points)
        : inkPoints(inkBase(this.draft, index, key), false)
      const n = points.length - 1
      const last = Math.round(n * unit((to - start) / (end - start)))
      const first = to === from ? last : Math.ceil(n * unit((from - start) / (end - start)))
      if (first > last) continue
      let dirty = !lane
      for (let j = first; j <= last; j++) {
        const at = start + ((end - start) * j) / n
        const f = to === from || (j === last && j > 0 && to <= end) ? 1 : unit((at - from) / (to - from))
        const value = f === 1 ? b : unit(a + (b - a) * f)
        if (points[j] !== value) {
          points[j] = value
          dirty = true
        }
      }
      if (!dirty) continue
      if (lane?.points !== points) {
        // A generator may reuse an envelope object across multiple steps.
        // Detach on the first actual edit, then write in place for the take.
        hit.lanes = { ...hit.lanes, [key]: { points, fade: lane?.fade ?? 0 } }
        this.owned.add(points)
      }
      this.keys.add(key)
      this.touched?.(index, key)
    }
  }

  write(key: InkKey, beat: number, normalized: number) {
    if (!isInkKey(key) || !Number.isFinite(beat) || !Number.isFinite(normalized)) return
    if (beat < 0 || beat >= this.draft.hits.length) return
    const at = this.frame(beat)
    const value = unit(normalized)
    const prev = this.touches.get(key)
    if (prev && at >= prev.until) {
      // Between nearby CC messages the playhead may already have painted a
      // provisional hold. Interpolate over it. After a longer pause retain
      // the held section instead of redrawing it as a slow ramp.
      const from = at - prev.at > this.draft.sr * 0.1 ? prev.until : prev.at
      this.patch(key, from, prev.value, at, value, true)
    } else this.patch(key, at, value, at, value, true)
    this.touches.set(key, { at, until: at, value })
  }

  private extend(key: InkKey, touch: Touch, beat: number) {
    const until = this.frame(Math.min(beat, this.draft.hits.length))
    if (until < touch.until) {
      // A backward seek without an explicit wrap closes this touch.
      this.touches.delete(key)
    } else if (until > touch.until) {
      this.patch(key, touch.until, touch.value, until, touch.value, false)
      touch.until = until
    }
  }

  advance(beat: number) {
    if (!Number.isFinite(beat)) return
    for (const [key, touch] of this.touches) this.extend(key, touch, beat)
  }

  wrap(endBeat: number, restartBeat: number) {
    if (!Number.isFinite(endBeat) || !Number.isFinite(restartBeat) || restartBeat < 0 || restartBeat >= endBeat)
      return this.reset()
    this.advance(endBeat)
    const at = this.frame(restartBeat)
    for (const touch of this.touches.values()) touch.at = touch.until = at
  }

  release(key: InkKey, beat?: number) {
    const touch = this.touches.get(key)
    if (touch && beat !== undefined && Number.isFinite(beat)) this.extend(key, touch, beat)
    this.touches.delete(key)
  }

  stop(beat?: number) {
    if (beat !== undefined) this.advance(beat)
    this.reset()
  }

  reset() {
    this.touches.clear()
  }
}
