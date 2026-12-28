import assert from 'node:assert/strict'
import test from 'node:test'
import { breakwater } from '../src/breakwater.ts'
import { renderChain, validateChain } from '../src/chain.ts'
import { frame, ticks } from '../src/engine.ts'

test('Breakwater round-trips as 48 bars with independently editable visits to the zaag hook', () => {
  const c = breakwater()
  assert.equal(c.name, 'Breakwater')
  assert.deepEqual(validateChain(JSON.parse(JSON.stringify(c))), c)
  assert.equal(c.scenes.length, 12)
  for (const { score, repeat } of c.scenes) {
    assert.equal(score.bpm, 200)
    assert.equal(score.hits.length * repeat, 16)
    assert.equal(score.clip, null)
    assert.ok(score.bind && score.bind.length > 1)
  }
  const intro = c.scenes[0].score.hits
  const reprise = c.scenes.at(-1)!.score.hits
  for (const hits of [intro, reprise])
    assert.deepEqual(
      hits.slice(0, 4).map((h) => h.upperPitch),
      [0, -5, 0, 3],
    )
  const original = reprise[0].gesture!.grit[0]
  intro[0].gesture!.grit[0] = 0
  assert.equal(reprise[0].gesture!.grit[0], original)
  assert.equal(breakwater().scenes[0].score.hits[0].gesture!.grit[0], original)
})

test('The dry false start leaves two empty beats before the ghost kicks and the wide krach return', () => {
  const c = breakwater()
  c.scenes = c.scenes.slice(6, 9)
  const { out, sr, starts, side } = renderChain(c)
  const beat = frame(ticks, sr, 200)
  const drop = starts[2]
  assert.equal(drop, 32 * beat)
  assert.ok(side)
  assert.ok(side.subarray(0, drop).every((x) => x === 0))
  const trick = starts[1]
  assert.ok(out.subarray(trick + 11 * beat, trick + 13 * beat).every((x) => x === 0))
  assert.ok(c.scenes[1].score.hits.slice(13, 15).every((h) => h.body === 0 && !h.attack))
  assert.ok(out.subarray(drop, drop + beat).some((x) => Math.abs(x) > 0.1))
  assert.ok(side.subarray(drop, drop + beat).some((x) => Math.abs(x) > 0.01))
  for (const scene of c.scenes) delete scene.width
  const mono = renderChain(c)
  assert.equal(mono.side, undefined)
  assert.deepEqual(out, mono.out)
})
