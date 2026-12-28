export type BindPoint = { beat: number; value: number }

// Interpolate in the caller's clock. The editor uses beats and the synth
// passes the actual rounded frame for each node, including delayed starts.
export function depthAt(points: BindPoint[], beat: number) {
  const i = points.findIndex((p) => p.beat >= beat)
  if (i < 0) return points.at(-1)!.value
  if (!i) return points[0].value
  const { beat: x, value: y } = points[i - 1]
  const next = points[i]
  return y + ((beat - x) / (next.beat - x)) * (next.value - y)
}

export function setDepth(points: BindPoint[], beat: number, value: number) {
  return [...points.filter((p) => p.beat !== beat), { beat, value }].sort((a, b) => a.beat - b.beat)
}

export function trimDepth(points: BindPoint[], end: number) {
  return points.at(-1)!.beat <= end
    ? points
    : [...points.filter((p) => p.beat < end), { beat: end, value: depthAt(points, end) }]
}

export function bindSamples(frames: BindPoint[], start: number, length: number) {
  const out = new Float32Array(length)
  let a = 0
  let from = depthAt(frames, start)
  for (const p of frames) {
    if (p.beat <= start) continue
    const b = p.beat - start
    const step = (p.value - from) / (b - a)
    for (let i = a; i < Math.min(b, length); i++) out[i] = from + (i - a) * step
    if (b >= length) return out
    a = b
    from = p.value
  }
  return out.fill(from, a)
}
