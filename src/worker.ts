import { render } from './engine.ts'
import type { Score } from './score.ts'
import { measure } from './meter.ts'
import { archive } from './prints.ts'
import { renderChain, type Chain } from './chain.ts'
import { chainArchive } from './chainPrint.ts'
import { songGains } from './songAB.ts'
type Job =
  | { score: Score; id: number; zip?: boolean; extra?: boolean }
  | {
      id: number
      chain: Chain
      zip?: boolean
      stream?: boolean
      matchWith?: Float32Array
      matchSide?: Float32Array
      ranges?: [number, number][]
    }
self.onmessage = (e: MessageEvent<Job>) => {
  const { id } = e.data
  try {
    if ('chain' in e.data) {
      if (e.data.zip) {
        const bytes = chainArchive(e.data.chain, (end, { out }) => {
          self.postMessage({ id, progress: Math.round((end / out.length) * 100) })
        })
        self.postMessage({ id, bytes }, { transfer: [bytes.buffer] })
        return
      }
      // Send only finished scene intervals. An unfinished prefix never
      // becomes a downloadable print, or enters the song comparison path.
      let sent = 0
      const result = renderChain(
        e.data.chain,
        e.data.stream
          ? (end, { out, sr, starts, side }) => {
              if (end === out.length) return
              const segment = out.slice(sent, end)
              const width = side?.slice(sent, end)
              self.postMessage(
                { id, segment, width, sr, starts, total: out.length },
                { transfer: width ? [segment.buffer, width.buffer] : [segment.buffer] },
              )
              sent = end
            }
          : undefined,
        true,
      )
      const { matchWith, ranges, matchSide } = e.data
      const gains =
        matchWith && ranges
          ? ranges.map(([a, b]) =>
              songGains(
                matchWith.subarray(a, b),
                result.out.subarray(a, b),
                result.sr,
                matchSide?.subarray(a, b),
                result.side?.subarray(a, b),
              ),
            )
          : undefined
      self.postMessage(
        { id, result, gains },
        {
          transfer: [
            result.out,
            ...(result.side ? [result.side] : []),
            ...(result.field ? [result.field] : []),
          ].map((x) => x.buffer),
        },
      )
      return
    }
    const { score, zip, extra } = e.data
    const start = performance.now()
    const r = render(score)
    if (zip) {
      const bytes = archive(score, r, !!extra)
      self.postMessage({ id, bytes }, { transfer: [bytes.buffer] })
      return
    }
    const metrics = measure(r.out, r.sr)
    const buffers = [
      r.out,
      r.pre,
      r.marker,
      ...Object.values(r.dry),
      ...Object.values(r.stems),
      ...r.removed,
      ...r.detectors,
    ]
    self.postMessage(
      { id, r, metrics, elapsed: Math.round(performance.now() - start) },
      { transfer: [...new Set(buffers.map((x) => x.buffer))] },
    )
  } catch (e) {
    self.postMessage({ id, error: e instanceof Error ? e.message : String(e) })
  }
}
