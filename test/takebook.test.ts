import test from 'node:test'
import assert from 'node:assert/strict'
import type { Chain } from '../src/chain.ts'
import { create, resize } from '../src/score.ts'
import {
  beatAt,
  comparisonRanges,
  frameAtBeat,
  sameGrid,
  validateTakebook,
  type Takebook,
} from '../src/takebook.ts'

function entry(bars: number, bpm: number, repeat: number): Chain['scenes'][number] {
  const score = create(5)
  resize(score, bars)
  score.sr = 44100
  score.bpm = bpm
  return { score, repeat, transition: 'cut' }
}

function session(): Takebook {
  const a: Chain = {
    version: 'zaagdaw/chain-1',
    name: 'Test',
    scenes: [entry(2, 169, 3), entry(1, 193, 2), entry(4, 171, 1)],
  }
  return {
    version: 'zaagdaw/takes-1',
    a,
    b: structuredClone(a),
    selected: 1,
    favourite: null,
    beat: 47,
    reason: '',
    objection: '',
  }
}

test('Takebook keeps each snapshot and the listener decision independent of the live project', () => {
  const source = session()
  source.b = source.a
  source.favourite = 0
  source.reason = 'The return clears the held rasp.'
  source.objection = 'The little roll disappears.'
  const book = validateTakebook(source)
  assert.deepEqual(validateTakebook(JSON.parse(JSON.stringify(book))), source)
  const h = book.a.scenes[0].score.hits[0]
  h.velocity = 0.2
  assert.notEqual(h.velocity, source.a.scenes[0].score.hits[0].velocity)
  assert.notEqual(h.velocity, book.b.scenes[0].score.hits[0].velocity)
})

test('The same musical grid allows changes to voices, notes, transitions and names', () => {
  const book = session()
  const row = book.b.scenes[0]
  row.score.name = 'Alternate'
  row.score.hits[0].offset = 8
  row.score.voice.tear = 0.13
  row.transition = 'carry'
  assert.ok(sameGrid(book.a, book.b))
  assert.deepEqual(validateTakebook(book), book)
  for (const alter of [
    (b: Chain) => b.scenes.pop(),
    (b: Chain) => b.scenes[1].score.bpm++,
    (b: Chain) => b.scenes.forEach((s) => (s.score.sr = 48000)),
    (b: Chain) => b.scenes[2].repeat++,
    (b: Chain) => resize(b.scenes[1].score, 2),
  ]) {
    const b = structuredClone(book.b)
    alter(b)
    assert.equal(sameGrid(book.a, b), false)
    assert.throws(() => validateTakebook({ ...book, b }), /Match scene/)
  }
})

test('Invalid snapshots, fields and decisions are rejected on load', () => {
  const book = session()
  for (const bad of [
    null,
    [],
    { ...book, extra: true },
    { ...book, version: 'other' },
    { ...book, a: {} },
    { ...book, b: null },
    { ...book, selected: -1 },
    { ...book, favourite: false },
    { ...book, beat: 48 },
    { ...book, beat: -1 },
    { ...book, beat: 0.5 },
    { ...book, reason: 7 },
    { ...book, objection: 'x'.repeat(501) },
  ]) {
    assert.throws(() => validateTakebook(bad))
  }
  assert.equal(validateTakebook({ ...book, beat: 0, reason: 'x'.repeat(500) }).beat, 0)
})

test('Scene and join ranges follow each rounded repetition on both sides of tempo changes', () => {
  const { a } = session()
  const span = (beats: number, bpm: number) => Math.round((44100 * 60 * beats) / bpm)
  const p = span(8, 169),
    q = span(4, 193),
    r = span(16, 171)
  const s = 3 * p,
    t = s + 2 * q,
    end = t + r
  assert.deepEqual(
    comparisonRanges(a).map(({ start, end }) => [start, end]),
    [
      [0, end],
      [0, s],
      [s, t],
      [t, end],
      [2 * p, t],
      [s, t + span(8, 171)],
    ],
  )
  for (let i = 0; i < 48; i++) {
    const frame = frameAtBeat(a, i)
    assert.equal(beatAt(a, frame), i)
    assert.equal(beatAt(a, frame - 0.01), Math.max(0, i - 1))
  }
  assert.equal(frameAtBeat(a, 10), p + span(2, 169))
  assert.equal(frameAtBeat(a, 31), s + q + span(3, 193))
  assert.equal(frameAtBeat(a, -1), 0)
  assert.equal(frameAtBeat(a, 48), t + span(15, 171))
  assert.equal(beatAt(a, end), 47)
})

test('A short join or a single scene never duplicates the full-song loop', () => {
  const { a } = session()
  a.scenes = [entry(1, 182, 1)]
  assert.equal(comparisonRanges(a).length, 1)
  a.scenes.push(entry(1, 182, 1))
  assert.equal(comparisonRanges(a).length, 3)
})
