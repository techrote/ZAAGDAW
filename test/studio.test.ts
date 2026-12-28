import assert from 'node:assert/strict'
import test from 'node:test'
import { create, resize, validate } from '../src/score.ts'
import { editBlock, pasteHit, transfer } from '../src/arrangement.ts'
import { paintSpan } from '../src/sweep.ts'
import { depthAt } from '../src/automation.ts'

test('Four-bar insert, repeat and removal keep IDs, automation, chords and the return valid', () => {
  const s = create()
  s.bind = [
    { beat: 0, value: 0.1 },
    { beat: 6, value: 0.74 },
    { beat: 16, value: 0.1 },
  ]
  s.hits[8].lanes = { drive: { fade: 18, points: [0, 0.9, 0.5] } }
  const prev = structuredClone(s)
  assert.equal(editBlock(s, 8, 'duplicate'), 16)
  validate(s)
  assert.equal(s.hits.length, 32)
  assert.equal(depthAt(s.bind, 22), 0.74)
  assert.equal(s.fill.land, 32)
  assert.deepEqual(s.harmony.regions.slice(4), s.harmony.regions.slice(0, 4))
  s.hits[24].lanes!.drive!.points[0] = 0.8
  assert.equal(s.hits[8].lanes!.drive!.points[0], 0)
  editBlock(s, 22, 'remove')
  assert.deepEqual(s, prev)
  editBlock(s, 0, 'add')
  assert.ok(s.hits.slice(16).every((h) => h.action === 'rest'))
  assert.deepEqual(s.bind, prev.bind)
  for (let i = 2; i < 16; i++) editBlock(s, i * 16 - 1, 'duplicate')
  validate(s)
  assert.equal(s.hits.length, 256)
  assert.throws(() => editBlock(s, 0, 'add'))
  resize(s, 12)
  validate(s)
  assert.equal(s.hits.length, 48)
  assert.throws(() => resize(s, 65))
})

test('Copy, swap and overwrite act on both steps and blocks, respecting locks', () => {
  const s = create()
  const original = structuredClone(s.hits[1])
  s.hits[0].lanes = { pitch: { points: [0.5, 0.6, 0.8], fade: 4 } }
  transfer(s, 0, 1, 'swap')
  assert.deepEqual(s.hits[0], { ...original, id: 'h0' })
  transfer(s, 1, 2, 'copy')
  s.hits[2].lanes!.pitch!.points[1] = 0.8
  assert.equal(s.hits[1].lanes!.pitch!.points[1], 0.6)
  transfer(s, 2, 3, 'overwrite')
  assert.equal(s.hits[2].action, 'rest')
  assert.ok(s.hits[3].lanes)
  editBlock(s, 0, 'add')
  s.harmony.regions[4].symbol = 'Ab'
  transfer(s, 0, 16, 'swap', true)
  assert.equal(s.harmony.regions[0].symbol, 'Ab')
  assert.ok(s.hits[19].lanes)
  transfer(s, 16, 0, 'copy', true)
  assert.ok(s.hits[3].lanes)
  s.hits[4].locked = true
  assert.throws(() => transfer(s, 16, 0, 'overwrite', true))
  assert.throws(() => pasteHit(s, 4, s.hits[3]))
  validate(s)
})

test('Drawing across the sequence shares endpoint values and skips rests and locked steps', () => {
  const s = create()
  s.hits[3].locked = true
  s.hits[4].action = 'rest'
  s.hits[2].lanes = { body: { points: [1, 0], fade: 9 } }
  paintSpan(s, 'drive', { x: 5.5, y: 0.99 }, { x: 0.25, y: 0.2 })
  assert.equal(s.hits[0].lanes!.drive!.points.at(-1), s.hits[1].lanes!.drive!.points[0])
  assert.equal(s.hits[1].lanes!.drive!.points.at(-1), s.hits[2].lanes!.drive!.points[0])
  assert.equal(s.hits[2].lanes!.body!.fade, 9)
  assert.equal(s.hits[3].lanes, undefined)
  assert.equal(s.hits[4].lanes, undefined)
  assert.ok(s.hits[5].lanes)
  validate(s)
})
