import assert from 'node:assert/strict'
import test from 'node:test'
import { renderChain, type Chain } from '../src/chain.ts'
import { measure } from '../src/meter.ts'
import { create, resize } from '../src/score.ts'
import { songGains } from '../src/songAB.ts'

const sr = 48000
const tone = Float32Array.from({ length: sr }, (_, i) => 0.2 * Math.sin((2 * Math.PI * 900 * i) / sr))
const after = (x: Float32Array, gain: number) =>
  measure(
    x.map((v) => v * gain),
    sr,
  )

test('whole-chain A/B measures both scenes, keeps quieter print at unity and never edits PCM', () => {
  const score = create(5)
  resize(score, 1)
  score.master = -14
  const chain: Chain = {
    version: 'zaagdaw/chain-1',
    name: 'Two passes',
    scenes: [
      { score, repeat: 1, transition: 'cut' },
      { score: structuredClone(score), repeat: 1, transition: 'cut' },
    ],
  }
  const a = renderChain(chain).out
  chain.scenes[1].score.master = -24
  const b = renderChain(chain).out
  const original = [a.slice(), b.slice()]
  const [ga, gb] = songGains(a, b, sr)
  assert.ok(ga > 0 && ga < 1)
  assert.equal(gb, 1)
  assert.ok(Math.abs(after(a, ga).lufs - after(b, gb).lufs) < 0.001)
  assert.deepEqual(songGains(b, a, sr), [gb, ga])
  assert.deepEqual([a, b], original)
})

test('a short intersample over lowers both sides while retaining matched loudness', () => {
  const x = new Float32Array(sr)
  for (let i = 0; i < 64; i++) x[i] = i % 4 < 2 ? 0.85 : -0.85
  assert.ok(measure(x, sr).peakDb < -1 && measure(x, sr).truePeakDb > 0)
  const [a, b] = songGains(x, tone, sr)
  assert.ok(a < 1 && b < 1)
  const left = after(x, a)
  const right = after(tone, b)
  assert.ok(Math.abs(left.truePeakDb + 1) < 0.0001)
  assert.ok(right.truePeakDb < -1)
  assert.ok(Math.abs(left.lufs - right.lufs) < 0.001)
})

test('gated silence does not mute the audible side or defeat peak protection', () => {
  const silence = new Float32Array(sr)
  assert.deepEqual(songGains(silence, silence, sr), [1, 1])
  assert.deepEqual(songGains(silence, tone, sr), [1, 1])
  const hot = tone.map((x) => x * 7)
  const [a, b] = songGains(hot, silence, sr)
  assert.equal(b, 1)
  assert.ok(Math.abs(after(hot, a).truePeakDb + 1) < 0.0001)
})

test('reject unequal timelines and corrupt meter input', () => {
  assert.throws(() => songGains(tone, tone.subarray(1), sr), /frame counts/)
  assert.throws(() => songGains(tone, tone, 0), /sample rate/)
  const broken = tone.slice()
  broken[1] = NaN
  assert.throws(() => songGains(tone, broken, sr), /Non-finite/)
})

test('the meter sums both speaker powers before applying the absolute gate', () => {
  const empty = new Float32Array(sr)
  const mono = measure(tone, sr)
  const stereo = measure(tone, sr, empty)
  assert.ok(Math.abs(stereo.lufs - mono.lufs - 10 * Math.log10(2)) < 1e-10)
  assert.deepEqual(measure(empty, sr, tone), stereo)
  // Both speakers separately miss the gate but together clear it.
  const quiet = tone.map((x) => x * 0.002)
  assert.equal(measure(quiet, sr).lufs, -120)
  const level = measure(quiet, sr, empty).lufs
  assert.ok(level > -70 && level < -67)
  assert.deepEqual(songGains(quiet, quiet, sr, undefined, empty), [1, 1])
})

test('asymmetric stereo retains the higher speaker peak and protects intersample overs on either side', () => {
  const over = new Float32Array(sr)
  for (let i = 0; i < 64; i++) over[i] = i % 4 < 2 ? 0.85 : -0.85
  const mid = over.map((x) => x / 2)
  const ref = measure(over, sr)
  for (const side of [mid, mid.map((x) => -x)]) {
    assert.deepEqual(measure(mid, sr, side), ref)
    const [a, b] = songGains(mid, tone, sr, side)
    const left = measure(
      mid.map((x) => x * a),
      sr,
      side.map((x) => x * a),
    )
    const right = measure(
      tone.map((x) => x * b),
      sr,
      new Float32Array(sr),
    )
    assert.ok(Math.abs(left.truePeakDb + 1) < 1e-4)
    assert.ok(Math.abs(left.lufs - right.lufs) < 1e-4)
  }
})

test('mono and dual mono match at unity while real side energy changes the monitor gain', () => {
  const zero = new Float32Array(sr)
  assert.deepEqual(songGains(tone, tone, sr, zero), [1, 1])
  const gains = songGains(tone, tone, sr, undefined, tone)
  assert.equal(gains[0], 1)
  assert.ok(Math.abs(gains[1] - Math.SQRT1_2) < 1e-10)
  assert.deepEqual(songGains(tone, tone, sr, tone, zero), [gains[1], 1])
  assert.throws(() => songGains(tone, tone, sr, tone.subarray(1)), /frame counts/)
  zero[sr - 1] = Infinity
  assert.throws(() => measure(tone, sr, zero), /Non-finite/)
})
