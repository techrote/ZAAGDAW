import test from 'node:test'
import assert from 'node:assert/strict'
import { renderChain, validateChain } from '../src/chain.ts'
import { frame, ticks } from '../src/engine.ts'
import { measure } from '../src/meter.ts'
import { songs } from '../src/songs.ts'

test('original song sessions are independent editable scores with real outgoing tails', () => {
  const library = songs()
  assert.equal(library.length, 2)
  assert.equal(new Set(library.map((c) => c.name)).size, 2)
  for (const c of library) {
    assert.deepEqual(validateChain(JSON.parse(JSON.stringify(c))), c)
    assert.ok(c.scenes.length >= 4 && c.scenes.length <= 7)
    assert.ok(c.scenes.reduce((n, e) => n + (e.repeat * e.score.hits.length) / 4, 0) <= 32)
    assert.equal(new Set(c.scenes.map((e) => e.score.bpm)).size, 1)
    assert.ok(c.scenes.some((e) => e.transition === 'carry'))
    assert.equal(c.scenes.at(-1)!.transition, 'cut')
    for (const { score, transition } of c.scenes) {
      assert.equal(score.clip, null)
      assert.equal(score.hits.at(-1)!.action === 'drag', transition === 'carry')
      assert.ok(score.hits[0].locked)
    }
    const last = c.scenes.at(-1)!.score
    last.hits[0].velocity = 0
    last.support.motif.fill(7)
    for (const { score } of c.scenes.slice(0, -1)) {
      assert.ok(score.hits[0].velocity > 0)
      assert.ok(score.support.motif.some((v) => v !== 7))
    }
  }
  assert.notDeepEqual(library, songs())
})

for (const c of songs()) {
  test(c.name + ' prints at the saved clock, sustains each scene and brings back the opening gesture', () => {
    const { out, sr, starts } = renderChain(JSON.parse(JSON.stringify(c)))
    let position = 0
    for (const [i, { score, repeat }] of c.scenes.entries()) {
      assert.equal(starts[i], position)
      for (let j = 0; j < repeat; j++) {
        const end = position + frame(score.hits.length * ticks, sr, score.bpm)
        assert.ok(
          out.subarray(position, end).some((v) => Math.abs(v) > 0.1),
          score.name,
        )
        position = end
      }
    }
    assert.equal(out.length, position)
    const meter = measure(out, sr)
    assert.ok(meter.truePeakDb < -1 && meter.lufs > -22)
    const ending = c.scenes.at(-1)!.score
    const firstBar = JSON.stringify(ending.hits.slice(0, 4))
    const opening = c.scenes.findIndex((e) => JSON.stringify(e.score.hits.slice(0, 4)) === firstBar)
    assert.ok(opening >= 0 && opening < c.scenes.length - 1)
    // Skip the first half beat, where the preceding scene may still be ringing.
    const at = (index: number) =>
      out.subarray(
        starts[index] + frame(0.5 * ticks, sr, ending.bpm),
        starts[index] + frame(4 * ticks, sr, ending.bpm),
      )
    // The ducked pad can retain a trace of the previous detector release.
    const original = at(opening),
      reprise = at(starts.length - 1)
    assert.ok(reprise.every((x, i) => Math.abs(x - original[i]) < 1e-5))
  })
}
