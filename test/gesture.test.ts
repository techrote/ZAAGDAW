import assert from 'node:assert/strict'
import test from 'node:test'
import { render, slice } from '../src/engine.ts'
import { neutralGesture, type Gesture } from '../src/gesture.ts'
import { create, hit, resize } from '../src/score.ts'
import { defaultVoice, synthesize } from '../src/voice.ts'

function energy(x: Float32Array) {
  return x.reduce((sum, v) => sum + v * v, 0) / x.length
}

for (const [sr, color] of [
  [44100, 'zaag'],
  [48000, 'krach'],
] as const) {
  const beat = Math.round(sr * 0.24)
  const p = { sampleRate: sr, frames: beat * 3, beatFrames: beat, hz: 43.65, chordHz: [], seed: 45 }
  const v = {
    ...defaultVoice(color),
    mass: 0.94,
    focus: 0.83,
    throat: 0.72,
    tear: 0.8,
    pump: 0.58,
    impact: 0.74,
  }
  const play = (gesture: Gesture, repeats = 3) =>
    synthesize(v, {
      ...p,
      gestures: [{ start: beat, end: beat * 2, gesture, repeats }],
    })

  test(color + ' neutral gestures are bit-identical and each control stays within its held beat', () => {
    const dry = synthesize(v, p)
    const neutral = neutralGesture()
    assert.deepEqual(play(neutral), dry)
    for (const control of ['resonance', 'grit', 'articulation'] as const) {
      const gesture = neutralGesture()
      gesture[control].splice(0, 4, 0, 0.9, 1, 0.1)
      const wet = play(gesture)
      assert.deepEqual(wet.front, dry.front)
      assert.deepEqual(wet.body, dry.body)
      assert.ok(wet.upper.every(Number.isFinite))
      assert.deepEqual(wet.upper.subarray(0, beat + 1), dry.upper.subarray(0, beat + 1))
      assert.deepEqual(wet.upper.subarray(beat * 2 - 1), dry.upper.subarray(beat * 2 - 1))
      const diff = wet.upper.subarray(beat, 2 * beat).map((x, i) => x - dry.upper[beat + i])
      assert.ok(energy(diff) > 0.001, control)
    }
    assert.deepEqual(neutral, neutralGesture())
  })

  test(color + ' shove adds a short pitched front without changing the first edge, body or grind', () => {
    const dry = synthesize(v, p)
    const wet = synthesize({ ...v, shove: 1 }, p)
    const a = Math.floor(sr * 0.015),
      b = Math.round(sr * 0.1)
    assert.deepEqual(wet.front.subarray(0, a), dry.front.subarray(0, a))
    assert.deepEqual(wet.front.subarray(b), dry.front.subarray(b))
    assert.deepEqual(wet.body, dry.body)
    assert.deepEqual(wet.upper, dry.upper)
    assert.ok(energy(wet.front.subarray(a, b)) > 0.04)
  })
}

test('articulation follows the chosen subdivision and changes texture during a level-matched bite', () => {
  const s = create(7)
  resize(s, 1)
  s.hits = [hit(0, 'turn'), hit(1, 'hold'), hit(2, 'hold'), hit(3, 'hold')]
  Object.assign(s.voice, { pump: 0, flutter: 0, bloom: 0, motion: 0 })
  const original = render(s).dry
  s.hits[1].gesture = { ...neutralGesture(), articulation: [1, 1, 1, 1] }
  s.hits[1].repeats = 4
  const edited = render(s).dry
  for (let i = 0; i < 4; i++) {
    const start = 1 + i / 4
    const open = slice(edited.upper, s, start + 0.02, start + 0.1)
    const shut = slice(edited.upper, s, start + 0.2, start + 0.24)
    assert.ok(energy(open) > 4 * energy(shut))
  }
  const bite = slice(edited.upper, s, 1.02, 1.04)
  const before = slice(original.upper, s, 1.02, 1.04)
  const gain = Math.sqrt(energy(bite) / energy(before))
  assert.ok(energy(bite.map((v, i) => v - gain * before[i])) > 0.001)
  s.hits[1].repeats = 2
  const two = render(s).dry
  assert.notDeepEqual(two.upper, edited.upper)
  assert.deepEqual(two.body, original.body)
  assert.deepEqual(two.front, original.front)
  s.hits[0].gesture = { ...neutralGesture(), resonance: [0.8, 0.3, 0.7, 1] }
  assert.deepEqual(slice(render(s).dry.upper, s, 1, 4), slice(two.upper, s, 1, 4))
})
