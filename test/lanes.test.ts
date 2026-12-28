import test from 'node:test'
import assert from 'node:assert/strict'
import { render, frame, ticks } from '../src/engine.ts'
import {
  inkBase,
  inkDuration,
  inkPrevious,
  inkSpan,
  inkValue,
  validateLanes,
  type InkKey,
} from '../src/lanes.ts'
import { create, hit, resize, validate } from '../src/score.ts'
import { defaultVoice, synthesize } from '../src/voice.ts'
import { neutralGesture } from '../src/gesture.ts'

function session() {
  const s = create()
  resize(s, 1)
  s.bpm = 193
  s.hits = [hit(0), hit(1, 'hold'), hit(2, 'rest'), hit(3)]
  s.voice = { ...defaultVoice('krach'), routing: 'joint', oversample: 2, pressure: 0.5, fray: 0.4 }
  Object.assign(s.support, { pad: 0, sub: 0, tick: 0, pluck: 0 })
  return s
}
const flat = (x: number, fade = 0) => ({ points: [x, x], fade })
const stroke = { points: Array.from({ length: 128 }, (_, i) => 0.5 + 0.5 * Math.sin(i * 0.13)), fade: 12 }
const moved = (a: Float32Array, b: Float32Array) => a.some((x, i) => Math.abs(x - b[i]) > 1e-4)

test('Envelope keys, values, resolution and fades are checked before rendering', () => {
  validateLanes({ drive: stroke, grit: flat(1, 100) })
  for (const bad of [
    null,
    [],
    { x: flat(0) },
    { mix: flat(0, -1) },
    { upper: flat(0, 101) },
    { body: flat(NaN) },
    { bias: { points: [0.5], fade: 0 } },
    { pitch: { points: [1, 1.1], fade: 0 } },
    { grit: { points: Array(129).fill(0), fade: 0 } },
    { drive: { ...flat(1), junk: true } },
  ]) {
    assert.throws(() => validateLanes(bad))
  }
  const s = session()
  s.hits[1].lanes = { fold: flat(-1) }
  assert.throws(() => validate(s))
})

test('Displayed source, duration and incoming value follow the previous performance', () => {
  const s = session()
  const h = s.hits[0]
  h.source = 'zaag'
  h.offset = 23
  h.lanes = { drive: { points: [0, 0.2, 0.93], fade: 0 } }
  h.gesture = { ...neutralGesture(), pitch: [0, 1, 0, -7] }
  assert.equal(inkPrevious(s, 1, 'drive'), 0.93)
  assert.equal(inkPrevious(s, 1, 'pitch'), 0)
  assert.equal(inkPrevious(s, 3, 'drive'), s.voice.drive)
  assert.deepEqual(inkBase(s, 1, 'drive'), [defaultVoice('zaag').drive, defaultVoice('zaag').drive])
  const at = (i: number) => frame(i, s.sr, s.bpm)
  assert.equal(inkDuration(s, 0), (1000 * (at(ticks) - at(23))) / s.sr)
  assert.equal(inkDuration(s, 1), (1000 * (at(2 * ticks) - at(ticks))) / s.sr)
  assert.equal(inkValue(flat(1, 40), 0, 200, 0), 0)
  assert.equal(inkValue(flat(1, 40), 0.1, 200, 0), 0.5)
  assert.equal(inkValue(flat(1, 40), 0.2, 200, 0), 1)
  assert.equal(inkValue(flat(1, 100), 0.5, 50, 0), 0.5)
})

test('The inherited opening for a Hold shows its own part of the sustained stroke', () => {
  const s = session()
  s.hits[0].curve = [0, 0.2, 0.8, 1]
  const first = inkBase(s, 0, 'contour'),
    second = inkBase(s, 1, 'contour')
  assert.equal(first[0], 0)
  assert.equal(second.at(-1), 1)
  assert.ok(Math.abs(first.at(-1)! - 0.5) < 0.001 && Math.abs(second[0] - 0.5) < 0.001)
  assert.equal(inkPrevious(s, 1, 'contour'), first.at(-1))
  s.voice.curveMs = 40
  assert.ok(inkBase(s, 1, 'contour').every((v) => v === 1))
  s.voice.surge = 1
  assert.ok(inkBase(s, 1, 'contour')[0] > 0.999)
  assert.ok(inkBase(s, 1, 'contour').at(-1)! < 0.001)
})

test('A joined drawing on a held note keeps the filter state without a dip at the seam', () => {
  const s = session()
  s.hits[0].lanes = { grit: flat(0.8) }
  s.hits[1].lanes = { grit: flat(0.8, 28) }
  const draw = (index: number, start: number, end: number) => ({
    start,
    end,
    gesture: neutralGesture(),
    ink: inkSpan(s, index, start, end),
    repeats: 2,
  })
  const n = 12000
  const p = { frames: n, sampleRate: s.sr, hz: 46, beatFrames: n / 2, seed: 55, chordHz: [] }
  const uninterrupted = synthesize(s.voice, { ...p, gestures: [draw(0, 0, n)] })
  const two = synthesize(s.voice, { ...p, gestures: [draw(0, 0, n / 2), draw(1, n / 2, n)] })
  assert.deepEqual(two.upper, uninterrupted.upper)
  assert.deepEqual(two.bus, uninterrupted.bus)
})

test('Body handover spans the exact samples of a held note, then resets after a rest', () => {
  const s = session()
  s.sr = 44100
  s.hits[0].offset = 7
  const dry = render(s).dry
  s.hits[0].lanes = { body: flat(0.25) }
  s.hits[1].lanes = { body: flat(1, 60) }
  const next = render(s).dry
  const start = frame(ticks, s.sr, s.bpm),
    end = frame(2 * ticks, s.sr, s.bpm)
  const ms = inkDuration(s, 1)
  for (let i = start; i < end; i++) {
    const expected = inkValue(s.hits[1].lanes.body!, (i - start) / (end - start - 1), ms, 0.25)
    assert.ok(Math.abs(next.body[i] - dry.body[i] * expected) < 1e-6)
  }
  assert.deepEqual(next.body.subarray(end), dry.body.subarray(end))
  assert.deepEqual(next.upper, dry.upper)
  assert.ok(moved(next.bus, dry.bus))
})

for (const continuous of [false, true])
  test(
    (continuous ? 'Continuous' : 'Struck') +
      ' held beat hears each drawn lane without changing the stored four-point gesture',
    () => {
      const s = session()
      if (continuous) s.voice.surge = 0.9
      s.hits[1].gesture = neutralGesture()
      const dry = render(s).dry
      for (const key of [
        'contour',
        'pitch',
        'articulation',
        'resonance',
        'grit',
        'drive',
        'fold',
        'mix',
        'bias',
        'body',
        'upper',
      ] as InkKey[]) {
        s.hits[1].lanes = { [key]: stroke }
        const wet = render(s).dry
        const target =
          key === 'body' ? 'body' : ['drive', 'fold', 'mix', 'bias'].includes(key) ? 'bus' : 'upper'
        assert.ok(moved(dry[target], wet[target]), key)
        assert.ok(wet[target].every(Number.isFinite), key)
        if (key !== 'body') assert.deepEqual(wet.body, dry.body)
        if (target === 'bus') assert.deepEqual(wet.upper, dry.upper)
      }
      delete s.hits[1].lanes
      assert.deepEqual(s.hits[1].gesture, neutralGesture())
      assert.deepEqual(render(s).dry, dry)
    },
  )

test('Dynamic mix activates wet routes from zero, never dry, and the joint cache hears every edit', () => {
  const s = session()
  s.hits[0] = hit(0, 'double')
  s.hits[1] = hit(1, 'rest')
  s.voice.mix = 0
  for (const routing of ['dry', 'band', 'upper', 'joint'] as const) {
    s.voice.routing = routing
    delete s.hits[0].lanes
    const dry = render(s).dry
    s.hits[0].lanes = { mix: flat(1), drive: stroke, fold: flat(0.1), bias: flat(0.5) }
    const wet = render(s).dry
    assert.deepEqual(wet.body, dry.body)
    const target = routing === 'joint' ? 'bus' : 'upper'
    assert.equal(moved(dry[target], wet[target]), routing !== 'dry')
    if (routing === 'joint') {
      s.hits[0].lanes.bias = flat(0.7)
      assert.ok(moved(render(s).dry.bus, wet.bus))
      s.hits[0].lanes.bias = flat(0.5)
      assert.deepEqual(render(s).dry.bus, wet.bus)
      s.hits[0].lanes.mix = flat(0)
      assert.deepEqual(render(s).dry.bus, dry.bus)
    }
  }
})

test('A Double reads one level drawing across both retriggers', () => {
  const s = session()
  s.hits[0] = hit(0, 'double')
  s.hits[1] = hit(1, 'rest')
  const dry = render(s).dry
  s.hits[0].lanes = { upper: { points: [1, 0], fade: 0 } }
  const wet = render(s).dry
  const end = frame(ticks, s.sr, s.bpm)
  for (let i = 0; i < end; i++) assert.ok(Math.abs(wet.upper[i] - dry.upper[i] * (1 - i / (end - 1))) < 1e-6)
  assert.deepEqual(dry.body, wet.body)
})
