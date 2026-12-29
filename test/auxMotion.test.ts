import assert from 'node:assert/strict'
import test from 'node:test'
import { frame, render, ticks } from '../src/engine.ts'
import { create, hit, lanes, resize, type Action } from '../src/score.ts'
import { inkBase, inkPrevious } from '../src/lanes.ts'
import { auxReturn, chorusPhase, defaultAux } from '../src/upperFx.ts'

function phrase(action: Action) {
  const s = create()
  resize(s, 1)
  s.bpm = 193
  s.hits = [hit(0, action), hit(1, 'hold'), hit(2, 'rest'), hit(3, 'rest')]
  s.aux = defaultAux()
  return s
}

for (const key of ['chorus', 'harmoniser'] as const) {
  test(key + ' opens a silent return on Hold without changing dry material', () => {
    const s = phrase('turn')
    s.hits[0].offset = 11
    const start = frame(ticks, s.sr, s.bpm)
    const end = frame(2 * ticks, s.sr, s.bpm)
    const dry = render(s).dry
    s.hits[1].lanes = { [key]: { points: [0.73, 1, 0.3], fade: 21 } }
    const original = structuredClone(s)
    const wet = render(s).dry
    assert.deepEqual(s, original)
    assert.ok(wet.aux.subarray(0, start).every((x) => x === 0))
    assert.ok(wet.aux.subarray(start, end).some((x) => Math.abs(x) > 0.01))
    assert.ok(wet.aux.subarray(end).every((x) => x === 0))
    for (const lane of lanes) if (lane !== 'aux') assert.deepEqual(wet[lane], dry[lane])
  })
}

test('Double reads the second half of the same FX drawing on its retrigger', () => {
  const s = phrase('double')
  s.hits[1] = hit(1, 'rest')
  s.hits[0].lanes = {
    chorus: { points: [0, 0, 1], fade: 0 },
    harmoniser: { points: [0, 0, 0.63], fade: 0 },
    chorusRate: { points: [1, 0.8, 0.2], fade: 0 },
  }
  const { aux } = render(s).dry
  const middle = frame(ticks / 2, s.sr, s.bpm)
  assert.ok(aux.subarray(0, middle).every((x) => x === 0))
  assert.ok(aux.subarray(middle).some((x) => Math.abs(x) > 0.01))
})

test('Chorus rate stays on the held score clock and leaves Bind on an Upper roll alone', () => {
  const s = phrase('upper')
  s.aux = { chorus: 0.52, harmony: 0.47, interval: 7, rate: 1.77 }
  s.bind = [
    { beat: 0, value: 0.9 },
    { beat: 3, value: 0.03 },
  ]
  const dry = render(s).dry
  const start = frame(ticks, s.sr, s.bpm)
  s.hits[1].lanes = { chorusRate: { points: [0, 1], fade: 17 } }
  assert.deepEqual(inkBase(s, 0, 'harmoniser'), [0.47, 0.47])
  assert.deepEqual(inkBase(s, 0, 'chorus'), [0.52, 0.52])
  assert.equal(inkPrevious(s, 1, 'chorusRate'), (1.77 - 0.1) / 5.9)
  const wet = render(s).dry
  assert.deepEqual(wet.upper, dry.upper)
  assert.deepEqual(wet.aux.subarray(0, start), dry.aux.subarray(0, start))
  assert.ok(wet.aux.some((x, i) => Math.abs(x - dry.aux[i]) > 0.01))
})

test('Chorus taps keep running through a closed send and follow integrated speed', () => {
  const sr = 48000
  const x = Float32Array.from({ length: sr / 4 }, (_, i) => Math.sin(i * 0.12))
  const fx = { ...defaultAux(), chorus: 0.8 }
  const phase = chorusPhase(new Float32Array(2 * x.length).fill(1), sr, fx.rate)
  const second = auxReturn(x, sr, x.length, fx, { phase }, x.length)
  const steady = auxReturn(x, sr, x.length, { ...fx, rate: 6 })
  assert.ok(second.every((v, i) => Math.abs(v - steady[i]) < 1e-5))
})
