import assert from 'node:assert/strict'
import test from 'node:test'
import { applyBacking, backingNames } from '../src/backing.ts'
import { encode, render, slice } from '../src/engine.ts'
import { create, resize, validate } from '../src/score.ts'
import { soloVoice } from '../src/voicePresets.ts'

const power = (x: Float32Array) => x.reduce((sum, v) => sum + v * v, 0) / x.length

test('switching backings preserves the solo take, timing, retuned upper, chord pins and kick routes', () => {
  const s = soloVoice('zaag')
  s.harmony.bass = 'inversion'
  s.harmony.regions[0].pin = [55, 58, 62]
  const before = structuredClone(s)
  const solo = render(s)
  const keep = s.routes.find((r) => r.detector === 'return')!
  for (const name of backingNames) {
    applyBacking(s, name)
    const after = structuredClone(s)
    applyBacking(s, name)
    assert.deepEqual(s, after)
    assert.deepEqual({ ...s, support: before.support, levels: before.levels, routes: before.routes }, before)
    assert.ok(s.routes.includes(keep))
    const r = render(s)
    assert.deepEqual(r.events, solo.events)
    assert.ok(r.out.every(Number.isFinite))
    assert.notDeepEqual(r.out, solo.out)
    for (const lane of ['front', 'body', 'upper', 'sample', 'bus'] as const) {
      assert.equal(s.levels[lane], before.levels[lane])
      assert.deepEqual(r.stems[lane], solo.stems[lane])
    }
    if (name === 'Offbeat pluck') {
      assert.equal(power(slice(r.stems.pluck, s, 0, 0.5)), 0)
      assert.ok(power(slice(r.stems.pluck, s, 0.5, 1)) > 0.001)
      assert.equal(power(r.stems.pad), 0)
    } else if (name === 'Brass calls') {
      assert.equal(power(slice(r.stems.pluck, s, 0, 7)), 0)
      assert.ok(power(slice(r.stems.pluck, s, 7, 8)) > 0.001)
      assert.equal(power(slice(r.stems.pluck, s, 8, 16)), 0)
    } else {
      const reduction = (from: number, to: number) =>
        power(slice(r.stems.pad, s, from, to)) / power(slice(r.dry.pad, s, from, to))
      assert.ok(reduction(1, 1.08) < 0.2)
      assert.ok(reduction(1.8, 1.95) > 0.5)
      assert.ok(power(slice(r.stems.pad, s, 15, 15.8)) > 0.0001)
      assert.equal(power(r.stems.pluck), 0)
    }
  }
})

test('brass falls back to sounding offbeats on a score with no reply cues', () => {
  const s = create(5)
  resize(s, 1)
  applyBacking(s, 'Brass calls')
  const r = render(s)
  assert.ok(power(r.stems.pluck) > 0.001)
  assert.equal(power(slice(r.stems.pluck, s, 0, 0.5)), 0)
})

test('a source kick makes room in a wash without changing the sample', () => {
  const s = create(5)
  resize(s, 1)
  const data = Float32Array.from({ length: 10000 }, (_, i) => Math.sin((Math.PI * 100 * i) / s.sr))
  s.clip = encode(data, s.sr, 'pulse')
  s.hits[2].source = 'sample'
  applyBacking(s, 'Breathing wash')
  const r = render(s)
  const key = s.routes.findIndex((r) => r.detector === 'sample' && r.target === 'pad')
  assert.ok(key >= 0)
  assert.ok(power(r.removed[key]) > 0)
  assert.deepEqual(r.stems.sample, r.dry.sample)
})

test('a full kick routing matrix stays intact and unknown names are atomic', () => {
  const s = create()
  s.routes = Array.from({ length: 8 }, () => ({ ...s.routes[3] }))
  const before = structuredClone(s)
  assert.throws(() => applyBacking(s, 'unknown'))
  assert.deepEqual(s, before)
  for (const name of backingNames) {
    applyBacking(s, name)
    validate(s)
    assert.deepEqual(s.routes, before.routes)
  }
})
