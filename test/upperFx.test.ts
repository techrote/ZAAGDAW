import assert from 'node:assert/strict'
import test from 'node:test'
import { auxReturn, defaultAux } from '../src/upperFx.ts'
import { frame, render, ticks } from '../src/engine.ts'
import { create, hit, lanes, resize, validate } from '../src/score.ts'

// Measure over many read-head resets after the attack and before the fade.
function frequency(x: Float32Array, sr: number) {
  const up: number[] = []
  for (let i = Math.round(0.08 * sr); i < x.length - 0.01 * sr; i++)
    if (x[i - 1] < 0 && x[i] >= 0) up.push(i - x[i] / (x[i] - x[i - 1]))
  assert.ok(up.length > 30)
  return ((up.length - 1) * sr) / (up.at(-1)! - up[0])
}

for (const sr of [44100, 48000] as const) {
  test('aux octaves and fifths retain their tuning at ' + sr + ' Hz', () => {
    for (const hz of [440, 733]) {
      const x = Float32Array.from({ length: 0.4 * sr }, (_, i) => 0.25 * Math.sin((2 * Math.PI * hz * i) / sr))
      const source = x.slice()
      assert.ok(auxReturn(x, sr, 0, defaultAux()).every((v) => v === 0))
      for (const interval of [12, 7, -12, -7]) {
        const y = auxReturn(x, sr, 0, { ...defaultAux(), interval, harmony: 1 })
        const actual = frequency(y, sr)
        const cents = 1200 * Math.log2(actual / hz) - 100 * interval
        assert.ok(Math.abs(cents) < 12, hz + ' Hz shifted by ' + interval + ' was off by ' + cents + ' cents')
      }
      assert.deepEqual(x, source)
    }
  })

  test('aux keeps the dry score, delayed pin and silent gap intact at ' + sr + ' Hz', () => {
    const s = create(5)
    resize(s, 1)
    s.sr = sr
    s.bpm = 193
    s.hits = [hit(0, 'drag'), { ...hit(1), pinAttack: true, offset: 12 }, hit(2, 'rest'), hit(3, 'rest')]
    const dry = render(s)
    Object.assign(s.aux, { chorus: 0.47, harmony: 0.58 })
    const wet = render(s)
    const pin = frame(ticks + 12, sr, s.bpm)
    const gap = frame(2 * ticks, sr, s.bpm)
    assert.ok(wet.dry.aux.subarray(pin, gap).some((x) => Math.abs(x) > 0.01))
    assert.ok(wet.dry.aux.subarray(gap).every((x) => x === 0))
    for (const lane of lanes) if (lane !== 'aux') assert.deepEqual(wet.dry[lane], dry.dry[lane])
    s.levels.aux = 0
    assert.deepEqual(render(s).out, dry.out)
    s.hits[0].action = 'rest'
    assert.deepEqual(render(s).dry.aux.subarray(pin), wet.dry.aux.subarray(pin))
  })
}

test('old scores reopen with a silent return at unity and reject unsupported intervals', () => {
  const old = create()
  Reflect.deleteProperty(old, 'aux')
  Reflect.deleteProperty(old.levels, 'aux')
  assert.deepEqual(validate(old), create())
  old.aux.interval = 13
  assert.throws(() => validate(old), /interval/)
})
