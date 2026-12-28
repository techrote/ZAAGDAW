import test from 'node:test'
import { createHash } from 'node:crypto'
import { renderChain } from '../src/chain.ts'
import assert from 'node:assert/strict'
import { performanceSong } from '../src/performance.ts'
import { undertongue, dress07 } from '../src/undertongue.ts'
import { render } from '../src/engine.ts'
import { resize, validate } from '../src/score.ts'
import { pressureDelta } from '../src/grind.ts'

test('Undertongue retains the original grid and reserves the six-way accent for the third bar of One breath', () => {
  const a = performanceSong()
  const b = undertongue()
  const grid = (c: typeof a) => c.scenes.map(({ repeat, score: s }) => [repeat, s.sr, s.bpm, s.hits.length])
  assert.deepEqual(grid(a), grid(b))
  for (const { score } of b.scenes) assert.equal(validate(score).clip, null)
  const hold = b.scenes[4].score
  assert.ok(hold.hits.slice(1, 12).every((h) => h.action === 'hold'))
  assert.ok(hold.hits.slice(0, 8).every((h) => h.gesture?.articulation.every((n) => n === 0)))
  assert.deepEqual(
    hold.hits.slice(8, 11).map((h) => h.repeats),
    [2, 4, 6],
  )
  assert.equal(hold.hits[13].body, 0)
  assert.ok(b.scenes[5].score.hits.slice(26, 30).every((h) => h.body === 0))
  assert.equal(b.scenes[6].score.hits[13].action, 'reply')
  assert.ok(b.scenes[7].score.hits[0].pinAttack)
  const before = JSON.stringify(a.scenes.map((e) => e.score.hits))
  dress07(a)
  assert.equal(JSON.stringify(a.scenes.map((e) => e.score.hits)), before)
})
test('0.6 migrates with the new synth controls silent', () => {
  const s = performanceSong().scenes[0].score
  resize(s, 1)
  const previous = render(s).out
  for (const key of ['fray', 'strike', 'pressure'] as const) Reflect.deleteProperty(s.voice, key)
  const restored = render(s)
  assert.deepEqual(restored.out, previous)
  for (const key of ['fray', 'strike', 'pressure'] as const) assert.equal(s.voice[key], 0)
})
for (const section of [0, 4])
  test('Strike and pressure keep the body intact in scene ' + (section + 1), () => {
    const s = undertongue().scenes[section].score
    resize(s, 1)
    const full = render(s)
    s.voice.pressure = 0
    const free = render(s)
    assert.deepEqual(free.dry.front, full.dry.front)
    assert.deepEqual(free.dry.upper, full.dry.upper)
    assert.deepEqual(free.dry.body, full.dry.body)
    assert.ok(free.dry.bus.some((x, i) => Math.abs(x - full.dry.bus[i]) > 0.01))
    s.voice.strike = 0
    const clean = render(s)
    assert.deepEqual(clean.dry.body, full.dry.body)
    assert.deepEqual(clean.dry.upper, full.dry.upper)
    const firstEnd = full.events[1].start
    assert.deepEqual(
      free.dry.front.subarray(Math.ceil(s.sr * 0.092), firstEnd),
      clean.dry.front.subarray(Math.ceil(s.sr * 0.092), firstEnd),
    )
    assert.ok(free.dry.front.subarray(0, firstEnd).some((x, i) => Math.abs(x - clean.dry.front[i]) > 0.01))
  })
test('Pressure adds only the clipped difference and leaves true gaps empty', () => {
  const x = Float32Array.from({ length: 512 }, (_, i) => (i < 256 ? 1.7 * Math.sin(0.2 * i) : 0))
  for (const rate of [1, 2, 4, 8]) {
    const y = pressureDelta(x, 1, 1.2, rate)
    assert.ok(y.every(Number.isFinite))
    assert.ok(y.some((z) => Math.abs(z) > 0.4))
    assert.ok(y.subarray(256).every((z) => z === 0))
  }
})

test('Node export preserves every frame of the released 0.7 Undertongue master', () => {
  const { out } = renderChain(undertongue())
  assert.equal(out.length, 5759996)
  assert.equal(
    createHash('sha256').update(out).digest('hex'),
    '970a4832b61810fc0383dc91edf92e2ac1f71743d9182cf0d1b1db3bf62ed4f5',
  )
})
