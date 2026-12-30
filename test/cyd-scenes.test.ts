import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { catalog, indexOfLayer, parseBank, slotSync, isPatch } from '../src/cydScenes.ts'

const file = readFileSync('examples/Afterglow.fx.json', 'utf8')
test('All 108 CYD looks and the Afterglow bank fit the controller wire format', () => {
  assert.equal(catalog.length, 108)
  assert.equal(new Set(catalog.map((x) => x.name)).size, 108)
  for (const [i, p] of catalog.entries()) {
    assert.equal(indexOfLayer(p.layer), i)
    assert.ok(p.palette >= 0 && p.palette < 8)
    assert.ok(isPatch({ a: p.layer, b: p.layer, mix: 37, colors: Array(5).fill('#d59af5') }))
  }
  assert.equal(parseBank(file).filter(Boolean).length, 8)
  const bad = JSON.parse(file)
  for (const patch of [
    { mix: 101 },
    { b: [5, 2, -1, 5, 10] },
    { a: [37, 0, 120, 50, 50] },
    { colors: Array(5).fill('lime') },
  ]) {
    bad.slots[7] = patch
    assert.throws(() => parseBank(JSON.stringify(bad)))
  }
})

test('Active slots precede staging, edits coalesce behind acknowledgements and recall never retransmits', () => {
  const slots = [null, ...parseBank(file), null]
  let active = 3
  const sync = slotSync({ read: () => ({ active, slots }), status() {} })
  assert.deepEqual(sync.next(), { slot: 3, play: true, ...slots[3] })
  slots[3] = { ...slots[3]!, mix: 79 }
  assert.equal(sync.ack({ active, slot: 3, mask: 4 }), true)
  assert.deepEqual(sync.next(), { slot: 3, play: true, ...slots[3] })
  assert.ok(sync.ack({ active, slot: 3, mask: 4 }))
  for (const slot of [1, 2, 4, 5, 6, 7, 8]) {
    assert.deepEqual(sync.next(), { slot, play: false, ...slots[slot] })
    assert.ok(sync.ack({ active, slot, mask: 255 }))
  }
  assert.equal(sync.next(), undefined)
  active = 2
  assert.deepEqual(sync.next(), { slot: 2 })
  assert.ok(sync.ack({ active, slot: 2, mask: 255 }))
  slots[1] = null
  assert.deepEqual(sync.next(), { slot: 1, clear: true })
  assert.ok(!sync.ack({ active, slot: 1, mask: 255 }))
  assert.ok(sync.ack({ active, slot: 1, mask: 254 }))
  active = 0
  assert.deepEqual(sync.next(), { slot: 0 })
})
