import test from 'node:test'
import assert from 'node:assert/strict'
import { create, hit, resize, validate } from '../src/score.ts'
import { render } from '../src/engine.ts'
import { dress, vowel } from '../src/kicks06.ts'
import { neutralGesture } from '../src/gesture.ts'

test('The two patches keep the same performance and expose independent editable vowels', () => {
  const s = create()
  const original = structuredClone(s)
  for (const color of ['zaag', 'krach'] as const) {
    dress(s, color)
    validate(s)
    assert.equal(s.voice.color, color)
    assert.deepEqual(s.hits, original.hits)
    assert.deepEqual(s.harmony, original.harmony)
    assert.deepEqual(s.support, original.support)
  }
  const a = vowel('answer')
  const b = vowel('answer')
  a.grit[0] = 1
  assert.deepEqual(vowel('answer'), b)
  assert.deepEqual(vowel('fracture', 0), neutralGesture())
})

test('Krach subdivisions excite the joint return over the same uninterrupted dry low', () => {
  const s = create(5)
  resize(s, 1)
  s.harmony.root = 31
  s.bpm = 168
  dress(s, 'krach')
  s.hits = [hit(0, 'turn'), hit(1, 'hold'), hit(2, 'hold'), hit(3, 'hold')]
  s.hits[2].gesture = vowel('fracture')
  s.hits[2].repeats = 2
  const slow = render(s).dry
  s.hits[2].repeats = 6
  const fast = render(s).dry
  assert.deepEqual(fast.body, slow.body)
  assert.deepEqual(fast.front, slow.front)
  assert.ok(fast.front.subarray(s.sr).every((x) => x === 0))
  for (const lane of ['upper', 'bus'] as const)
    assert.ok(fast[lane].some((x, i) => Math.abs(x - slow[lane][i]) > 0.01))
})
