import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { renderChain, validateChain } from '../src/chain.ts'
import { breakwater } from '../src/breakwater.ts'
import { frontPair, landfall } from '../src/landfall.ts'
import { render, schedule } from '../src/engine.ts'
import { hit, resize, validate } from '../src/score.ts'
import { compare } from '../src/variations.ts'
import { validateTakebook } from '../src/takebook.ts'
import { undertongue } from '../src/undertongue.ts'

test('Breakwater A reproduces the interleaved float PCM of the shipped 0.9 master', () => {
  const pair = validateTakebook(frontPair())
  const { out, side } = renderChain(pair.a)
  assert.ok(side)
  const pcm = new Float32Array(2 * out.length)
  for (let i = 0; i < out.length; i++) {
    pcm[2 * i] = out[i] + side[i]
    pcm[2 * i + 1] = out[i] - side[i]
  }
  assert.equal(
    createHash('sha256').update(new Uint8Array(pcm.buffer)).digest('hex'),
    'fa4ddda84d0c86de0c64fb38c535564b913af4f743cd8e607407e2cceecca0eb',
  )
})

test('Only the 21 late kicks move, preserving pickups and swerves in the timing comparison', () => {
  const a = validateChain(landfall(false)),
    b = validateChain(landfall())
  let moves = 0
  for (const [i, entry] of a.scenes.entries()) {
    const s = entry.score,
      events = schedule(s),
      tight = schedule(b.scenes[i].score)
    for (const [k, h] of s.hits.entries()) {
      if (events[k].start !== tight[k].start) {
        assert.equal(events[k].start - tight[k].start, 1350)
        assert.ok(h.attack && h.body)
        h.offset = 0
        moves++
      }
    }
    assert.deepEqual(entry, b.scenes[i])
  }
  assert.equal(moves, 21)
})

test('Punch comparison leaves notes, pattern, motion and all faders alone', () => {
  const c = undertongue()
  const { a, b } = validateTakebook(compare(c, 'attack'))
  assert.deepEqual(a, c)
  for (const [i, entry] of b.scenes.entries()) {
    const control = structuredClone(entry)
    delete control.score.voice.punch
    delete control.score.voice.space
    assert.deepEqual(control, a.scenes[i])
  }
  const written = landfall()
  assert.deepEqual(validateTakebook(compare(written, 'attack')).b, written)
  const s = written.scenes[0].score
  s.voice.space = 1.01
  assert.throws(() => validate(s), /space/)
  s.voice.space = 0
  s.voice.punch = -0.001
  assert.throws(() => validate(s), /punch/)
})

for (const sr of [44100, 48000])
  test('Held grind releases once, body and later attacks remain clean at ' + sr, () => {
    const s = breakwater().scenes[3].score
    s.sr = sr
    resize(s, 1)
    s.hits = [hit(0, 'turn'), hit(1, 'hold'), hit(2, 'plain'), hit(3, 'rest')]
    const before = render(s)
    s.voice.space = 0
    s.voice.punch = 0
    assert.deepEqual(render(s).out, before.out)
    s.voice.space = 1
    const released = render(s),
      end = released.events[2].start
    assert.deepEqual(released.dry.body, before.dry.body)
    assert.deepEqual(released.dry.front, before.dry.front)
    for (const key of ['upper', 'aux'] as const) {
      const a = before.dry[key],
        b = released.dry[key]
      assert.deepEqual(a.subarray(0, end - Math.ceil(sr * 0.048)), b.subarray(0, end - Math.ceil(sr * 0.048)))
      const last = b.subarray(end - Math.round(sr * 0.008), end)
      assert.ok(last.every((x) => x === 0))
      assert.ok(a.subarray(end - Math.round(sr * 0.009), end).some((x) => x !== 0))
    }
    s.voice.punch = 0.85
    const after = render(s)
    assert.deepEqual(after.dry.body, before.dry.body)
    assert.notDeepEqual(after.dry.front.subarray(0, 300), before.dry.front.subarray(0, 300))
    assert.deepEqual(
      after.dry.upper.subarray(after.events[1].start, end),
      released.dry.upper.subarray(after.events[1].start, end),
    )
    s.hits[0].attack = false
    const muted = render(s)
    assert.ok(muted.dry.front.subarray(0, end).every((x) => x === 0))
    assert.deepEqual(muted.dry.upper.subarray(0, end), released.dry.upper.subarray(0, end))
    assert.deepEqual(muted.out.subarray(end), after.out.subarray(end))
  })
