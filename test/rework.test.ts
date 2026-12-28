import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { renderChain } from '../src/chain.ts'
import { rework, reworkPair } from '../src/rework.ts'
import { validateTakebook, sameGrid } from '../src/takebook.ts'
import { compare } from '../src/variations.ts'
import { render } from '../src/engine.ts'
import { validate } from '../src/score.ts'

const shipped = {
  Riptide: '19f9b679ee9791d8b9b4535d52fced883f0d718ea968aee50c28c4e74be8f7a5',
  Backwash: 'd282a99a2ca7ae7d3ce02c8498f9b2cbecddc70f5617bed6f6e2f3061d62c6c7',
}
for (const name of ['Riptide', 'Backwash'] as const) {
  test(name + ' loads B on the same grid with sample-identical 0.11 stereo on A', () => {
    const pair = validateTakebook(reworkPair(name))
    assert.equal(pair.selected, 1)
    assert.ok(sameGrid(pair.a, pair.b))
    assert.deepEqual(
      JSON.parse(JSON.stringify(pair.b)),
      JSON.parse(readFileSync('examples/' + name + ' 0.12.chain.json', 'utf8')),
    )
    const { out, side } = renderChain(pair.a)
    assert.ok(side)
    const pcm = new Float32Array(2 * out.length)
    for (let i = 0; i < out.length; i++) {
      pcm[2 * i] = out[i] + side[i]
      pcm[2 * i + 1] = out[i] - side[i]
    }
    assert.equal(createHash('sha256').update(new Uint8Array(pcm.buffer)).digest('hex'), shipped[name])
  })
}

test('Follow lead moves with the upper performance and never plays a separate Front', () => {
  const s = rework('Riptide').scenes[0].score
  const dry = render(s).dry
  assert.ok(dry.front.every((x) => x === 0))
  assert.ok(dry.body.some((x) => Math.abs(x) > 0.9))
  const turn = structuredClone(s)
  turn.hits[1].gesture!.grit = [1, 1, 0, 0]
  const other = render(turn).dry
  const beat = (s.sr * 60) / s.bpm
  assert.deepEqual(dry.body.subarray(0, beat), other.body.subarray(0, beat))
  assert.ok(dry.body.subarray(beat, 2 * beat).some((x, i) => Math.abs(x - other.body[i + beat]) > 0.01))
  s.voice.low = 'open'
  const full = render(s).dry
  assert.ok(full.body.every((x) => x === 0))
  assert.ok(full.upper.some((x, i) => Math.abs(x - dry.upper[i]) > 0.1))
  assert.deepEqual(full.tick, dry.tick)
})

test('The three comparisons are independent and keep the saved project intact', () => {
  const c = rework('Backwash')
  const a = compare(c, 'hats').a
  assert.ok(a.scenes.every((r) => !r.score.support.tick))
  const b = compare(c, 'bass')
  assert.ok(b.a.scenes.every((r) => r.score.voice.low === 'open'))
  assert.ok(b.b.scenes.every((r) => r.score.voice.low === 'follow'))
  const w = compare(c, 'weave')
  assert.ok(w.a.scenes.every((r) => !r.score.voice.weave))
  assert.deepEqual(w.b.scenes, c.scenes)
  assert.deepEqual(c, rework('Backwash'))
  for (const patch of [{ low: 'invalid' }, { weave: 2 }, { weave: 'no' }]) {
    const s = structuredClone(c.scenes[0].score)
    Object.assign(s.voice, patch)
    assert.throws(() => validate(s))
  }
})
