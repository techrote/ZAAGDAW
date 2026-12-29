import { inkAt, voiceSamples, type InkKey, type InkSpan } from './lanes.ts'
import { physical } from './parameters.ts'
import type { Strike, Voice } from './voice.ts'

// Only continuous controls read by the oscillator. Bus and front-layer
// parameters are applied in their own passes, on the same InkSpan clock.
const continuous = [
  'mass',
  'tilt',
  'grain',
  'split',
  'tear',
  'motion',
  'follow',
  'focus',
  'pump',
  'whistle',
  'phase',
  'rate',
  'flutter',
  'pulseRatio',
  'flow',
] as const
const struck = [
  ...continuous,
  'sweep',
  'click',
  'clickMs',
  'curveMs',
  'smack',
  'shove',
  'throat',
  'formant',
  'bloom',
  'duty',
] as const
const lead = [...continuous, 'surge', 'weave', 'fray', 'coupling'] as const
type Control = (typeof struck)[number] | (typeof lead)[number]

// Keep a temporary patch for each beat that has an active control. The
// original patch is immutable. A 64-bar hold can last millions of frames,
// so avoid materialising a frame buffer for every dial over that duration.
export function voiceMotion(v: Voice, p: Strike) {
  if (!p.ink) return
  const allowed: readonly Control[] = v.surge === undefined ? struck : lead
  const active = new Set<InkKey>()
  const slices: { span: InkSpan; keys: Control[]; current: Voice }[] = []
  for (const span of p.ink) {
    if (span.end <= 0 || span.start >= p.frames) continue
    const keys = allowed.filter((key) => span.lanes[key])
    if (!keys.length) continue
    for (const key of keys) active.add(key)
    slices.push({ span, keys, current: { ...v } })
  }
  if (!slices.length) return
  let index = 0
  return {
    active,
    // Frames arrive in order, including a partial first span on a Double.
    at(i: number) {
      while (index < slices.length && i >= slices[index].span.end) index++
      const slice = slices[index]
      if (!slice || i < slice.span.start) return v
      const { current, span, keys } = slice
      for (const key of keys) current[key] = physical(key, inkAt(span, key, i))
      return current
    },
  }
}

// A hit's Bind lane takes priority over the sequence while its span is
// active. Outside that window the arrangement's original curve continues.
export function localBind(v: Voice, p: Strike) {
  const drawing = voiceSamples(p.ink, 'bind', p.frames, v.bind)
  if (!drawing) return p.bindCurve
  if (!p.bindCurve) return drawing
  const merged = p.bindCurve.slice()
  for (const span of p.ink!) {
    if (!span.lanes.bind || span.end <= 0 || span.start >= p.frames) continue
    const start = Math.max(0, span.start)
    merged.set(drawing.subarray(start, span.end), start)
  }
  return merged
}
