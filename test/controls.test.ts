import test from 'node:test'
import assert from 'node:assert/strict'
import { create, resize, swerve } from '../src/score.ts'
import { encode, frame, render, slice, ticks } from '../src/engine.ts'
import { defaultVoice } from '../src/voice.ts'
import { experiment, trials } from '../src/trials.ts'

const sounds = (x: Float32Array) => x.some((v) => Math.abs(v) > 0.005)
const matches = (x: Float32Array, y: Float32Array) =>
  Buffer.from(x.buffer, x.byteOffset, x.byteLength).equals(Buffer.from(y.buffer, y.byteOffset, y.byteLength))

function bare(bars = 1) {
  const s = create(5)
  resize(s, bars)
  s.slow.depth = 0
  return s
}

test('a reply pocket changes only the upper lane, leaving the answering part intact', () => {
  for (const color of ['zaag', 'krach'] as const) {
    const clean = render(experiment('handover', 2, color))
    const keyed = render(experiment('handover', 3, color))
    const cut = render(experiment('handover', 4, color))
    assert.ok(sounds(keyed.removed[2]))
    assert.ok(matches(clean.dry.upper, keyed.dry.upper))
    assert.ok(!matches(clean.stems.upper, keyed.stems.upper))
    assert.ok(!matches(cut.stems.upper, keyed.stems.upper))
    for (const lane of ['front', 'body', 'pluck'] as const) {
      assert.ok(matches(clean.stems[lane], keyed.stems[lane]))
      assert.ok(matches(clean.stems[lane], cut.stems[lane]))
    }
  }
})

test('the drifting bank and swell never change the front or the low', () => {
  for (const index of [6, 7]) {
    const s = create(index),
      torn = render(s)
    s.voice.tear = 0
    const single = render(s)
    s.voice.bloom = 0
    const flat = render(s)
    for (const pair of [
      [torn, single],
      [single, flat],
    ]) {
      assert.ok(matches(pair[0].dry.front, pair[1].dry.front))
      assert.ok(matches(pair[0].dry.body, pair[1].dry.body))
      assert.ok(!matches(pair[0].dry.upper, pair[1].dry.upper))
    }
  }
})

test('removing the last reply leaves the rest of the phrase alone and the kick gap open', () => {
  const s = create(0)
  const a = render(s)
  assert.ok(sounds(a.dry.pluck))
  swerve(s, 'break')
  const b = render(s)
  assert.ok(!b.dry.pluck.some(Boolean))
  assert.ok(matches(slice(a.out, s, 0, 12), slice(b.out, s, 0, 12)))
  for (const k of ['front', 'body', 'upper', 'sub'] as const)
    assert.ok(!slice(b.dry[k], s, 15, 16).some(Boolean), k)
  assert.ok(sounds(slice(b.dry.tick, s, 15, 16)))
  assert.ok(sounds(slice(b.dry.pad, s, 15, 16)))
})

test('echo follows a swapped source and reply tail amount is independent of the supporting voice', () => {
  const s = bare()
  s.support.phrase = 'echo'
  s.support.pluck = 0.8
  const h = s.hits[1]
  h.action = 'reply'
  h.source = 'krach'
  const original = render(s)
  assert.deepEqual(original.events[1].curve, defaultVoice('krach').curve)
  assert.ok(sounds(slice(original.dry.upper, s, 1, 2)))
  assert.ok(sounds(original.dry.pluck))
  h.tail = 0
  s.voice.curve = [1, 1, 0, 0]
  const muted = render(s)
  assert.ok(!slice(muted.dry.upper, s, 1, 2).some(Boolean))
  assert.ok(matches(original.dry.pluck, muted.dry.pluck))
  h.curve = [0.1, 0.8, 0.99, 0.14]
  assert.ok(!matches(muted.dry.pluck, render(s).dry.pluck))
})

test('a late drag holds only the upper into the next beat', () => {
  const s = bare()
  s.bpm = 193
  s.hits[1].action = 'drag'
  s.hits[1].offset = 48
  s.hits[2].action = 'rest'
  const a = render(s)
  assert.ok(sounds(slice(a.dry.body, s, 1.5, 2)))
  assert.ok(!slice(a.dry.body, s, 2, 3).some(Boolean))
  assert.ok(!slice(a.dry.front, s, 2, 3).some(Boolean))
  assert.ok(sounds(slice(a.dry.upper, s, 2, 2.48)))
  assert.ok(!slice(a.dry.upper, s, 2.48, 3).some(Boolean))
})

test('a sustained source crosses multiple bars without a retrigger or a three-beat timeout', () => {
  const s = bare(4)
  s.hits.forEach((h) => (h.action = 'hold'))
  s.hits[1].action = 'turn'
  const a = render(s)
  assert.ok(!slice(a.out, s, 0, 1).some(Boolean))
  assert.ok(sounds(slice(a.dry.front, s, 1, 2)))
  assert.ok(!slice(a.dry.front, s, 2, 16).some(Boolean))
  for (let i = 2; i < 16; i++) assert.ok(sounds(slice(a.dry.body, s, i, i + 1)), 'beat ' + i)
  assert.ok(sounds(slice(a.dry.upper, s, 15, 16)))
})

test('sample double retriggers the raw onset, cut truncates, and a drag crosses the wrap', () => {
  const s = bare()
  s.bpm = 187
  const source = Float32Array.from({ length: s.sr }, (_, i) => 0.4 * Math.cos(0.025 * i))
  s.clip = encode(source, s.sr, 'raw test tone')
  s.voice.routing = 'joint'
  for (const h of s.hits) h.source = 'sample'
  s.hits[0].action = 'rest'
  s.hits[1].action = 'double'
  s.hits[1].offset = 11
  s.hits[2].action = 'cut'
  s.hits[3].action = 'drag'
  const a = render(s)
  const sample = a.dry.sample
  const first = a.events[1].start
  const second = frame(ticks + 11 + (ticks - 11) / 2, s.sr, s.bpm)
  assert.ok(matches(sample.subarray(first, first + 64), source.subarray(0, 64)))
  assert.ok(
    matches(
      sample.subarray(second, second + 64),
      source.slice(0, 64).map((x) => x * 0.9),
    ),
  )
  assert.equal(sample[second - 1], 0)
  assert.ok(!slice(sample, s, 2.43, 3).some(Boolean))
  const carried = sample.length - a.events[3].start
  assert.ok(matches(sample.subarray(0, 256), source.subarray(carried, carried + 256)))
  assert.ok(!slice(sample, s, 0.5, 1).some(Boolean))
  assert.ok(!a.dry.bus.some(Boolean))
})

test('even the shortest six-way upper roll has six audible tapered slices and stable lows', () => {
  for (const color of ['zaag', 'krach'] as const) {
    const s = bare()
    s.bpm = 250
    s.voice = defaultVoice(color)
    const h = s.hits[0]
    h.offset = 72
    h.length = 0.12
    h.repeats = 6
    const plain = render(s)
    h.action = 'upper'
    const rolled = render(s)
    assert.ok(matches(rolled.dry.body, plain.dry.body))
    assert.ok(matches(rolled.dry.front, plain.dry.front))
    const at = (i: number) => frame(h.offset + (i * (ticks - h.offset) * h.length) / h.repeats, s.sr, s.bpm)
    for (let j = 0; j < h.repeats; j++) {
      const x = rolled.dry.upper.subarray(at(j), at(j + 1))
      assert.ok(sounds(x), color + ' slice ' + j)
      assert.ok(x[0] === 0 && x.at(-1) === 0)
    }
    h.action = 'plain'
    assert.ok(matches(render(s).out, plain.out))
  }
})

test('vowel comparisons preserve all non-turn hits and the stationary front before audition trims', () => {
  for (const color of ['zaag', 'krach'] as const) {
    const ref = render(experiment('vowel', 0, color))
    for (let i = 1; i < trials.vowel.length; i++) {
      const s = experiment('vowel', i, color)
      const current = render(s)
      assert.ok(matches(current.dry.front, ref.dry.front))
      for (const [j, h] of s.hits.entries()) {
        const equal = matches(slice(current.out, s, j, j + 1), slice(ref.out, s, j, j + 1))
        assert.equal(equal, h.action !== 'turn', color + ' ' + trials.vowel[i] + ' beat ' + j)
      }
    }
  }
})
