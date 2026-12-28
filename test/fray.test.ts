import test from 'node:test'
import assert from 'node:assert/strict'
import { render } from '../src/engine.ts'
import { create, hit, resize } from '../src/score.ts'
import { synthesize } from '../src/voice.ts'
import { dress, vowel } from '../src/kicks06.ts'

function rms(x: Float32Array) {
  return Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length)
}

for (const color of ['zaag', 'krach'] as const) {
  test(color + ' fray follows upper pitch and leaves the bass, front and release intact', () => {
    const s = create(5)
    dress(s, color)
    const beat = 16000
    const note = {
      seed: 56,
      sampleRate: 48000,
      frames: 2 * beat,
      beatFrames: beat,
      chordHz: [196, 233, 293],
      hz: 49,
      gestures: [{ start: beat, end: 2 * beat, repeats: 6, gesture: vowel('fracture') }],
    }
    const voice = { ...s.voice, fray: 0.8 }
    const base = synthesize(s.voice, note)
    const next = synthesize(voice, note)
    const dupe = synthesize(voice, note)
    assert.deepEqual(next.upper, dupe.upper)
    assert.deepEqual(next.body, base.body)
    assert.deepEqual(next.front, base.front)
    assert.deepEqual(next.upper.subarray(0, 240), base.upper.subarray(0, 240))
    assert.equal(Math.abs(next.upper.at(-1)!), 0)
    const extra = next.upper.map((v, i) => v - base.upper[i])
    assert.ok(rms(extra.subarray(beat)) > 0.018)
    const rise = { ...note, upperPitch: 7 }
    const high = synthesize(voice, rise)
    const dryHigh = synthesize(s.voice, rise)
    const diff = extra.map((v, i) => v - (high.upper[i] - dryHigh.upper[i]))
    assert.ok(rms(diff) > 0.025)
    assert.deepEqual(high.body, base.body)
    const extreme = synthesize({ ...voice, fray: 1 }, { ...note, sampleRate: 44100, upperPitch: 12, hz: 174 })
    assert.ok(extreme.upper.every((v) => Number.isFinite(v)))
  })
}

test('The parallel rasp ends with the held note and respects tail cuts', () => {
  const s = create(5)
  resize(s, 1)
  dress(s, 'krach')
  s.voice.fray = 1
  s.bpm = 180
  s.hits = [hit(0, 'turn'), hit(1, 'hold'), hit(2, 'rest'), hit(3, 'cut')]
  s.hits[1].gesture = vowel('fracture')
  const r = render(s)
  assert.ok(r.dry.upper.subarray(16000, 32000).some((v) => Math.abs(v) > 0.05))
  assert.ok(r.out.subarray(32000, 48000).every((v) => v === 0))
  // The joint return's existing high-pass settles after a cut. The exciter
  // itself must stop with the dry lane and the mix must settle below −60 dB.
  assert.ok(r.dry.upper.subarray(54720).every((v) => v === 0))
  assert.ok(r.out.subarray(56000).every((v) => Math.abs(v) < 0.001))
})
