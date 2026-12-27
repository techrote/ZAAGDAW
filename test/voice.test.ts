import test from 'node:test'
import assert from 'node:assert/strict'
import { driveDelta, shape } from '../src/grind.ts'
import { defaultVoice, synthesize, type Voice, type Strike } from '../src/voice.ts'

const sr = 48000
const fixture = {
  sampleRate: sr,
  hz: 43.65,
  frames: 16000,
  beatFrames: 16000,
  seed: 45,
  chordHz: [220, 264, 328],
}
const v = defaultVoice('zaag')
const kick = (patch: Partial<Voice> = {}, p: Partial<Strike> = {}) =>
  synthesize({ ...v, ...patch }, { ...fixture, ...p })
const rms = (a: Float32Array) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length)
const diff = (a: Float32Array, b: Float32Array) => rms(a.map((x, i) => x - b[i]))
const peak = (a: Float32Array) => a.reduce((max, x) => Math.max(max, Math.abs(x)), 0)

test('a fixed-ms contour arrives early and keeps the same timing over a held beat', () => {
  const still = { routing: 'dry', mode: 'level', curveMs: 180, curve: [0.5, 0.5, 0.5, 0.5] } as const
  const compare = (n: number, time: number) => {
    const x = kick({ ...still, curve: [...still.curve] }, { frames: n })
    const y = kick({ ...still, curveMs: time, curve: [0.5, 0.5, 0.5, 1] }, { frames: n })
    assert.deepEqual(x.body, y.body)
    assert.deepEqual(x.front, y.front)
    return x.upper.findIndex((v, i) => v !== y.upper[i])
  }
  const arrival = compare(16000, 180)
  assert.ok(arrival >= 5760 && arrival < 5770)
  assert.equal(compare(32000, 180), arrival)
  assert.ok(compare(32000, 0) > 21000)
})

test('every hit is deterministic, bounded and tapered at both edges', () => {
  for (const color of ['zaag', 'krach'] as const) {
    const voice = defaultVoice(color)
    const a = kick(voice)
    assert.deepEqual(kick(voice), a)
    assert.ok(rms(a.body) > 0.35 && rms(a.upper) > 0.1)
    assert.ok(peak(a.front) > 0.6)
    assert.equal(peak(a.front.subarray(3200)), 0)
    assert.ok(rms(a.upper.subarray(0, 780)) < 0.01)
    assert.ok(rms(a.upper.subarray(12000, 14000)) > 0.03)
    for (const sampleRate of [44100, 48000]) {
      for (const [hz, seconds] of [
        [25, 0.045],
        [98, 0.333],
        [43.65, 2.5],
      ]) {
        const n = Math.round(seconds * sampleRate)
        const r = kick(voice, { sampleRate, hz, frames: n, beatFrames: sampleRate / 3 })
        for (const lane of Object.values(r)) {
          assert.equal(lane.length, n)
          assert.equal(Math.abs(lane[0]), 0)
          assert.equal(Math.abs(lane.at(-1)!), 0)
          assert.ok(peak(lane) < 2)
        }
      }
    }
  }
})

test('contour edits change the upper alone and start in the intended window', () => {
  for (const mode of ['weights', 'eq', 'retune', 'level'] as const) {
    const a = kick({ mode, curve: [0.5, 0.5, 0.5, 0.5] })
    const b = kick({ mode, curve: [0.5, 0.5, 0.5, 1] })
    assert.deepEqual(a.front, b.front)
    assert.deepEqual(a.body, b.body)
    assert.ok(diff(a.upper, b.upper) > 0.002)
    // Offline zero-phase filters have a small lookahead at the corner.
    assert.ok(diff(a.upper.subarray(0, 9600), b.upper.subarray(0, 9600)) < 1e-6)
  }
  assert.ok(diff(kick().body, kick({ mode: 'slide' }).body) > 0.2)
})

test('held body is independent of upper flutter, tuning and grit', () => {
  const flat = kick({ flutter: 0 })
  const pulse = kick({ flutter: 0.99, duty: 0.21, rate: 8 })
  assert.deepEqual(flat.body, pulse.body)
  assert.ok(rms(pulse.upper) < rms(flat.upper) * 0.82)
  const t = kick({ mode: 'retune' })
  const fresh = kick({ mode: 'retune' }, { chordHz: [190, 243, 301] })
  assert.ok(diff(t.upper, fresh.upper) > 0.01)
  assert.deepEqual(t.body, fresh.body)
  assert.deepEqual(t.front, fresh.front)
  assert.deepEqual(flat.body, kick({ grain: 0.1, tilt: 0.3, drive: 1, click: 0 }).body)
  const fixed = kick({ follow: 0 }, { hz: 48 })
  assert.deepEqual(fixed.upper, kick({ follow: 0 }, { hz: 60 }).upper)
})

test('level-only control scalars are applied after the nonlinear stage', () => {
  const flat = kick({ motion: 0 })
  const level = kick({ mode: 'level', curve: [0.75, 0.75, 0.75, 0.75] })
  const ratio = 1 + 0.91 * 0.25 * v.motion
  assert.deepEqual(
    level.upper,
    flat.upper.map((x) => x * ratio),
  )
  assert.deepEqual(level.body, flat.body)
})

test('a gesture is audible in both colours, and individual visible controls move their stems', () => {
  const a = kick()
  const k = kick(defaultVoice('krach'))
  assert.ok(diff(a.upper, k.upper) > 0.08)
  assert.ok(diff(k.upper, kick({ ...defaultVoice('krach'), motion: 0 }).upper) > 0.02)
  assert.ok(diff(a.front, kick({ click: 0 }).front) > 0.001)
  assert.ok(diff(a.front, kick({ clickMs: 22 }).front) > 0.001)
  for (const key of [
    'tear',
    'bloom',
    'tilt',
    'grain',
    'split',
    'whistle',
    'drive',
    'fold',
    'bias',
    'emphasis',
    'air',
    'phase',
    'duty',
    'mix',
  ] as const)
    assert.ok(diff(a.upper, kick({ [key]: 0.98 }).upper) > 0.0005, key)
  assert.ok(diff(a.upper, kick({ rate: 8 }).upper) > 0.0005)
})

test('dry and zero-mix paths null, joint writes only its difference to the FX stem', () => {
  const a = kick({ routing: 'dry' })
  for (const routing of ['upper', 'band', 'joint'] as const) {
    assert.deepEqual(a, kick({ routing, mix: 0, drive: 1, bias: 1, fold: 1, oversample: 8 }))
    const b = kick({ routing })
    assert.deepEqual(a.front, b.front)
    assert.deepEqual(a.body, b.body)
    if (routing === 'joint') {
      assert.deepEqual(a.upper, b.upper)
      assert.ok(rms(b.bus) > 0.01)
    } else {
      assert.equal(rms(b.bus), 0)
      assert.ok(diff(a.upper, b.upper) > 0.01)
    }
  }
})

test('band processing does not overwrite its source or saturate the low anchor', () => {
  const tone = Float32Array.from({ length: sr / 4 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 48 * i) / sr))
  const copy = tone.slice()
  const fx = driveDelta(tone, { ...v, routing: 'band' }, sr)
  assert.deepEqual(copy, tone)
  assert.ok(rms(fx.subarray(1000, -1000)) < rms(tone) * 1e-5)
})

test('offline waveshaper compensates FIR delay and reduces foldback on a high tone pair', () => {
  const impulse = new Float32Array(501)
  impulse[250] = 0.25
  for (const factor of [1, 2, 4, 8]) {
    const x = shape(impulse, v, factor)
    assert.equal(x.length, impulse.length)
    assert.equal(x.indexOf(Math.max(...x)), 250)
    assert.ok(x.every(Number.isFinite))
  }
  const pair = Float32Array.from(
    { length: 4096 },
    (_, i) => 0.15 * Math.sin((2 * Math.PI * 9137 * i) / sr) + 0.13 * Math.sin((2 * Math.PI * 11237 * i) / sr),
  )
  const ref = shape(pair, v, 16, 48)
  const error = (factor: number) => diff(shape(pair, v, factor).subarray(96, -96), ref.subarray(96, -96))
  assert.ok(error(2) < error(1) * 0.2)
  assert.ok(error(4) < error(2) * 0.4)
  assert.throws(() => shape(impulse, v, 3))
})

test('invalid contours and empty strikes are rejected', () => {
  assert.throws(() => kick({ curve: [0.1, 0.2, 0.3] }))
  assert.throws(() => kick({ curve: [0, 0, 1.1, 1] }))
  assert.throws(() => kick({}, { frames: 0 }))
  assert.throws(() => kick({ mode: 'retune' }, { chordHz: [220, 0, 333] }))
})
