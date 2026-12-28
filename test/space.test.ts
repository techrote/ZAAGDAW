import test from 'node:test'
import assert from 'node:assert/strict'
import { spread } from '../src/space.ts'
import { auxReturn } from '../src/upperFx.ts'
import { defaultVoice, synthesize } from '../src/voice.ts'

const power = (x: Float32Array) => x.reduce((n, v) => n + v * v, 0) / x.length
const peak = (x: Float32Array) => x.reduce((n, v) => Math.max(n, Math.abs(v)), 0)

for (const sr of [44100, 48000]) {
  test('A harmonised zaag spreads around the original mono at ' + sr + ' Hz', () => {
    const { upper, body, front } = synthesize(
      { ...defaultVoice('zaag'), tear: 0.83, fray: 0.82, bind: 0.6 },
      {
        sampleRate: sr,
        frames: sr,
        beatFrames: sr / 3,
        hz: 49,
        chordHz: [196, 233, 293],
        seed: 91,
      },
    )
    const fx = auxReturn(upper, sr, 0, { chorus: 0.39, harmony: 0.31, interval: 7, rate: 1.17 })
    const original = fx.slice()
    const side = spread(fx, sr, 0.9)
    assert.deepEqual(fx, original)
    assert.deepEqual(side, spread(fx, sr, 0.9))
    const ratio = power(side) / power(fx)
    assert.ok(ratio > 0.15 && ratio < 1.5)
    const cross = fx.reduce((r, v, i) => r + v * side[i], 0) / fx.length
    assert.ok(Math.abs(cross) < 0.05 * Math.sqrt(power(fx) * power(side)))
    const mid = upper.map((v, i) => 0.32 * (v + body[i] + front[i] + fx[i]))
    const left = mid.map((v, i) => v + 0.32 * side[i])
    const right = mid.map((v, i) => v - 0.32 * side[i])
    const residual = mid.map((v, i) => v - (left[i] + right[i]) / 2)
    assert.ok(peak(residual) < 1e-7)
    assert.ok(peak(spread(fx, sr, 0)) === 0)
    assert.deepEqual(
      spread(fx, sr, 0.45),
      side.map((x) => x * 0.5),
    )
  })

  test('The side rejects a sustained low and DC at ' + sr + ' Hz', () => {
    const low = Float32Array.from({ length: sr }, (_, i) => Math.sin((2 * Math.PI * 49 * i) / sr))
    const side = spread(low, sr, 1)
    assert.ok(power(side) < power(low) * 1e-5)
    assert.equal(peak(spread(low.fill(0.75), sr, 1)), 0)
  })
}

test('Hard gaps isolate events, including independent prints on the same sample clock', () => {
  const sr = 48000
  const hit = Float32Array.from(
    { length: sr / 4 },
    (_, i) => Math.sin(0.15 * i + 0.11) + 0.23 * Math.cos(0.356 * i),
  )
  const gap = 48
  const offset = hit.length + gap
  const clip = new Float32Array(2 * hit.length + 2 * gap)
  clip.set(hit)
  clip.set(hit, offset)
  const side = spread(clip, sr, 0.8)
  assert.equal(peak(side.subarray(hit.length, offset)), 0)
  assert.equal(peak(side.subarray(offset + hit.length)), 0)
  assert.deepEqual(side.subarray(0, hit.length), spread(hit, sr, 0.8))
  assert.deepEqual(side.subarray(offset, offset + hit.length), spread(hit, sr, 0.8, offset))
  assert.notDeepEqual(side.subarray(0, hit.length), side.subarray(offset, offset + hit.length))
})

test('Space validates the frame clock, width and signal', () => {
  const x = new Float32Array(12)
  for (const bad of [-0.1, 1.1, NaN, Infinity]) assert.throws(() => spread(x, 48000, bad), /width/)
  assert.throws(() => spread(x, 0, 0.5), /rate/)
  assert.throws(() => spread(x, 48000, 0.5, 0.1), /frame/)
  assert.throws(() => spread(x.fill(NaN), 48000, 0.5), /sample/)
})
