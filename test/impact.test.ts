import assert from 'node:assert/strict'
import test from 'node:test'
import { impact } from '../src/impact.ts'
import { defaultVoice, synthesize } from '../src/voice.ts'

const power = (x: Float32Array) => x.reduce((sum, v) => sum + v * v, 0) / x.length
const sum = (x: Float32Array) => x.reduce((sum, v) => sum + v, 0)

for (const sr of [44100, 48000]) {
  test('striker character and duration at ' + sr + ' Hz', () => {
    const frame = (ms: number) => Math.round((sr * ms) / 1000)
    const crack = new Float32Array(frame(80))
    const knock = new Float32Array(frame(80))
    impact(crack, sr, 'zaag', 1)
    impact(knock, sr, 'krach', 1)
    for (const x of [crack, knock]) {
      assert.ok(x.every((v) => Number.isFinite(v) && Math.abs(v) < 1.5))
      assert.ok(Math.abs(sum(x)) < 0.00001)
      assert.ok(power(x.subarray(0, frame(3))) > 0.3)
    }
    // Three crack contacts have much faster edges than the membrane strike.
    const edgePower = (x: Float32Array) => power(x.subarray(0, frame(12)).map((v, i) => v - (x[i - 1] ?? 0)))
    assert.ok(edgePower(crack) > 15 * edgePower(knock))
    assert.ok(power(crack.subarray(frame(8), frame(11))) > 0.1)
    assert.equal(power(crack.subarray(frame(17))), 0)
    assert.ok(power(knock.subarray(frame(19), frame(32))) > 0.02)
    assert.equal(power(knock.subarray(frame(45))), 0)
  })
}

for (const color of ['zaag', 'krach'] as const) {
  test(color + ' impact bypasses exactly and morphs reproducibly on an existing front', () => {
    const sr = 48000
    const strike = {
      sampleRate: sr,
      frames: 6000,
      beatFrames: 16000,
      hz: 43.65,
      chordHz: [],
      seed: 45,
    }
    const dry = synthesize(defaultVoice(color), strike)
    const { front } = dry
    const full = front.slice()
    impact(full, sr, color, 0)
    assert.deepEqual(full, front)
    impact(full, sr, color, 1)
    const wet = synthesize({ ...defaultVoice(color), impact: 1 }, strike)
    assert.deepEqual(wet.front, full)
    for (const lane of ['body', 'upper', 'bus'] as const) assert.deepEqual(wet[lane], dry[lane])
    assert.notDeepEqual(front, full)
    assert.ok(Math.abs(sum(full) - sum(front)) < 0.00001)
    const half = front.slice()
    impact(half, sr, color, 0.5)
    assert.ok(half.every((v, i) => Math.abs(v - (front[i] + full[i]) / 2) < 2e-7))
    const end = color === 'zaag' ? 816 : 2160
    assert.deepEqual(full.subarray(end - 1), front.subarray(end - 1))
    for (const n of [0, 1, 2, 3, 240]) {
      const short = front.slice(0, n)
      impact(short, sr, color, 1)
      assert.ok(short.every(Number.isFinite))
      if (n) {
        assert.equal(short[0], front[0])
        assert.equal(short[n - 1], front[n - 1])
      }
    }
  })
}
