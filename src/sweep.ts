import { clamp } from './design.ts'
import { inkBase, inkValue, inkDuration, inkPrevious, type InkKey } from './lanes.ts'
import { lanePath } from './studio.ts'
import type { Score } from './score.ts'

// Time is measured in beats. Both sides of a shared edge sample the same
// coordinate, even when adjacent drawings have different resolutions.
export type Stroke = { x: number; y: number }
export function paintSpan(q: Score, key: InkKey, a: Stroke, b: Stroke) {
  const left = a.x <= b.x ? a : b
  const right = left === a ? b : a
  let changed = 0
  for (let i = Math.floor(left.x); i < Math.ceil(right.x) || i === Math.floor(left.x); i++) {
    const h = q.hits[i]
    if (!h || h.locked || h.action === 'rest' || h.source === 'sample') continue
    const lane = h.lanes?.[key]
    const source = lane?.points ?? inkBase(q, i, key)
    const points =
      source.length >= 64
        ? source.slice()
        : Array.from({ length: 64 }, (_, j) => {
            const x = (j * (source.length - 1)) / 63,
              k = Math.min(source.length - 2, Math.floor(x)),
              p = x - k
            return source[k] + (source[k + 1] - source[k]) * (lane ? p : p * p * (3 - 2 * p))
          })
    const n = points.length - 1
    for (let j = Math.round(clamp(left.x - i) * n); j <= Math.round(clamp(right.x - i) * n); j++) {
      const ratio = right.x === left.x ? 1 : clamp((i + j / n - left.x) / (right.x - left.x))
      points[j] = Math.round(1000 * (left.y + ratio * (right.y - left.y))) / 1000
    }
    h.lanes ??= {}
    h.lanes[key] = { points, fade: lane?.fade ?? 0 }
    changed++
  }
  return changed
}

export function drawSpan(
  e: PointerEvent,
  row: HTMLElement,
  s: Score,
  apply: (q: Score) => void,
  refresh: () => void,
) {
  if (!e.isPrimary || e.button !== 0) return
  const key = row.dataset.motion as InkKey
  const cells = Array.from(row.querySelectorAll<HTMLElement>('[data-motion-at]'))
  const boxes = cells.map((el) => el.getBoundingClientRect())
  const start = Number(cells[0].dataset.motionAt)
  const sample = (ev: PointerEvent) => {
    const j = boxes.findIndex((r) => ev.clientX <= r.right)
    const pos = j === -1 ? boxes.length - 1 : j
    const box = boxes[pos]
    return {
      x: start + pos + clamp((ev.clientX - box.left) / box.width, 0, 0.999999),
      y: clamp((box.bottom - ev.clientY - 4) / Math.max(1, box.height - 8)),
    }
  }
  const first = sample(e)
  let prev = first
  let draft = structuredClone(s),
    changed = false,
    dragged = false
  const target = (e.target as HTMLElement).closest<HTMLElement>('[data-motion-at]')!
  target.setPointerCapture(e.pointerId)
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return
    if (!dragged && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 3) return
    dragged = true
    const next = sample(ev)
    if (e.shiftKey) {
      draft = structuredClone(s)
      prev = first
      changed = false
    }
    if (paintSpan(draft, key, prev, next)) changed = true
    prev = next
    cells.forEach((cell, j) => {
      const i = start + j,
        lane = draft.hits[i].lanes?.[key]
      const line = cell.querySelector('path')
      if (!line) return
      const from = inkPrevious(draft, i, key),
        duration = inkDuration(draft, i)
      const pts = lane
        ? Array.from({ length: 64 }, (_, k) => inkValue(lane, k / 63, duration, from))
        : inkBase(draft, i, key)
      cell.classList.toggle('drawn', !!lane)
      line.setAttribute('d', lanePath(pts))
    })
  }
  const done = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return
    target.onpointermove = target.onpointerup = target.onpointercancel = target.onlostpointercapture = null
    if (!row.isConnected) return
    if (ev.type !== 'pointerup') return refresh()
    move(ev)
    if (!dragged) return
    if (!changed) return refresh()
    draft.revision++
    apply(draft)
  }
  target.onpointermove = move
  target.onpointerup = target.onpointercancel = target.onlostpointercapture = done
}
