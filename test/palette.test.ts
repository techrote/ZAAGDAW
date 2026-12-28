import test from 'node:test'
import assert from 'node:assert/strict'
import { captureStamp, placeStamp, readPalette } from '../src/palette.ts'
import { neutralGesture } from '../src/gesture.ts'
import { create, validate } from '../src/score.ts'

function scene() {
  const s = create()
  s.hits[3].curve = [0.1, 0.3, 0.6, 0.8]
  s.hits[3].gesture = neutralGesture()
  s.hits[3].lanes = { drive: { points: [0.1, 0.92, 0.4], fade: 17 } }
  s.hits[3].locked = true
  return s
}

test('Beat stamp keeps the destination ID and gives each edit its own local data', () => {
  const s = scene(),
    patch = structuredClone(s.voice)
  const stamp = captureStamp(s, 3, '  Stutter  ')
  assert.equal(stamp.name, 'Stutter')
  s.hits[3].lanes!.drive!.points[1] = 0.19
  placeStamp(s, 4, stamp, 'beat')
  placeStamp(s, 7, stamp, 'beat')
  assert.equal(s.hits[4].locked, false)
  assert.equal(s.hits[4].id, 'h4')
  assert.equal(s.hits[4].action, 'cut')
  assert.equal(s.hits[4].lanes!.drive!.points[1], 0.92)
  s.hits[4].lanes!.drive!.points[1] = 0.35
  s.hits[4].gesture!.grit[0] = 0.99
  s.hits[4].curve![0] = 0.65
  assert.deepEqual(s.hits[7], { ...stamp.beat, id: 'h7' })
  assert.deepEqual(s.voice, patch)
  validate(s)
})

test('Motion stamp overlays only its contour, gesture and named automation channels', () => {
  const s = scene(),
    stamp = captureStamp(s, 3, 'Slice')
  const dst = s.hits[4]
  dst.offset = 28
  dst.velocity = 0.73
  dst.gesture = { ...neutralGesture(), pitch: [0, 2, 3, -1] }
  dst.lanes = {
    fold: { points: [0.6, 0.4], fade: 6 },
    grit: { points: [0.1, 0.9], fade: 0 },
    contour: { points: [0, 1], fade: 30 },
  }
  placeStamp(s, 4, stamp, 'motion')
  assert.equal(dst.action, 'plain')
  assert.equal(dst.velocity, 0.73)
  assert.equal(dst.offset, 28)
  assert.deepEqual(dst.gesture?.pitch, [0, 2, 3, -1])
  assert.deepEqual(dst.lanes.fold, { points: [0.6, 0.4], fade: 6 })
  assert.equal(dst.lanes.grit, undefined)
  assert.equal(dst.lanes.contour, undefined)
  assert.deepEqual(dst.lanes.drive, stamp.beat.lanes?.drive)
  assert.deepEqual(dst.curve, stamp.beat.curve)
  validate(s)
})

test('Palette protects locks and sample references, and never links independent clips', () => {
  const s = scene(),
    stamp = captureStamp(s, 3, 'Cut')
  for (const mode of ['beat', 'motion'] as const) assert.throws(() => placeStamp(s, 3, stamp, mode), /Unlock/)
  s.hits[0].source = 'sample'
  assert.throws(() => captureStamp(s, 0, 'Clip'), /synth/)
  assert.throws(() => placeStamp(s, 0, stamp, 'motion'), /sounding synth/)
  stamp.beat.source = 'sample'
  assert.throws(() => placeStamp(s, 2, stamp, 'beat'), /Samples/)
})

test('Portable palette validates all entries before a bank is accepted', () => {
  const s = scene()
  const stamp = captureStamp(s, 3, 'Tear')
  const file = () => JSON.stringify({ version: 'zaagdaw/palette-1', stamps: [stamp] })
  assert.deepEqual(readPalette(file()), [stamp])
  stamp.beat.lanes!.drive!.fade = 101
  assert.throws(() => readPalette(file()))
  assert.throws(() => readPalette(JSON.stringify(s)))
  assert.throws(() => readPalette('not JSON'))
})
