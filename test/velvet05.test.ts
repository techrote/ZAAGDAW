import test from 'node:test'
import assert from 'node:assert/strict'
import { validateChain } from '../src/chain.ts'
import { render, schedule, slice } from '../src/engine.ts'
import { songs04 } from '../src/legacySongs.ts'
import { velvet05 } from '../src/velvet05.ts'

const audible = (x: Float32Array) => x.some((v) => Math.abs(v) > 0.005)

test('Velvet Teeth preserves the comparison clock and leaves 0.4 independently editable', () => {
  const old = songs04()[0]
  const saved = structuredClone(old)
  const next = velvet05(old)
  assert.deepEqual(validateChain(JSON.parse(JSON.stringify(next))), next)
  assert.equal(next.scenes.length, old.scenes.length)
  for (const [i, { score: s, repeat, transition }] of next.scenes.entries()) {
    const ref = old.scenes[i]
    assert.deepEqual(
      [s.bpm, s.sr, s.hits.length, repeat],
      [ref.score.bpm, ref.score.sr, ref.score.hits.length, ref.repeat],
    )
    assert.equal(s.revision, 5)
    if (transition === 'carry') {
      assert.equal(s.hits.at(-1)!.action, 'drag')
      assert.equal(next.scenes[i + 1].score.hits[0].pinAttack, false)
    }
  }
  next.scenes[0].score.support.motif.fill(7)
  next.scenes[1].score.hits[0].gesture!.grit.fill(0)
  assert.deepEqual(old, saved)
  assert.deepEqual(velvet05(old), velvet05(saved))
})

test('the kick states the arch before the pluck, leaving the low and front unchanged by its pitch', () => {
  const s = velvet05(songs04()[0]).scenes[0].score
  const a = render(s)
  assert.ok(!slice(a.dry.pluck, s, 0, 11).some(Boolean))
  assert.ok(audible(slice(a.dry.pluck, s, 11, 12)))
  assert.deepEqual(
    s.hits.slice(0, 4).map((h) => h.upperPitch),
    [0, 3, 7, 0],
  )
  s.hits[1].upperPitch = s.hits[2].upperPitch = 0
  const b = render(s)
  assert.deepEqual(a.dry.front, b.dry.front)
  assert.deepEqual(a.dry.body, b.dry.body)
  assert.notDeepEqual(slice(a.dry.upper, s, 1, 3), slice(b.dry.upper, s, 1, 3))
})

test('the second answer anticipates the old slot, and the last rest clears the pinned return', () => {
  const [, first, second, , trick, home] = velvet05(songs04()[0]).scenes.map((e) => e.score)
  const reply = (s: typeof first) => schedule(s).find((e) => e.reply)!.start
  assert.ok(reply(second) < reply(first))
  assert.equal(second.hits[7].action, 'front')
  assert.equal(second.hits[7].repeats, 2)
  assert.notDeepEqual(second.hits[9].gesture, first.hits[9].gesture)
  const before = render(trick)
  assert.ok(audible(slice(before.out, trick, 14, 15)))
  assert.ok(!slice(before.out, trick, 15, 16).some(Boolean))
  assert.ok(home.hits[0].pinAttack)
  assert.deepEqual(home.hits.slice(0, 4), first.hits.slice(0, 4))
})
