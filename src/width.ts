import type { Chain } from './chain.ts'

export type Width = [number, number]
export const stereoEnabled = (c: Chain) => c.scenes.some((s) => s.width?.some((n) => n > 0))

// Each row has a start and end, across all repeats. Fade from the previous
// setting over the first 6 ms of a boundary to avoid a discontinuity on carries.
// Leave the original master exactly in the middle, applying a soft knee to
// the difference channel only when necessary to preserve sample headroom.
export function mixWidth(c: Chain, row: number, mid: Float32Array, field: Float32Array, side: Float32Array) {
  const { width = [0, 0], score } = c.scenes[row]
  const prev = row ? (c.scenes[row - 1].width?.[1] ?? 0) : width[0]
  const fade = Math.round(0.006 * score.sr)
  const delta = (width[1] - width[0]) / Math.max(1, mid.length - 1)
  for (let i = 0; i < mid.length; i++) {
    const depth = width[0] + delta * i
    const dry = i < fade ? prev + (depth - prev) * (i / fade) : depth
    let wet = field[i] * dry
    // A sustained lead can keep the side signal near its ceiling for
    // many cycles. Reserve more intersample room on the side only.
    const room = (score.voice.surge === undefined ? 0.96 : 0.81) - Math.abs(mid[i])
    if (score.safety && Math.abs(wet) > 0.8 * room) {
      wet = room <= 0 ? 0 : Math.sign(wet) * room * (0.8 + 0.2 * Math.tanh((Math.abs(wet) / room - 0.8) * 5))
    }
    side[i] = wet
  }
}

export function widthPreview(c: Chain, print: { out: Float32Array; starts: number[]; field?: Float32Array }) {
  const { out, starts, field } = print
  if (!field || !stereoEnabled(c)) return
  const side = new Float32Array(out.length)
  for (let i = 0; i < starts.length; i++) {
    const a = starts[i],
      b = starts[i + 1] ?? out.length
    mixWidth(c, i, out.subarray(a, b), field.subarray(a, b), side.subarray(a, b))
  }
  return side
}
