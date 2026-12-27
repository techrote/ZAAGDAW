import assert from 'node:assert/strict'
import { test } from 'node:test'
import { create, resize } from '../src/score.ts'
import { render, frame, ticks, encode, voiceAt } from '../src/engine.ts'
import { driveDelta } from '../src/grind.ts'

function fixture() {
  const s = create(5)
  resize(s, 2)
  s.bpm = 193
  s.slow.depth = 0
  s.sr = 44100
  s.hits.forEach((h, i) => (h.action = i === 1 ? 'turn' : i > 1 && i < 7 ? 'hold' : 'rest'))
  s.hits[1].offset = 17
  s.hits[4].offset = 71
  s.voice.pump = 0
  s.voice.flutter = 0
  return s
}
const hasSound = (x: Float32Array) => x.some((v) => Math.abs(v) > 0.0001)

test('hold chop follows the absolute grid, keeps oscillator phase and leaves other beats untouched', () => {
  const s = fixture()
  const at = (beat: number) => frame(beat * ticks, s.sr, s.bpm)
  const plain = render(s)
  for (const repeats of [2, 3, 4, 6]) {
    Object.assign(s.hits[4], { repeats, chop: 1 })
    const chopped = render(s),
      x = chopped.dry.upper,
      y = plain.dry.upper
    assert.deepEqual(chopped.dry.body, plain.dry.body)
    assert.deepEqual(chopped.dry.front, plain.dry.front)
    assert.deepEqual(x.slice(0, at(4)), y.slice(0, at(4)))
    assert.deepEqual(x.slice(at(5)), y.slice(at(5)))
    for (let k = 0; k < repeats; k++) {
      const a = at(4 + k / repeats),
        b = at(4 + (k + 1) / repeats)
      const pos = (f: number) => a + Math.floor((b - a) * f)
      assert.ok(hasSound(y.subarray(a, pos(0.35))))
      assert.deepEqual(x.slice(a, pos(0.35)), y.slice(a, pos(0.35)))
      assert.ok(hasSound(y.subarray(pos(0.67), pos(0.87))))
      assert.ok(x.subarray(pos(0.67), pos(0.87)).every((v) => v === 0))
      assert.equal(x[b - 1], y[b - 1])
    }
  }
  s.hits[4].chop = 0
  assert.deepEqual(render(s).out, plain.out, 'restoring zero must also restore the cached voice')
})

test('partial depth attenuates held slices and full depth still bypasses raw samples', () => {
  const s = fixture()
  const plain = render(s)
  s.hits[4].chop = 0.5
  const half = render(s)
  s.hits[4].chop = 1
  const full = render(s)
  let changed = 0
  for (let i = 0; i < half.dry.upper.length; i++) {
    const a = plain.dry.upper[i],
      b = full.dry.upper[i]
    if (a !== b) changed++
    assert.ok(Math.abs(half.dry.upper[i] - (a + b) * 0.5) < 1e-6)
  }
  assert.ok(changed > 2000)
  s.clip = encode(
    Float32Array.from({ length: s.sr * 2 }, (_, i) => Math.sin(i * 0.22) * 0.2),
    s.sr,
    'test sine',
  )
  s.hits[1].source = 'sample'
  const held = render(s)
  s.hits[4].chop = 0
  assert.ok(hasSound(held.dry.sample))
  assert.deepEqual(render(s).out, held.out)
})

test('consecutive chopped holds feed the joint drive after the upper cut', () => {
  const s = fixture()
  s.voice.routing = 'joint'
  const baseline = render(s)
  Object.assign(s.hits[2], { chop: 0.81, repeats: 4 })
  Object.assign(s.hits[3], { chop: 1, repeats: 6 })
  const r = render(s)
  const start = r.events[1].start,
    end = frame(7 * ticks, s.sr, s.bpm)
  const sum = new Float32Array(end - start)
  for (const lane of ['front', 'body', 'upper'] as const) {
    for (let i = 0; i < sum.length; i++) sum[i] += r.dry[lane][start + i]
  }
  const expected = driveDelta(sum, voiceAt(s, s.hits[1]), s.sr)
  for (let j = 0; j < sum.length; j++)
    expected[j] *= Math.min(1, j / (s.sr * 0.001), (sum.length - 1 - j) / (s.sr * 0.004))
  assert.ok(r.dry.bus.some((v, i) => v !== baseline.dry.bus[i]))
  assert.ok(
    expected.every((v, i) => v === r.dry.bus[start + i]),
    'joint bus must use chopped upper samples',
  )
  assert.deepEqual(r.dry.body, baseline.dry.body)
  assert.deepEqual(r.dry.front, baseline.dry.front)
})

test('diction scales the selected throat without changing the shared voice', () => {
  const s = fixture()
  s.voice.throat = 0.8
  s.hits[1].diction = 0.25
  assert.equal(voiceAt(s, s.hits[1]).throat, 0.2)
  assert.equal(voiceAt(s, s.hits[2]).throat, 0.8)
  assert.equal(s.voice.throat, 0.8)
})
