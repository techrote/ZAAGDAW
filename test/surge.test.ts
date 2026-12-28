import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { riptide } from '../src/riptide.ts'
import { validateChain } from '../src/chain.ts'
import { render } from '../src/engine.ts'
import { resize, validate } from '../src/score.ts'
import { compare } from '../src/variations.ts'
import { validateTakebook } from '../src/takebook.ts'

test('Riptide is eight sustained phrases without any struck front or backing track', () => {
  const c = riptide()
  assert.deepEqual(validateChain(JSON.parse(readFileSync('examples/Riptide.chain.json', 'utf8'))), c)
  const hits = c.scenes.flatMap(({ score: s }) => s.hits)
  assert.ok(
    c.scenes.every(
      ({ score: s }) => s.hits[0].action === 'turn' && s.voice.surge !== undefined && s.clip === null,
    ),
  )
  assert.ok(hits.every((h) => h.source === 'patch' && !h.attack))
  assert.equal(hits.filter((h) => h.action === 'hold').length, 119)
  assert.equal(hits.filter((h) => h.action !== 'rest' && h.diction > 0).length, 6)
  assert.equal(hits[95].action, 'rest')
  for (const { score: s } of c.scenes) {
    const { dry } = render(s)
    for (const key of ['front', 'pad', 'pluck', 'tick', 'sub', 'sample'] as const)
      assert.ok(
        dry[key].every((v) => v === 0),
        key,
      )
    for (let pos = 15000; pos < dry.body.length; pos += 15000) {
      if (s.hits[pos / 15000].action === 'rest') continue
      // Inspect the middle of the seam. A retrigger starts from silence.
      const energy = dry.body.slice(pos - 80, pos + 80).reduce((sum, x) => sum + x * x, 0)
      assert.ok(energy > 1, 'silent bass seam in ' + s.name)
    }
  }
})

for (const sr of [44100, 48000]) {
  test('Holds steer lead pitch, not the dry bass, and keep Front silent at ' + sr, () => {
    const s = riptide().scenes[0].score
    resize(s, 1)
    s.sr = sr
    s.voice.punch = 1
    s.voice.click = 1
    s.voice.strike = 1
    s.hits[0].attack = true
    const a = render(s)
    assert.ok(a.dry.front.every((n) => n === 0))
    s.hits[1].upperPitch += 5
    const b = render(s)
    assert.deepEqual(b.dry.body, a.dry.body)
    assert.deepEqual(
      b.dry.upper.slice(0, Math.floor(b.events[1].start * 0.8)),
      a.dry.upper.slice(0, Math.floor(b.events[1].start * 0.8)),
    )
    assert.ok(
      b.dry.upper.some(
        (x, i) => i >= b.events[1].start && i < b.events[2].start && Math.abs(x - a.dry.upper[i]) > 0.1,
      ),
    )
    s.voice.surge = 1.01
    assert.throws(() => validate(s), /surge/)
  })
}

test('Piep is local to sent beats and the comparison leaves the written side intact', () => {
  const c = riptide()
  const { a, b } = validateTakebook(compare(c, 'piep'))
  assert.deepEqual(c, b)
  const s = a.scenes[0].score,
    written = b.scenes[0].score
  s.voice.routing = written.voice.routing = 'dry'
  delete s.bind
  delete written.bind
  s.voice.bind = written.voice.bind = 0
  const x = render(s),
    y = render(written)
  assert.deepEqual(x.dry.body, y.dry.body)
  const start = x.events[6].start,
    next = x.events[7].start
  assert.deepEqual(x.dry.upper.subarray(0, start), y.dry.upper.subarray(0, start))
  assert.ok(y.dry.upper.subarray(start, next).some((v, i) => Math.abs(v - x.dry.upper[start + i]) > 0.12))
  assert.deepEqual(x.dry.upper.subarray(next), y.dry.upper.subarray(next))
  written.hits[6].diction = 0
  assert.deepEqual(render(written).out, x.out)
  assert.throws(() => compare(a, 'piep'), /Piep send/)
})
