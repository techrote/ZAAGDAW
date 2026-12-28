import { inkPoints, inkBase, type InkKey, type InkLane } from './lanes.ts'
import { depthAt } from './automation.ts'
import { hit, maxBars, resize, type Hit, type Score } from './score.ts'

export type DragMode = 'copy' | 'overwrite' | 'swap'
export const pageSize = 16

function writable(s: Score, start: number, length: number) {
  if (!Number.isInteger(start) || start < 0 || start + length > s.hits.length)
    throw Error('Choose a beat inside this sequence')
  if (s.hits.slice(start, start + length).some((h) => h.locked)) throw Error('Unlock the affected beats first')
}

export function pasteHit(s: Score, to: number, source: Hit) {
  writable(s, to, 1)
  if (source.source === 'sample' && !s.clip) throw Error('Load a sample before pasting this beat')
  s.hits[to] = { ...structuredClone(source), id: 'h' + to, locked: false }
}

// Moving a lane leaves each note and its other controls in place.
// A copy of an inherited value becomes an independent envelope.
export function transferLane(s: Score, from: number, to: number, key: InkKey, mode: DragMode) {
  if (from === to) return
  writable(s, to, 1)
  const src = s.hits[from],
    dest = s.hits[to]
  if (dest.action === 'rest' || dest.source === 'sample')
    throw Error('Drop an envelope on a synth beat or a held tail')
  const assign = (h: Hit, lane?: InkLane) => {
    if (lane) (h.lanes ??= {})[key] = structuredClone(lane)
    else if (h.lanes) {
      delete h.lanes[key]
      if (!Object.keys(h.lanes).length) delete h.lanes
    }
  }
  let drawn = src.lanes?.[key]
  if (!drawn) {
    const points = inkPoints(inkBase(s, from, key), false)
    drawn = { points, fade: 0 }
    mode = 'copy'
  }
  if (mode !== 'copy') {
    writable(s, from, 1)
    assign(src, mode === 'swap' ? dest.lanes?.[key] : undefined)
  }
  assign(dest, drawn)
}

// A block always carries its four chords and the complete local hit data.
// Global Bind nodes and the variation window stay on the arrangement clock.
export function transfer(s: Score, from: number, to: number, mode: DragMode, block = false) {
  if (from === to) return
  const len = block ? pageSize : 1
  if (block && (from % len || to % len)) throw Error('Choose complete four-bar blocks')
  writable(s, to, len)
  if (mode !== 'copy') writable(s, from, len)
  else if (!Number.isInteger(from) || from < 0 || from + len > s.hits.length) throw Error('Invalid source')
  for (let i = 0; i < len; i++) {
    const prev = s.hits[to + i]
    const source = structuredClone(s.hits[from + i])
    s.hits[to + i] = { ...source, id: 'h' + (to + i) }
    if (mode === 'swap') s.hits[from + i] = { ...prev, id: 'h' + (from + i) }
    if (mode === 'overwrite') s.hits[from + i] = hit(from + i, 'rest')
  }
  if (block) {
    const r = s.harmony.regions
    const copy = structuredClone(r.slice(from / 4, from / 4 + 4))
    if (mode === 'swap') r.splice(from / 4, 4, ...r.slice(to / 4, to / 4 + 4))
    r.splice(to / 4, 4, ...copy)
  }
}

export function editBlock(s: Score, index: number, op: 'add' | 'duplicate' | 'remove') {
  if (s.hits.length < pageSize) resize(s, 4)
  const n = s.hits.length
  const start = Math.floor(index / pageSize) * pageSize
  if (start < 0 || start >= n) throw Error('Choose a block first')
  const delta = op === 'remove' ? -pageSize : pageSize
  if (n + delta > maxBars * 4) throw Error('This sequence already has 64 bars. Add another scene in Chain.')
  if (n + delta < pageSize) throw Error('Keep one four-bar block')
  const pos = op === 'add' ? n : op === 'duplicate' ? start + pageSize : start
  const regions = s.harmony.regions
  if (op === 'remove') {
    writable(s, start, pageSize)
    s.hits.splice(start, pageSize)
    regions.splice(start / 4, 4)
  } else {
    const copy =
      op === 'duplicate'
        ? structuredClone(s.hits.slice(start, start + pageSize))
        : Array.from({ length: pageSize }, (_, i) => hit(pos + i, 'rest'))
    s.hits.splice(pos, 0, ...copy)
    regions.splice(pos / 4, 0, ...structuredClone(regions.slice(start / 4, start / 4 + 4)))
  }
  s.hits.forEach((h, i) => (h.id = 'h' + i))
  if (s.bind && op !== 'add') {
    const points = s.bind
    const edge = (beat: number, from: number) => ({
      beat,
      value: points.find((p) => p.beat === from)?.value ?? depthAt(points, from),
    })
    if (op === 'duplicate') {
      // The old section keeps its endpoint. Copy the interior nodes and
      // join from that endpoint, so a mismatch never creates two nodes.
      s.bind = [
        ...points.filter((p) => p.beat < pos),
        edge(pos, pos),
        ...points.filter((p) => p.beat > start).map((p) => ({ ...p, beat: p.beat + pageSize })),
      ]
      if (!s.bind.some((p) => p.beat === pos + pageSize)) {
        s.bind.push(edge(pos + pageSize, pos))
        s.bind.sort((a, b) => a.beat - b.beat)
      }
    } else {
      s.bind = [
        ...points.filter((p) => p.beat < pos),
        edge(pos, pos + pageSize === n ? pos : pos + pageSize),
        ...points.filter((p) => p.beat > pos + pageSize).map((p) => ({ ...p, beat: p.beat - pageSize })),
      ]
    }
  }
  const f = s.fill
  const shift = (p: number) => (p < pos ? p : Math.max(pos, p + delta))
  if (f.land === n && ((op === 'remove' && pos + pageSize === n) || (op !== 'remove' && pos === n))) {
    const end = n + delta
    s.fill = { ...f, from: Math.max(0, f.from + delta), to: Math.max(0, f.to + delta), land: end }
    return Math.min(pos, s.hits.length - pageSize)
  }
  const land = Math.max(1, Math.min(s.hits.length, shift(f.land)))
  const to = Math.min(shift(f.to), land - 1)
  s.fill = { ...f, from: Math.min(shift(f.from), to), to, land }
  return Math.min(pos, s.hits.length - pageSize)
}
