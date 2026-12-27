import assert from 'node:assert/strict'
import test from 'node:test'
import { render, printRange, slice } from '../src/engine.ts'
import { soloVoice } from '../src/voicePresets.ts'

const audible = (x: Float32Array) => x.some((v) => Math.abs(v) > 0.02)

for (const family of ['zaag', 'krach'] as const) {
  test(family + ' solo leaves a beat of silence before the returning punch', () => {
    const s = soloVoice(family)
    assert.equal(s.voice.color, family)
    const copy = soloVoice(family)
    copy.hits[0].tail = 0
    copy.voice.curve[0] = 0
    assert.equal(s.hits[0].tail, 1)
    assert.notEqual(s.voice.curve[0], 0)

    const { stems, out, peak } = render(s)
    assert.ok(out.every(Number.isFinite))
    assert.ok(peak > 0.4 && peak < 0.9)
    for (const lane of ['pad', 'pluck', 'tick', 'sub', 'sample'] as const) {
      assert.ok(
        stems[lane].every((x) => x === 0),
        lane,
      )
    }
    assert.ok(slice(out, s, 15, 16).every((x) => x === 0))
    const printed = printRange(out, s, true)
    assert.deepEqual(printed.subarray(out.length), out.subarray(0, printed.length - out.length))
    assert.ok(audible(slice(stems.front, s, 0, 1)))
    assert.ok(audible(slice(stems.body, s, 0, 1)))
    assert.ok(audible(slice(stems.upper, s, 0, 1)))
    if (family === 'zaag') {
      // The last bar trades the low for three separate slices of grit.
      assert.ok(!audible(slice(stems.body, s, 13, 14)))
      for (let i = 0; i < 3; i++) {
        assert.ok(audible(slice(stems.upper, s, 13 + i / 3, 13 + (i + 1) / 3)))
      }
      assert.ok(audible(slice(stems.body, s, 14, 15)))
    } else {
      // A long arc carries across two unstruck beats before the reply.
      for (const beat of [9, 10]) {
        assert.ok(!audible(slice(stems.front, s, beat, beat + 1)))
        assert.ok(audible(slice(stems.body, s, beat, beat + 1)))
        assert.ok(audible(slice(stems.upper, s, beat, beat + 1)))
      }
      assert.ok(audible(slice(stems.upper, s, 14, 15)))
      assert.ok(!audible(slice(stems.body, s, 14, 15)))
    }
  })
}
