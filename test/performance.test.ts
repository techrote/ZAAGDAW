import test from 'node:test'
import assert from 'node:assert/strict'
import { validateChain } from '../src/chain.ts'
import { render } from '../src/engine.ts'
import { performanceSong } from '../src/performance.ts'
import { resize } from '../src/score.ts'

test('Undertongue carries the solo hook through a displaced entry and a changed reprise', () => {
  const song = performanceSong()
  assert.deepEqual(validateChain(JSON.parse(JSON.stringify(song))), song)
  const sections = song.scenes.map((e) => e.score)
  const seconds = song.scenes.reduce(
    (n, { score, repeat }) => n + (score.hits.length * repeat * 60) / score.bpm,
    0,
  )
  assert.equal(seconds, 120)
  assert.ok(sections.every((s) => s.clip === null))
  const solo = sections[0]
  for (const key of ['tick', 'pad', 'sub', 'pluck'] as const) assert.equal(solo.support[key], 0)
  const falseStart = sections.find((s) => s.name === 'A beat too late')!
  const restart = sections[sections.indexOf(falseStart) + 1]
  assert.equal(falseStart.hits[0].action, 'rest')
  assert.deepEqual(
    falseStart.hits.slice(1, 5).map((h) => h.upperPitch),
    solo.hits.slice(0, 4).map((h) => h.upperPitch),
  )
  assert.equal(restart.voice.color, 'krach')
  assert.ok(restart.hits[0].pinAttack)
  const home = sections.at(-1)!
  assert.deepEqual(
    home.hits.slice(0, 8).map((h) => [h.offset, h.upperPitch]),
    solo.hits.slice(0, 8).map((h) => [h.offset, h.upperPitch]),
  )
  assert.notDeepEqual(home.hits[1].gesture, solo.hits[1].gesture)
  assert.notEqual(home.hits[0].curve, solo.hits[0].curve)
})

test('One breath plays three bars of changing gestures over a single uninterrupted low', () => {
  const s = performanceSong().scenes.find((e) => e.score.name === 'One breath')!.score
  resize(s, 4)
  assert.ok(s.hits.slice(1, 12).every((h) => h.action === 'hold' && h.gesture))
  const wet = render(s)
  for (const h of s.hits.slice(0, 12)) h.gesture = null
  const dry = render(s)
  assert.ok(wet.dry.body.every((x, i) => x === dry.dry.body[i]))
  for (let i = 1; i < 12; i++) {
    const from = wet.events[i].start,
      to = wet.events[i + 1].start
    assert.ok(wet.dry.front.subarray(from, to).every((x) => x === 0))
    assert.ok(wet.dry.body.subarray(from, to).some((x) => Math.abs(x) > 0.1))
    assert.ok(wet.dry.upper.subarray(from, to).some((x, j) => Math.abs(x - dry.dry.upper[from + j]) > 0.01))
  }
})
