import assert from 'node:assert/strict'
import test from 'node:test'
import { validateChain } from '../src/chain.ts'
import { frame, render, ticks } from '../src/engine.ts'
import { songs04 } from '../src/legacySongs.ts'
import { tide05 } from '../src/tide05.ts'

const previous = () => songs04()[1]
const time = (beat: number) => frame(beat * ticks, 48000, 166)

test('Low Tide 05 preserves the five scene clocks, the editable source and the first bar of the reprise', () => {
  const old = previous(),
    before = structuredClone(old)
  const c = tide05(old)
  assert.deepEqual(old, before)
  assert.deepEqual(validateChain(JSON.parse(JSON.stringify(c))), c)
  const timing = (song: typeof c) =>
    song.scenes.map(({ repeat, score }) => [repeat, score.sr, score.bpm, score.hits.length])
  assert.deepEqual(timing(c), timing(before))
  assert.equal(c.scenes.length, 5)
  const scores = c.scenes.map((e) => e.score)
  assert.ok(scores.every((s) => s.bpm === 166 && s.revision === 5))
  assert.deepEqual(scores[0].hits.slice(0, 4), scores[4].hits.slice(0, 4))
  scores[0].hits[0].gesture!.grit[0] = 1
  scores[0].support.motif.fill(0)
  assert.deepEqual(old, before)
  assert.notDeepEqual(scores[0].hits[0].gesture, scores[4].hits[0].gesture)
})

test('bar ten accelerates the edge through a single held body', () => {
  const under = tide05(previous()).scenes[2].score
  const control = structuredClone(under)
  const from = time(4),
    to = time(8)
  for (let i = 4; i < 8; i++) control.hits[i].gesture = null
  const live = render(under).dry,
    flat = render(control).dry
  assert.equal(under.voice.pulseRatio, 0.5)
  assert.deepEqual(
    under.hits.slice(4, 7).map((h) => h.repeats),
    [2, 3, 6],
  )
  assert.ok(live.body.every((v, i) => v === flat.body[i]))
  assert.ok(live.front.subarray(from, to).every((v) => v === 0))
  for (const beat of [4, 5, 6, 7]) {
    const at = time(beat)
    assert.ok(live.body.subarray(at, time(beat + 1)).some((x) => Math.abs(x) > 0.25))
    assert.ok(live.upper.subarray(at, time(beat + 1)).some((x, j) => Math.abs(x - flat.upper[at + j]) > 0.02))
  }
})

test('the false arrival quotes the opening one beat late and fractures at the next bar line', () => {
  const [anchor, , , snap, home] = tide05(previous()).scenes.map((e) => e.score)
  const original = render(anchor).dry,
    fake = render(snap).dry
  const expected = time(8),
    late = time(9)
  assert.ok(fake.body.subarray(expected, late).every((v) => v === 0))
  assert.ok(fake.front.subarray(expected, late).every((v) => v === 0))
  assert.ok(fake.upper.subarray(expected, late).some((v) => Math.abs(v) > 0.01))
  assert.ok(snap.hits[9].pinAttack && home.hits[0].pinAttack)
  assert.ok(original.front.subarray(0, time(1)).every((v, i) => Math.abs(v - fake.front[late + i]) < 1e-5))
  assert.ok(fake.body.subarray(late, time(12)).some((v) => Math.abs(v) > 0.25))
  assert.equal(snap.hits[12].action, 'hold')
  assert.equal(snap.hits[12].repeats, 6)
  assert.ok(fake.body.subarray(time(13)).every((v) => v === 0))
  assert.ok(fake.upper.subarray(time(15)).every((v) => v === 0))
})
