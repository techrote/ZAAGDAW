import assert from 'node:assert/strict'
import test from 'node:test'
import { airTrack } from '../src/air.ts'
import { measure } from '../src/meter.ts'

for (const sr of [44100, 48000]) {
  for (const color of ['zaag', 'krach'] as const) {
    test(color + ' air stays on the phrase clock, leaves room for the bass and ends cleanly at ' + sr, () => {
      const bpm = 192,
        tick = (k: number) => Math.round((k * sr * 60) / (bpm * 8))
      const y = airTrack(sr, tick(128), bpm, 54, 1, color)
      assert.equal(
        y.findIndex((x) => x !== 0),
        tick(4) + 1,
      )
      assert.ok(y.subarray(tick(120)).every((x) => x === 0))
      assert.ok(y[tick(118) - 1] === 0)
      assert.ok(y.slice(tick(118), tick(120)).some((x) => x !== 0))
      const { lufs, truePeakDb } = measure(y, sr)
      assert.ok(lufs > -20 && lufs < -16)
      assert.ok(truePeakDb < 1)
      const c = 1 - Math.exp((-2 * Math.PI * 1000) / sr)
      let power = 0,
        bass = 0,
        low = 0
      for (const sample of y) {
        low += c * (sample - low)
        bass += low * low
        power += sample * sample
      }
      assert.ok(bass < power * 0.04)
    })
  }
}

test('Air level scales the same performance, including short renders', () => {
  const render = (amount: number, seed = 121) => airTrack(48000, 39481, 164, seed, amount, 'krach')
  const y = render(1),
    render2 = render(1, 122)
  assert.deepEqual(y, render(1))
  assert.deepEqual(
    render(0.5),
    y.map((x) => x * 0.5),
  )
  assert.ok(y.some((x, i) => x !== render2[i]))
  assert.ok(y.at(-1) === 0)
  assert.ok(render(0).every((x) => x === 0))
  assert.throws(() => render(Number.NaN), RangeError)
})
