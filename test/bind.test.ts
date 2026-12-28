import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultVoice, synthesize, type Strike } from '../src/voice.ts'

const sr = 48000,
  beat = 12000
const stroke: Strike = {
  sampleRate: sr,
  frames: 2 * beat,
  beatFrames: beat,
  hz: 41.2,
  chordHz: [164.8, 196, 246.9],
  upperPitch: 7,
  seed: 91,
  gestures: [
    {
      start: beat,
      end: 2 * beat,
      repeats: 6,
      gesture: {
        resonance: [0.92, 0.13, 0.77, 0.28],
        grit: [0.3, 0.58, 0.91, 0.24],
        articulation: [0, 0.21, 0.93, 0.85],
      },
    },
  ],
}

function difference(x: Float32Array, y: Float32Array) {
  let energy = 0
  for (let i = 0; i < x.length; i++) energy += (x[i] - y[i]) ** 2
  return Math.sqrt(energy / x.length)
}

for (const color of ['zaag', 'krach'] as const) {
  const patch = {
    ...defaultVoice(color),
    tear: 0.93,
    fray: 0.85,
    strike: 0.72,
    throat: 0.51,
    focus: 0.63,
    impact: 0.75,
    shove: 0.84,
  }
  test(color + ' Bind reads absolute depths and leaves every unbound frame intact', () => {
    const dry = synthesize(patch, stroke)
    const strong = { ...patch, bind: 0.75 }
    const curve = new Float32Array(stroke.frames)
    assert.deepEqual(synthesize(strong, { ...stroke, bindCurve: curve }), dry)
    const wet = synthesize(strong, stroke)
    curve.fill(0.75, beat)
    const held = synthesize({ ...patch, bind: 0.35 }, { ...stroke, bindCurve: curve })
    assert.deepEqual(held.front, dry.front)
    assert.deepEqual(held.body, dry.body)
    assert.deepEqual(held.upper.subarray(0, beat), dry.upper.subarray(0, beat))
    assert.deepEqual(held.upper.subarray(beat), wet.upper.subarray(beat))
    assert.ok(difference(held.upper, dry.upper) > 0.01)
    assert.equal(Math.abs(wet.upper.at(-1)!), 0)
  })
  test(color + ' Bind follows the low cycle even with upper pitch follow disabled', () => {
    const fixed = { ...patch, follow: 0, routing: 'dry' as const }
    const higher = { ...stroke, hz: 61.74 }
    assert.deepEqual(synthesize(fixed, stroke).upper, synthesize(fixed, higher).upper)
    const on = { ...fixed, bind: 0.85 }
    const a = synthesize(on, stroke)
    const b = synthesize(on, higher)
    assert.ok(difference(a.upper, b.upper) > 0.025)
    assert.deepEqual(a, synthesize(on, stroke))
  })
  test(color + ' Formant preserves the strike, low, pitched top, grit, Fray and articulation', () => {
    const neutral = { ...patch, formant: 0 }
    const open = synthesize(patch, stroke)
    const flat = synthesize(neutral, stroke)
    assert.deepEqual(open.front, flat.front)
    assert.deepEqual(open.body, flat.body)
    assert.ok(difference(open.upper, flat.upper) > 0.01)
    assert.ok(difference(flat.upper, synthesize(neutral, { ...stroke, upperPitch: 0 }).upper) > 0.01)
    const noFray = synthesize({ ...neutral, fray: 0 }, stroke)
    const noFrayOpen = synthesize({ ...patch, fray: 0 }, stroke)
    const rasp = open.upper.map((x, i) => x - noFrayOpen.upper[i])
    const flatRasp = flat.upper.map((x, i) => x - noFray.upper[i])
    assert.ok(difference(rasp, flatRasp) < 1e-6)
    for (const key of ['resonance', 'grit', 'articulation'] as const) {
      const note = structuredClone(stroke)
      note.gestures![0].gesture[key].fill(0.5)
      const changed = synthesize({ ...neutral, fray: 0 }, note)
      if (key === 'resonance') assert.deepEqual(changed.upper, noFray.upper)
      else assert.ok(difference(changed.upper, noFray.upper) > 0.001)
    }
  })
}

test('Bind rejects misaligned automation and invalid controls', () => {
  const v = defaultVoice('zaag')
  assert.throws(() => synthesize(v, { ...stroke, bindCurve: new Float32Array(beat) }), /Bind/)
  for (const value of [-0.01, 1.01, NaN, Infinity]) {
    const bindCurve = new Float32Array(stroke.frames)
    bindCurve[beat] = value
    assert.throws(() => synthesize(v, { ...stroke, bindCurve }), /bind/)
    assert.throws(() => synthesize({ ...v, bind: value }, stroke), /bind/)
    assert.throws(() => synthesize({ ...v, formant: value }, stroke), /formant/)
  }
})
