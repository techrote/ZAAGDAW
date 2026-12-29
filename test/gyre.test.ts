import assert from 'node:assert/strict'
import test from 'node:test'
import { render, slice } from '../src/engine.ts'
import { gyre } from '../src/gyre.ts'
import { validate } from '../src/score.ts'

test('Gyre saves two distinct held motion phrases as editable Split and Grain lanes', () => {
  const s = gyre()
  assert.deepEqual(validate(JSON.parse(JSON.stringify(s))), gyre())
  assert.equal(s.clip, null)
  assert.equal(s.hits.length, 64)
  for (const key of ['split', 'grain'] as const) {
    const beats = s.hits.flatMap((h, i) => (h.lanes?.[key] ? [i] : []))
    assert.deepEqual(beats, [16, 17, 18, 19, 20, 21, 22, 23, 48, 49, 50, 51, 52, 53, 54, 55])
    const part = (from: number) => s.hits.slice(from, from + 8).flatMap((h) => h.lanes![key]!.points)
    assert.notDeepEqual(part(16), part(48))
    for (const from of [16, 48]) {
      const values = part(from)
      assert.equal(values.length, 8 * 64)
      assert.ok(Math.max(...values) - Math.min(...values) > 0.45)
    }
  }
})

test('Gyre holds a pedal under the answer, ducks to silence and lands back on beat 49', () => {
  const s = gyre()
  const r = render(s)
  const rms = (x: Float32Array) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length)
  assert.equal(r.out.length, 921600)
  assert.ok(r.peak > 0.45 && r.peak < 0.91)
  assert.equal(rms(r.stems.front), 0)
  assert.equal(rms(slice(r.out, s, 47, 48)), 0)
  assert.ok(rms(slice(r.out, s, 48, 49)) > 0.15)
  for (let i = 16; i < 24; i++) assert.ok(rms(slice(r.stems.body, s, i, i + 1)) > 0.6)
  // Erasing the motion should change the upper texture and leave the pedal.
  for (let i = 16; i < 24; i++) delete s.hits[i].lanes
  const plain = render(s)
  assert.deepEqual(plain.stems.body, r.stems.body)
  assert.notDeepEqual(slice(plain.stems.upper, s, 16, 24), slice(r.stems.upper, s, 16, 24))
})
