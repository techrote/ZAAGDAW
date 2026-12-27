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
