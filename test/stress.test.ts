import test from 'node:test'
import assert from 'node:assert/strict'
import { renderChain, validateChain } from '../src/chain.ts'
import { measure } from '../src/meter.ts'
import { create, validate } from '../src/score.ts'
import { applyPatch, patchNames, stressDemo } from '../src/stress.ts'

test('every patch changes only the voice and selected gesture, without sharing editable arrays', () => {
  assert.equal(new Set(patchNames).size, 5)
  const voices = new Set()
  for (const name of patchNames) {
    const s = create(7)
    s.voice.oversample = 8
    s.hits[2].source = 'zaag'
    const expected = structuredClone(s)
    applyPatch(s, name, 1)
    assert.equal(s.hits[1].action, 'hold')
    assert.equal(s.voice.oversample, 8)
    assert.ok(s.hits[1].gesture)
    voices.add(JSON.stringify(s.voice))
    expected.voice = structuredClone(s.voice)
    expected.hits[1].gesture = structuredClone(s.hits[1].gesture)
    assert.deepEqual(validate(s), expected)
    s.voice.curve.fill(0)
    s.hits[1].gesture.grit.fill(0)
    applyPatch(s, name, 1)
    assert.deepEqual(s, expected)
  }
  assert.equal(voices.size, 5)
})

test('an invalid preset or position leaves the session intact', () => {
  const s = create()
  assert.throws(() => applyPatch(s, 'missing', 0))
  assert.throws(() => applyPatch(s, patchNames[0], s.hits.length))
  assert.deepEqual(s, create())
})

test('Pressure Test prints twelve bars with a free carry, a protected return and headroom', () => {
  const song = stressDemo()
  assert.deepEqual(validateChain(JSON.parse(JSON.stringify(song))), song)
  const scores = song.scenes.map((e) => e.score)
  assert.deepEqual(
    scores.slice(0, 5).map((s) => s.name),
    patchNames,
  )
  assert.deepEqual(
    scores[2].hits.slice(0, 4).map((h) => h.repeats),
    [2, 3, 4, 6],
  )
  assert.equal(song.scenes[1].transition, 'carry')
  assert.equal(scores[2].hits[0].pinAttack, false)
  assert.equal(song.scenes[4].transition, 'carry')
  assert.equal(scores[5].hits[0].pinAttack, true)
  const { out, sr, starts } = renderChain(song)
  assert.equal(out.length, 16 * sr)
  const { lufs, truePeakDb } = measure(out, sr)
  assert.ok(lufs > -21 && truePeakDb < -1)
  // The pinned ending quotes the first bar, despite arriving after a drag.
  const bar = starts[1] / 2
  assert.deepEqual(out.subarray(0, bar), out.subarray(starts[5], starts[5] + bar))
  scores[5].voice.curve.fill(0)
  assert.deepEqual(scores[0], stressDemo().scenes[0].score)
})
