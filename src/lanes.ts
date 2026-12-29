import { curveFor, type Score } from './score.ts'
import { defaultVoice } from './voice.ts'
import type { Drive } from './grind.ts'

import { keys, normalized, physical, type InkKey } from './parameters.ts'
import { depthAt } from './automation.ts'
export type { InkKey } from './parameters.ts'
export type InkLane = { points: number[]; fade: number }
export type HitLanes = Partial<Record<InkKey, InkLane>>

export function validateLanes(value: unknown): asserts value is HitLanes {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid hit lanes')
  for (const [key, lane] of Object.entries(value)) {
    if (
      !keys.includes(key as InkKey) ||
      !lane ||
      typeof lane !== 'object' ||
      Array.isArray(lane) ||
      Object.keys(lane).length !== 2 ||
      !Object.hasOwn(lane, 'points') ||
      !Object.hasOwn(lane, 'fade')
    )
      throw Error('Invalid hit lane')
    const { points, fade } = lane
    if (
      !Number.isFinite(fade) ||
      fade < 0 ||
      fade > 100 ||
      !Array.isArray(points) ||
      points.length < 2 ||
      points.length > 128
    )
      throw Error('Invalid envelope length or fade')
    for (const x of points) if (!Number.isFinite(x) || x < 0 || x > 1) throw Error('Invalid envelope value')
  }
}

// Same evaluation for the editor and audio. Fade joins the actual previous
// endpoint to the moving target, without shifting later points in time.
export function inkValue(lane: InkLane, phase: number, durationMs: number, previous: number) {
  const p = Math.min(1, Math.max(0, phase))
  const x = p * (lane.points.length - 1),
    j = Math.min(lane.points.length - 2, Math.floor(x))
  const y = lane.points[j] + (lane.points[j + 1] - lane.points[j]) * (x - j)
  if (!lane.fade || p === 1) return y
  const t = p * Math.max(1, durationMs / lane.fade)
  return t >= 1 ? y : previous + (y - previous) * t * t * (3 - 2 * t)
}

function headIndex(s: Score, i: number) {
  while (i > 0 && s.hits[i].action === 'hold') i--
  return i
}
function head(s: Score, i: number) {
  return s.hits[headIndex(s, i)]
}

// Match the strike's frame arithmetic, including rounded half-beats on
// Doubles. The editor can then show the inherited part of a long curve.
function windowAt(s: Score, index: number) {
  const first = headIndex(s, index)
  const h = s.hits[first]
  let last = first
  while (s.hits[last + 1]?.action === 'hold') last++
  const units = Math.max(last - first + 1, h.action === 'drag' ? 1.48 : h.length)
  const span =
    h.action === 'drag' || last > first || h.length > 1 ? units * 96 - h.offset : h.length * (96 - h.offset)
  const frame = (tick: number) => Math.round((tick * 60 * s.sr) / (96 * s.bpm))
  const t = first * 96 + h.offset
  const origin = frame(t)
  const n = frame(t + span) - origin
  const left = index === first ? 0 : frame(96 * index) - origin
  const right = index === last ? n : frame(96 * (index + 1)) - origin
  return {
    left,
    right,
    n,
    h,
    beat: frame(96),
    split: h.action === 'double' ? frame(t + span * 0.5) - origin : 0,
  }
}

export function inkDuration(s: Score, index: number) {
  const { left, right } = windowAt(s, index)
  return (1000 * (right - left)) / s.sr
}

function patch(s: Score, index: number) {
  const { source } = head(s, index)
  return source === 'zaag' || source === 'krach' ? defaultVoice(source) : s.voice
}

function basePoint(s: Score, index: number, key: InkKey) {
  if (key === 'chorus') return s.aux.chorus
  if (key === 'chorusRate') return normalized(key, s.aux.rate)
  if (key === 'harmoniser') return s.aux.harmony
  if (key === 'body' || key === 'upper') return 1
  if (key === 'pitch' || key === 'resonance' || key === 'grit') return 0.5
  if (key === 'articulation') return 0
  const v = patch(s, index)
  const h = head(s, index)
  if (key === 'contour') return curveFor(v, h)[0]
  if (key === 'bind' && s.bind && h.source === 'patch') return depthAt(s.bind, index)
  if (key === 'flutter' && h.action === 'flutter') return Math.max(0.84, v.flutter)
  if (key === 'split' && h.action === 'hollow') return Math.max(0.55, v.split)
  if (key === 'whistle' && h.action === 'reply' && v.surge === undefined) return Math.max(0.32, v.whistle)
  if (key === 'punch' && !h.attack) return 0
  return normalized(key, v[key] ?? 0)
}

export function inkBase(s: Score, index: number, key: InkKey): number[] {
  if (key === 'contour') {
    const v = patch(s, index)
    const { left, right, n, h, beat, split } = windowAt(s, index)
    const curve = curveFor(v, h)
    const minimum = Math.round(0.045 * s.sr)
    if (!left && right === n && !split && !v.curveMs && v.surge === undefined && n >= minimum)
      return curve.slice()
    return Array.from({ length: 64 }, (_, i) => {
      const position = left + ((right - left - 1) * i) / 63
      const second = split > 0 && position >= split
      const frame = second ? position - split : position
      const size = Math.max(minimum, second ? n - split : split || n)
      const time =
        v.surge !== undefined
          ? 0.5 - 0.5 * Math.cos((Math.PI * frame) / beat)
          : Math.min(1, v.curveMs ? (1000 * frame) / (s.sr * v.curveMs) : frame / (size - 1))
      const k = Math.min(2, Math.floor(3 * time))
      const t = time * 3 - k
      return curve[k] + (curve[k + 1] - curve[k]) * t * t * (3 - 2 * t)
    })
  }
  if (key === 'bind' && s.bind && head(s, index).source === 'patch') {
    const { left, right } = windowAt(s, index)
    const start = index + (s.hits[index].action === 'hold' ? 0 : s.hits[index].offset / 96)
    const stop = start + ((right - left) * s.bpm) / (s.sr * 60)
    return Array.from({ length: 64 }, (_, j) => depthAt(s.bind!, start + ((stop - start) * j) / 63))
  }
  const g = s.hits[index].gesture
  if (g && key === 'pitch' && g.pitch) return g.pitch.map((x) => 0.5 + x / 14)
  if (g && (key === 'resonance' || key === 'grit' || key === 'articulation')) return g[key].slice()
  const b = basePoint(s, index, key)
  return [b, b]
}

// One representation for partial redraws, drag copies and the preview.
// Preserve long imports. Only legacy four-point gestures use eased segments.
export function inkPoints(source: number[], drawn: boolean) {
  if (source.length >= 64) return source.slice()
  return Array.from({ length: 64 }, (_, j) => {
    const x = (j * (source.length - 1)) / 63,
      k = Math.min(source.length - 2, Math.floor(x)),
      f = x - k
    return Math.max(
      0,
      Math.min(
        1,
        source[k] + (source[k + 1] - source[k]) * (!drawn && source.length === 4 ? f * f * (3 - 2 * f) : f),
      ),
    )
  })
}

export function inkPrevious(s: Score, index: number, key: InkKey): number {
  const prior = index > 0 ? head(s, index - 1) : undefined
  const active =
    prior &&
    prior.action !== 'rest' &&
    prior.action !== 'hold' &&
    prior.source !== 'sample' &&
    prior.velocity > 0
  const previous = active ? s.hits[index - 1] : undefined
  const end = previous?.lanes?.[key]?.points.at(-1)
  if (end !== undefined) return end
  return active ? inkBase(s, index - 1, key).at(-1)! : basePoint(s, index, key)
}

// Store compact controls in the synth cache key, never a sample-rate curve.
// start may be negative for the second strike of a Double.
export type InkSpan = {
  start: number
  end: number
  durationMs: number
  lanes: HitLanes
  previous: Partial<Record<InkKey, number>>
}
export function inkSpan(s: Score, index: number, start: number, end: number): InkSpan | undefined {
  const lanes = s.hits[index].lanes
  if (!lanes || !Object.keys(lanes).length || end <= start) return
  const previous: InkSpan['previous'] = {}
  for (const key of Object.keys(lanes) as InkKey[]) previous[key] = inkPrevious(s, index, key)
  return { start, end, lanes, previous, durationMs: (1000 * (end - start)) / s.sr }
}
export function inkAt(span: InkSpan, key: InkKey, i: number) {
  return inkValue(
    span.lanes[key]!,
    (i - span.start) / Math.max(1, span.end - span.start - 1),
    span.durationMs,
    span.previous[key]!,
  )
}

// Write only automated channels. Unmarked parts of a hold inherit the
// patch. All time values are relative to the start of the running voice.
export function inkSamples(spans: InkSpan[] | undefined, key: InkKey, n: number, base: number) {
  if (!spans?.some((span) => span.lanes[key])) return
  const values = new Float32Array(n).fill(base)
  for (const span of spans)
    if (span.lanes[key]) {
      for (let i = Math.max(0, span.start); i < Math.min(n, span.end); i++) values[i] = inkAt(span, key, i)
    }
  return values
}

export function voiceSamples(spans: InkSpan[] | undefined, key: InkKey, n: number, base: number) {
  const values = inkSamples(spans, key, n, normalized(key, base))
  if (values && (physical(key, 0) !== 0 || physical(key, 1) !== 1)) {
    for (let j = 0; j < n; j++) values[j] = physical(key, values[j])
  }
  return values
}

export type DriveInk = Partial<Record<'mix' | 'drive' | 'fold' | 'bias' | 'emphasis' | 'air', Float32Array>>
export function driveInk(spans: InkSpan[] | undefined, n: number, v: Drive): DriveInk | undefined {
  if (!spans || v.routing === 'dry') return
  const curves: DriveInk = {}
  for (const key of ['drive', 'fold', 'bias', 'mix', 'emphasis', 'air'] as const) {
    const x = inkSamples(spans, key, n, v[key])
    if (x) curves[key] = x
  }
  return Object.keys(curves).length ? curves : undefined
}
