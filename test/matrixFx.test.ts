import test from 'node:test'
import assert from 'node:assert/strict'
import { createMatrixFx, matrixFx, type MatrixFrame } from '../src/matrixFx.ts'

const gradient = ['#a0ffff', '#16c9da', '#05081a', '#da2c81', '#ffc6ed']
const quiet: MatrixFrame = {
  ms: 0,
  x: 0.5,
  y: 0.5,
  spin: 0,
  left: false,
  right: false,
  armed: false,
  writing: false,
  ready: true,
  level: 0,
  phase: 0,
  playing: false,
  bands: new Uint8Array(16),
}
const active = {
  ...quiet,
  ms: 1832,
  x: 0.29,
  y: 0.81,
  spin: -0.18,
  armed: true,
  level: 0.62,
  phase: 0.38,
  playing: true,
  bands: Uint8Array.from({ length: 16 }, (_, i) => 219 - i * 12),
}
const lit = (rgb: Uint8Array) =>
  Array.from({ length: 64 }, (_, i) => i).filter((i) => rgb[3 * i] || rgb[3 * i + 1] || rgb[3 * i + 2])

test('All matrix looks produce distinct 8x8 frames and preserve the source', () => {
  const signatures = new Set<string>()
  const before = structuredClone(active)
  for (const [id, look] of matrixFx.entries()) {
    const render = createMatrixFx()
    const rgb = render(id, active, gradient, 1, 0.7)
    assert.equal(rgb.length, 192)
    assert.ok(lit(rgb).length, look.name)
    assert.ok(!signatures.has(String(rgb)), look.name)
    signatures.add(String(rgb))
    // Byte order and retained colour history are under test separately from the
    // hardware cap. A black palette should suppress even the brightest state.
    const copy = rgb.slice()
    const black = render(id, { ...active, ms: 1860 }, Array(5).fill('#000000'), 1, 0.7)
    assert.equal(lit(black).length, 0, look.name)
    assert.deepEqual(rgb, copy)
  }
  assert.equal(matrixFx[0].name, 'Tilt cursor')
  assert.equal(matrixFx[1].name, 'Spectrum 16')
  assert.ok(matrixFx.length >= 24)
  assert.deepEqual(active, before)
})

test('Cursor, touch and writing indicators preserve left/right and positive pitch', () => {
  const render = createMatrixFx()
  for (const [x, y, i] of [
    [0, 0, 56],
    [0, 1, 0],
    [1, 0, 63],
    [1, 1, 7],
  ]) {
    assert.deepEqual(lit(render(0, { ...quiet, x, y }, gradient, 1, 0.5)), [i])
  }
  const left = lit(render(0, { ...quiet, left: true }, gradient, 1, 0.5))
  const right = lit(render(0, { ...quiet, right: true }, gradient, 1, 0.5))
  assert.ok(left.includes(16) && !left.includes(23))
  assert.ok(right.includes(23) && !right.includes(16))
  assert.ok(lit(render(0, { ...quiet, writing: true }, gradient, 1, 0.5)).includes(7))
  assert.deepEqual(
    render(0, { ...quiet, ready: false }, gradient, 1, 0.5),
    render(0, { ...active, ms: 0, ready: false, left: true, right: true }, gradient, 1, 0.5),
  )
})

test('All sixteen frequency buckets drive independent LED lanes, silence is black', () => {
  const render = createMatrixFx()
  assert.equal(lit(render(1, quiet, gradient, 1, 0.5)).length, 0)
  for (let bin = 0; bin < 16; bin++) {
    const bands = new Uint8Array(16)
    bands[bin] = 254
    const rgb = render(1, { ...quiet, bands }, gradient, 1, 0.5)
    assert.deepEqual(
      lit(rgb),
      [0, 1, 2, 3].map((j) => (bin < 8 ? 32 : 0) + 8 * j + (bin % 8)),
    )
    const peak = 3 * ((bin < 8 ? 32 : 24) + (bin % 8))
    if (bin < 8) assert.ok(rgb[peak + 1] > rgb[peak])
    else assert.ok(rgb[peak] > rgb[peak + 1])
  }
})

test('Layer memory is independent and stale input cannot reappear on a fresh take', () => {
  for (const id of [2, 6, 7, 8]) {
    const run = createMatrixFx(),
      other = createMatrixFx()
    run(id, active, gradient, 1, 0.6)
    const next = { ...quiet, ms: active.ms + 96 }
    assert.notDeepEqual(run(id, next, gradient, 1, 0.6), other(id, next, gradient, 1, 0.6))
    const stale = { ...quiet, ms: active.ms + 640 }
    assert.deepEqual(run(id, stale, gradient, 1, 0.6), createMatrixFx()(id, stale, gradient, 1, 0.6))
    run(id, { ...active, ms: stale.ms + 100 }, gradient, 1, 0.6)
    run(16, { ...active, ms: stale.ms + 110 }, gradient, 1, 0.6)
    const resumed = { ...quiet, ms: stale.ms + 128 }
    assert.deepEqual(run(id, resumed, gradient, 1, 0.6), createMatrixFx()(id, resumed, gradient, 1, 0.6))
  }
})

test('Time-based motion survives frame-rate changes and the beat clock follows transport wrap', () => {
  const a = createMatrixFx(),
    b = createMatrixFx()
  a(16, quiet, gradient, 1, 0.6)
  b(16, quiet, gradient, 1, 0.6)
  for (let ms = 25; ms < 200; ms += 25) a(16, { ...quiet, ms }, gradient, 1, 0.6)
  const final = { ...quiet, ms: 200 }
  assert.deepEqual(a(16, final, gradient, 1, 0.6), b(16, final, gradient, 1, 0.6))
  const before = { ...active, phase: 0.96 }
  const after = { ...active, phase: 0.04, ms: active.ms + 30 }
  a(12, before, gradient, 1, 0.6)
  const first = b(12, after, gradient, 1, 0.6)
  const second = a(12, after, gradient, 1, 0.6)
  assert.notDeepEqual(first, second)
  assert.deepEqual(a(12, after, gradient, 1, 0.6), second)
})
