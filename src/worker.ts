import { render } from './engine.ts'
import type { Score } from './score.ts'
import { measure } from './meter.ts'
import { archive } from './prints.ts'
import { renderChain, type Chain } from './chain.ts'
type Job = { score: Score; id: number; zip?: boolean; extra?: boolean } | { id: number; chain: Chain }
self.onmessage = (e: MessageEvent<Job>) => {
  const { id } = e.data
  try {
    if ('chain' in e.data) {
      const result = renderChain(e.data.chain)
      self.postMessage({ id, result }, { transfer: [result.out.buffer] })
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
