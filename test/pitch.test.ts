import assert from 'node:assert/strict'
import test from 'node:test'
import { breakwater } from '../src/breakwater.ts'
import { neutralGesture, upperBends } from '../src/gesture.ts'
import { compare } from '../src/variations.ts'
import { render } from '../src/engine.ts'
import { create, hit, resize, validate } from '../src/score.ts'

test('The pitch clock preserves Strike and gives a Hold the whole beat', () => {
  const gesture = { ...neutralGesture(), pitch: [7, 7, 7, 7] }
  const spans = [
    { start: 0, end: 14400, gesture, repeats: 3 },
    { start: 14400, end: 28800, gesture: { ...gesture, pitch: [-5, -5, -5, -5] }, repeats: 2 },
  ]
  const line = upperBends(spans, 28800, 48000, 4416)!
  assert.ok(line.subarray(0, 4416).every((n) => n === 1))
  assert.ok(Math.abs(line[8000] - 2 ** (7 / 12)) < 1e-6)
  assert.ok(Math.abs(line[16000] - 2 ** (-5 / 12)) < 1e-6)
  assert.ok(Math.abs(line[14400] - line[14399]) < 0.02)
})

for (const sr of [44100, 48000]) {
  test(
    'Tail pitch and a delayed held beat leave the oscillator below, contact and next strike intact at ' + sr,
    () => {
      const s = create(6)
      resize(s, 1)
      s.sr = sr
      s.hits = [hit(0, 'turn'), hit(1, 'hold'), hit(2, 'turn'), hit(3, 'rest')]
      s.hits[0].offset = 16
      s.voice.strike = 0.75
      s.voice.fray = 0.7
      const initial = render(s)
      s.hits[1].gesture = { ...neutralGesture(), pitch: [0, 0, 0, 0] }
      assert.deepEqual(render(s).out, initial.out)
      s.hits[1].gesture.pitch = [0, 5, 2, -5]
      const held = render(s)
      assert.ok(
        held.dry.upper.some((x, i) => i >= held.events[1].start && Math.abs(x - initial.dry.upper[i]) > 0.05),
      )
      s.hits[0].gesture = { ...neutralGesture(), pitch: [3, 2, -3, 0] }
      const pitch = render(s)
      assert.deepEqual(pitch.dry.front, initial.dry.front)
      assert.deepEqual(pitch.dry.body, initial.dry.body)
      const next = pitch.events[2].start
      assert.deepEqual(pitch.out.subarray(next), initial.out.subarray(next))
      s.hits[1].gesture.pitch[0] = 8
      assert.throws(() => validate(s), /curve/)
    },
  )
}

test('The straight version removes pitch gestures without changing notes, articulation or sends', () => {
  const c = breakwater()
  const pair = compare(c, 'bends')
  assert.deepEqual(pair.b, c)
  assert.equal(pair.a.scenes[0].score.hits[7].gesture?.pitch, undefined)
  assert.equal(pair.a.scenes[0].score.hits[7].upperPitch, 2)
  for (const [i, row] of pair.a.scenes.entries()) {
    const original = structuredClone(c.scenes[i])
    for (const h of original.score.hits) if (h.gesture) delete h.gesture.pitch
    assert.deepEqual(row, original)
  }
})
