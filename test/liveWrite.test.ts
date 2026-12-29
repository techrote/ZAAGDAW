import assert from 'node:assert/strict'
import test from 'node:test'
import { encode, frame, render, ticks } from '../src/engine.ts'
import { inkValue, validateLanes } from '../src/lanes.ts'
import { LiveWrite } from '../src/liveWrite.ts'
import { keys } from '../src/parameters.ts'
import { create, hit, resize, validate } from '../src/score.ts'

function scene(bars = 1) {
  const s = create()
  resize(s, bars)
  s.bpm = 180
  s.hits = s.hits.map((_, i) => hit(i))
  return s
}

test('Two simultaneous controls latch independently and punch out to the old drawings', () => {
  const s = scene()
  const old = { points: [0.23, 0.6, 0.8, 0.17, 0.22], fade: 29 }
  const long = { points: Array.from({ length: 128 }, (_, j) => j / 127), fade: 36 }
  s.hits[0].lanes = { tilt: structuredClone(old), grain: structuredClone(long), pressure: structuredClone(old) }
  const before = structuredClone(s)
  const log = new Set<string>()
  const rec = new LiveWrite(s, (i, key) => log.add(i + ':' + key))
  assert.equal(rec.changed, false)
  rec.write('tilt', 0.4, 0.85)
  rec.write('grain', 0.45, 0.21)
  rec.advance(0.5)
  rec.release('tilt', 0.6)
  rec.stop(1)
  rec.advance(2.5)
  assert.equal(rec.changed, true)
  assert.deepEqual(rec.keys, new Set(['tilt', 'grain']))
  assert.deepEqual(log, new Set(['0:tilt', '0:grain']))
  const { tilt, grain, pressure } = s.hits[0].lanes
  assert.equal(tilt!.fade, old.fade)
  assert.equal(grain!.fade, long.fade)
  assert.deepEqual(pressure, old)
  assert.equal(grain!.points.length, 128)
  assert.deepEqual(grain!.points.slice(0, 55), long.points.slice(0, 55))
  assert.ok(grain!.points.slice(61).every((x) => x === 0.21))
  for (const t of [0, 0.1, 0.25, 0.33, 0.72, 0.75, 0.85, 1]) {
    assert.ok(Math.abs(inkValue(tilt!, t, 320, 0.8) - inkValue(old, t, 320, 0.8)) < 1e-14)
  }
  assert.equal(inkValue(tilt!, 0.51, 320, 0.8), 0.85)
  assert.deepEqual(s.hits.slice(1), before.hits.slice(1))
  assert.deepEqual(s.voice, before.voice)
  assert.equal(s.revision, before.revision)
  validate(s)
})

for (const sr of [44100, 48000])
  test('Live motion follows late strikes and held beats at ' + sr, () => {
    const s = scene()
    s.bpm = 193
    s.sr = sr
    s.hits[0].offset = 24
    s.hits[1] = hit(1, 'hold')
    s.hits[1].offset = 48
    const dry = render(s).dry
    const rec = new LiveWrite(s)
    rec.write('grain', 0.1, 0.95)
    rec.release('grain', 0.2)
    assert.equal(rec.changed, false)
    rec.write('grain', 0.75, 0.1)
    rec.write('grain', 1.25, 0.9)
    rec.stop(1.4)
    const first = s.hits[0].lanes!.grain!.points,
      second = s.hits[1].lanes!.grain!.points
    const a = frame(0.75 * ticks, sr, s.bpm),
      b = frame(1.25 * ticks, sr, s.bpm)
    const seam = 0.1 + 0.8 * ((frame(ticks, sr, s.bpm) - a) / (b - a))
    assert.equal(first.at(-1), second[0])
    assert.ok(Math.abs(second[0] - seam) < 1e-9)
    assert.equal(first[0], s.voice.grain)
    assert.equal(second[22], 0.9)
    assert.equal(second.at(-1), s.voice.grain)
    const saved = validate(JSON.parse(JSON.stringify(s)))
    const wet = render(saved).dry
    assert.deepEqual(wet.body, dry.body)
    assert.notDeepEqual(wet.upper, dry.upper)
    assert.deepEqual(wet.upper, render(s).dry.upper)
  })

test('Live writing skips rests, locks, silent hits, samples and orphan Holds', () => {
  const s = scene(4)
  s.hits[0] = hit(0, 'hold')
  s.hits[1].locked = true
  s.hits[2] = hit(2, 'rest')
  s.hits[3] = hit(3, 'hold')
  s.hits[4].velocity = 0
  s.hits[5] = hit(5, 'hold')
  s.hits[6].source = 'sample'
  s.clip = encode(new Float32Array(128), s.sr, 'impulse')
  s.hits[7] = hit(7, 'hold')
  s.hits[9] = hit(9, 'hold')
  s.hits[10] = hit(10, 'hold')
  s.hits[10].locked = true
  const rec = new LiveWrite(s)
  rec.write('fold', 0.5, 0.48)
  rec.advance(8)
  assert.equal(rec.changed, false)
  rec.stop(12)
  assert.deepEqual(
    s.hits.flatMap((h, i) => (h.lanes ? [i] : [])),
    [8, 9, 11],
  )
  validate(s)
})

test('Clock ticks preserve a stable knob and interpolate recent control events', () => {
  const s = scene()
  const rec = new LiveWrite(s)
  rec.write('rate', 0, 0)
  rec.advance(0.11)
  rec.write('rate', 0.22, 1)
  rec.advance(0.69)
  rec.write('rate', 0.8, 0.1)
  rec.stop(1)
  const p = s.hits[0].lanes!.rate!.points
  assert.ok(Math.abs(p[7] - 0.505) < 0.01)
  assert.equal(p[33], 1)
  assert.equal(p.at(-1), 0.1)
  assert.equal(s.hits[1].lanes, undefined)
})

test('A high-rate CC message just inside a Hold does not bend the shared boundary twice', () => {
  const s = scene()
  s.hits[1].action = 'hold'
  const rec = new LiveWrite(s)
  rec.write('grain', 0.98, 0.1)
  rec.advance(0.99)
  rec.write('grain', 1.002, 0.9)
  rec.advance(1.04)
  rec.stop(1.2)
  const end = s.hits[0].lanes!.grain!.points.at(-1)!
  const hold = s.hits[1].lanes!.grain!.points
  assert.equal(hold[0], end)
  assert.ok(Math.abs(end - (0.1 + (0.8 * 20) / 22)) < 1e-12)
  assert.equal(hold[1], 0.9)
})

test('Reused envelope objects are detached on first write without altering protected copies', () => {
  const s = scene()
  const shared = { drive: { points: Array(64).fill(0.3), fade: 7 } }
  s.hits[0].lanes = shared
  s.hits[1].lanes = shared
  s.hits[1].locked = true
  const rec = new LiveWrite(s)
  rec.write('drive', 0.1, 0.65)
  rec.stop(1.4)
  assert.equal(s.hits[0].lanes.drive!.points[20], 0.65)
  assert.equal(s.hits[1].lanes.drive!.points[20], 0.3)
})

test('A loop closes the old pass and continues on the new one without touching skipped bars', () => {
  const s = scene(4)
  const rec = new LiveWrite(s)
  rec.write('pitch', 7.7, 0.9)
  rec.wrap(8, 4)
  rec.advance(4.2)
  rec.release('pitch', 4.3)
  rec.write('pitch', 5.1, 0.1)
  rec.reset()
  rec.advance(10)
  rec.write('pitch', 10.4, 0.25)
  rec.advance(1)
  rec.stop(2)
  assert.deepEqual(
    s.hits.flatMap((h, i) => (h.lanes ? [i] : [])),
    [4, 5, 7, 10],
  )
  assert.equal(s.hits[7].lanes!.pitch!.points.at(-1), 0.9)
  assert.equal(s.hits[4].lanes!.pitch!.points[0], 0.9)
  assert.equal(s.hits[4].lanes!.pitch!.points.at(-1), 0.5)
  assert.equal(s.hits[5].lanes!.pitch!.points.at(-1), 0.5)
  assert.equal(s.hits[10].lanes!.pitch!.points.at(-1), 0.5)
})

test('The patch window respects short hits and overlapping drag tails', () => {
  const s = scene()
  s.hits[0].offset = 24
  s.hits[0].length = 0.5
  s.hits[1] = hit(1, 'drag')
  const rec = new LiveWrite(s)
  rec.write('air', 0.7, 0.9)
  rec.release('air', 0.8)
  assert.equal(rec.changed, false)
  rec.write('air', 0.25, 1)
  rec.release('air', 0.625)
  assert.ok(s.hits[0].lanes!.air!.points.every((x) => x === 1))
  rec.write('drive', 2.1, 0.27)
  rec.release('drive', 2.4)
  assert.equal(s.hits[1].lanes!.drive!.points[52], 0.27)
  assert.equal(s.hits[2].lanes!.drive!.points[12], 0.27)
})

test('All lane targets accept bounded normalized input, invalid controller data is ignored', () => {
  const s = scene()
  const rec = new LiveWrite(s)
  rec.write('bias', NaN, 0.5)
  rec.write('bias', 0.2, Infinity)
  rec.write('bias', -1, 0.3)
  rec.write('bias', 4, 0.3)
  rec.write('constructor' as 'bias', 0, 1)
  assert.equal(rec.changed, false)
  for (const key of keys) {
    rec.write(key, 0, -0.1)
    rec.write(key, 0.75, 1.7)
  }
  rec.stop(1)
  assert.deepEqual(rec.keys, new Set(keys))
  validateLanes(s.hits[0].lanes)
  for (const lane of Object.values(s.hits[0].lanes)) {
    assert.equal(lane.points[0], 0)
    assert.equal(lane.points.at(-1), 1)
  }
  validate(s)
})
