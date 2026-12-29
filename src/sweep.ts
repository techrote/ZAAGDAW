import { clamp } from './design.ts'
import { inkPoints, inkBase, type InkKey } from './lanes.ts'
import { dialRange, displayValue } from './parameters.ts'
import { motionPath } from './studio.ts'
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
    const points = inkPoints(source, !!lane)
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
  // A Shift ramp can reach the same parameter on any other row. Nearby
  // lanes cannot steal the stroke, even when the pointer crosses one.
  const grid = row.closest('.timeline') ?? row
  const scroll = grid.scrollLeft
  const rows = e.shiftKey ? Array.from(grid.querySelectorAll<HTMLElement>('[data-motion="' + key + '"]')) : []
  const regions = (rows.length ? rows : [row]).map((el) => {
    const cells = Array.from(el.querySelectorAll<HTMLElement>('[data-motion-at]'))
    return {
      cells,
      boxes: cells.map((cell) => cell.getBoundingClientRect()),
      start: Number(cells[0].dataset.motionAt),
    }
  })
  const top = window.scrollY,
    left = window.scrollX
  const sample = (ev: PointerEvent) => {
    const x = ev.pageX - left + grid.scrollLeft - scroll,
      y = ev.pageY - top
    const distance = (r: DOMRect) => Math.abs(y - (r.top + r.bottom) / 2)
    const { boxes, start, cells } = regions.reduce((a, b) =>
      distance(a.boxes[0]) <= distance(b.boxes[0]) ? a : b,
    )
    const j = boxes.findIndex((r) => x <= r.right)
    const pos = j === -1 ? boxes.length - 1 : j
    const box = boxes[pos]
    // SVG y=3…21 in a 24-unit viewBox, inside the one-pixel button border.
    const inset = 1 + (box.height - 2) / 8
    return {
      cell: cells[pos],
      x: start + pos + clamp((x - box.left) / box.width, 0, 0.999999),
      y: clamp((box.bottom - y - inset) / Math.max(1, box.height - 2 * inset)),
    }
  }
  const first = sample(e)
  let prev = first
  let draft = structuredClone(s),
    changed = false,
    dragged = false
  const target = (e.target as HTMLElement).closest<HTMLElement>('[data-motion-at]')!
  target.setPointerCapture(e.pointerId)
  let preview: HTMLElement | undefined
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return
    if (!dragged && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 3) return
    dragged = true
    const next = sample(ev)
    if (preview && next.cell !== preview) delete preview.dataset.motionValue
    preview = next.cell
    preview.dataset.motionValue = preview.classList.contains('protected')
      ? 'Skipped'
      : displayValue(key, next.y) + dialRange(key)[2]
    const lo = Math.floor(Math.min(first.x, prev.x, next.x))
    const hi = Math.floor(Math.max(first.x, prev.x, next.x)) + 1
    if (e.shiftKey) {
      draft = structuredClone(s)
      prev = first
      changed = false
    }
    if (paintSpan(draft, key, prev, next)) changed = true
    prev = next
    for (const { cells, start } of regions) {
      if (hi < start || lo >= start + cells.length) continue
      cells.forEach((cell, j) => {
        const i = start + j,
          lane = draft.hits[i].lanes?.[key]
        const line = cell.querySelector('path')
        if (!line) return
        cell.classList.toggle('drawn', !!lane)
        line.setAttribute('d', motionPath(draft, i, key))
      })
    }
  }
  const done = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return
    target.onpointermove = target.onpointerup = target.onpointercancel = target.onlostpointercapture = null
    if (preview) delete preview.dataset.motionValue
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
