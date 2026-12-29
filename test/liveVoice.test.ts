import test from 'node:test'
import assert from 'node:assert/strict'
import { LiveVoice } from '../src/liveVoice.ts'
import { defaultVoice, type Voice } from '../src/voice.ts'
import { keys, type InkKey } from '../src/parameters.ts'

function rms(x: Float32Array) {
  let power = 0
  for (let j = 0; j < x.length; j++) power += x[j] * x[j]
  return Math.sqrt(power / x.length)
}
function diff(x: Float32Array, y: Float32Array) {
  let power = 0
  for (let j = 0; j < x.length; j++) power += (x[j] - y[j]) ** 2
  return Math.sqrt(power / x.length)
}
function fundamental(x: Float32Array, rate: number) {
  // Count rising crossings of the solo low tone after its transient.
  let first = 0,
    last = 0,
    n = 0
  for (let j = 1; j < x.length; j++)
    if (x[j] > 0 && x[j - 1] <= 0) {
      const crossing = j - x[j] / (x[j] - x[j - 1])
      if (!n) first = crossing
      last = crossing
      n++
    }
  return (rate * (n - 1)) / (last - first)
}
const rate = 48000
test('Live notes start within a quantum, follow velocity, and end in exact silence', () => {
  const play = (v: number) => {
    const keys = new LiveVoice(rate)
    const out = new Float32Array(128)
    keys.noteOn(29, v)
    keys.render(out)
    assert.ok(rms(out) > 0)
    keys.noteOff(29)
    const tail = new Float32Array(3000)
    keys.render(tail)
    assert.ok(rms(tail) > 0)
    assert.ok(tail.subarray(-200).every((x) => x === 0))
    assert.equal(keys.active, 0)
    return rms(out)
  }
  assert.ok(play(124) > 3 * play(24))
})
test('Timed upper cuts leave the low anchor intact. A held key continues until released.', () => {
  const key = new LiveVoice(rate, 1)
  key.levels(0, 0, 1)
  key.param('space', 1)
  key.noteOn(34, 112, 1, 0.75)
  const x = new Float32Array(rate / 4)
  key.render(x)
  assert.ok(rms(x.subarray(3000, 9400)) > rms(x.subarray(-300)) * 4)
  key.panic()
  key.noteOn(34, 112)
  key.render(x)
  key.render(x)
  assert.ok(rms(x.subarray(-3000)) > 0.015)
})
test('Shared upper send is pre-fader, with independent return trim', () => {
  const voice = new LiveVoice(rate, 1)
  voice.param('chorus', 0.64)
  voice.levels(0, 0, 0, 1)
  voice.noteOn(36, 112)
  const x = new Float32Array(8800)
  voice.render(x)
  assert.ok(rms(x) > 0.01)
  voice.levels(0, 0, 0, 0)
  voice.render(x)
  assert.ok(rms(x.subarray(-1000)) < 0.001)
})
test('Polyphonic unisons, independent release, retrigger, voice stealing and panic', () => {
  const keys = new LiveVoice(rate, 2)
  const x = new Float32Array(3000)
  keys.noteOn(34, 121, 1)
  keys.noteOn(34, 110, 2)
  keys.render(x)
  assert.equal(keys.active, 2)
  keys.noteOn(40, 127, 3)
  const old = x.at(-1)!
  keys.render(x)
  assert.ok(Math.abs(old - x[0]) < 0.015)
  keys.noteOff(1)
  keys.render(x)
  assert.equal(keys.active, 2)
  keys.noteOn(40, 0, 3)
  keys.render(x)
  assert.equal(keys.active, 1)
  keys.noteOn(32, 98, 2)
  assert.equal(keys.active, 1)
  keys.panic()
  keys.render(x)
  assert.equal(keys.active, 0)
  assert.ok(x.every((v) => v === 0))
})
test('MIDI bend changes fractional pitch. An upper pitch gesture leaves the low note intact.', () => {
  const keys = new LiveVoice(rate)
  keys.patch({ ...defaultVoice('zaag'), sweep: 0 }, 175)
  keys.levels(0, 1, 0)
  keys.noteOn(45.5, 117)
  const x = new Float32Array(12000)
  keys.render(x)
  const expected = 110 * 2 ** (0.5 / 12)
  assert.ok(Math.abs(fundamental(x.subarray(3600), rate) - expected) < 0.3)
  keys.transposeUpper(-12)
  keys.param('pitch', 1)
  keys.render(x)
  assert.ok(Math.abs(fundamental(x, rate) - expected) < 0.3)
  keys.bend(12)
  keys.render(x)
  assert.ok(Math.abs(fundamental(x.subarray(3600), rate) - expected * 2) < 0.3)
})
test('Per-channel controls are isolated. All 51 lanes change the live path with no note retrigger.', () => {
  const render = (key: InkKey, value: number) => {
    const keys = new LiveVoice(rate, 1)
    const continuous = key === 'surge' || key === 'weave'
    keys.patch(
      {
        ...defaultVoice('zaag'),
        ...(continuous ? { surge: 0.7, weave: 0.45, low: 'follow' as const } : {}),
        mass: 0.52,
        tear: 0.73,
        mix: 0.78,
        pump: 0.51,
        space: 0.57,
        throat: 0.25,
        flow: 0.37,
        pressure: 0.63,
      },
      160,
      { harmony: 0, interval: 7, rate: 1.6, chorus: 0.47 },
    )
    keys.noteOn(31.28, 113)
    const x = new Float32Array(8100)
    // Start moving while the front is still ringing for attack controls.
    const start = ['click', 'clickMs', 'smack', 'sweep', 'shove', 'strike', 'impact', 'punch'].includes(key)
      ? 48
      : 3600
    keys.render(x, 0, start)
    keys.param(key, value)
    keys.render(x, start, 6900)
    keys.noteOff(31.28)
    keys.render(x, 6900)
    return x
  }
  for (const key of keys) {
    const a = render(key, 0.03),
      b = render(key, 0.82)
    assert.ok(diff(a, b) > 1e-6, key)
  }
})
test('The same playing state is independent of callback size and score monitor control changes', () => {
  const q = { ...defaultVoice('krach'), surge: 0.71, weave: 0.68, low: 'follow' as const }
  const aux = { chorus: 0.4, harmony: 0.3, interval: 7, rate: 0.94 }
  const perform = (quantum: number) => {
    const voice = new LiveVoice(44100, 1)
    voice.patch(q, 180, aux)
    voice.noteOn(41, 100)
    const x = new Float32Array(12000).fill(NaN)
    function section(start: number, end: number) {
      for (let i = start; i < end; i += quantum) voice.render(x, i, Math.min(i + quantum, end))
    }
    section(0, 1420)
    voice.param('grain', 0.16)
    voice.param('drive', 0.91)
    voice.bend(-2)
    section(1420, 7422)
    voice.clearParam('grain')
    section(7422, 9001)
    voice.noteOff(41)
    section(9001, x.length)
    return x
  }
  const a = perform(128),
    b = perform(31)
  assert.ok(a.every(Number.isFinite))
  assert.deepEqual(a, b)
})
test('Independent keyboard and raw sequence engines. No hot patch can print nonfinite monitor samples.', () => {
  const x = new Float32Array(4096),
    y = new Float32Array(x.length)
  for (const color of ['zaag', 'krach'] as const) {
    for (const routing of ['dry', 'band', 'upper', 'joint'] as const) {
      const a = new LiveVoice(48000),
        b = new LiveVoice(48000)
      const voice: Voice = {
        ...defaultVoice(color),
        routing,
        tear: 1,
        drive: 1,
        fold: 1,
        mix: 1,
        bind: 1,
        coupling: 1,
      }
      for (const k of [a, b]) {
        k.patch(voice, 175)
        k.noteOn(29, 127)
      }
      a.render(x, 0, x.length, true)
      b.render(y)
      for (let j = 0; j < x.length; j++) assert.ok(Math.abs(y[j] - 0.88 * Math.tanh(0.47 * x[j])) < 1e-6)
      b.param('body', 0)
      b.param('upper', 0)
      b.render(y)
      a.render(x)
      assert.ok(rms(x) > rms(y) * 2)
      for (const pitch of [0, 34, 48, 69, 89, 127]) b.noteOn(pitch, 127)
      for (const key of keys) b.param(key, 1)
      b.render(y)
      assert.ok(y.every((z) => Number.isFinite(z) && Math.abs(z) < 0.881))
    }
  }
})
