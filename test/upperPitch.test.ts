import assert from 'node:assert/strict'
import test from 'node:test'
import { render, slice } from '../src/engine.ts'
import { create, resize, validate, type Score } from '../src/score.ts'

for (const mode of ['weights', 'retune'] as const) {
  test(mode + ' shifts only the edited upper while preserving the whole-kick bend', () => {
    const s = create(6)
    resize(s, 1)
    s.voice.mode = mode
    s.hits[1].bend = 3
    const original = render(s).dry
    for (const semitones of [-12, 7]) {
      s.hits[1].upperPitch = semitones
      const edited = render(s).dry
      assert.deepEqual(edited.front, original.front)
      assert.deepEqual(edited.body, original.body)
      assert.notDeepEqual(slice(edited.upper, s, 1, 2), slice(original.upper, s, 1, 2))
      assert.deepEqual(slice(edited.upper, s, 0, 1), slice(original.upper, s, 0, 1))
      assert.deepEqual(slice(edited.upper, s, 2, 4), slice(original.upper, s, 2, 4))
    }
    s.hits[1].upperPitch = 0
    assert.deepEqual(render(s).dry.upper, original.upper)
  })
}

test('a 0.2 score without impact and upper pitch renders unchanged', () => {
  const current = create(6)
  const saved = JSON.stringify(current, (key, value) =>
    key === 'upperPitch' || key === 'impact' ? undefined : value,
  )
  const old: Score = JSON.parse(saved)
  assert.deepEqual(render(old).out, render(current).out)
  assert.deepEqual(old, current)
})

test('upper pitch accepts both octave boundaries and rejects invalid offsets', () => {
  const s = create()
  for (const value of [-12, 12]) {
    s.hits[0].upperPitch = value
    validate(s)
  }
  for (const value of [-12.01, 12.01, NaN, Infinity]) {
    s.hits[0].upperPitch = value
    assert.throws(() => validate(s))
  }
})
