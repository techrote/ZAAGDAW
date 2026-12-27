import assert from 'node:assert/strict'
import test from 'node:test'
import { render, slice } from '../src/engine.ts'
import { solve, defaultHarmony } from '../src/harmony.ts'
import { create } from '../src/score.ts'
import { renderSupport, defaultSupport, type Support } from '../src/support.ts'

function call(sr: number, overrides: Partial<Support> = {}, seed = 42) {
  const s: Support = { ...defaultSupport(), timbre: 'reed', pluck: 1, decay: 1, spread: 0.72, ...overrides }
  const beat = sr / 2
  const chords = solve(defaultHarmony(1))
  const event = {
    start: 0,
    frames: beat,
    bar: 0,
    beat: 0,
    reply: true,
    velocity: 1,
    curve: [0.1, 0.8, 0.4, 0.15],
  }
  const { pluck } = renderSupport(s, chords, [event], sr, beat, seed)
  return pluck
}

test('reed leads with the same phrase, transposes with its destination and leaves the kick intact', () => {
  const s = create()
  s.support.timbre = 'reed'
  s.support.phrase = 'answer'
  const marker = s.hits.findIndex((h) => h.action === 'reply')
  assert.ok(marker > 0)
  const a = render(s)
  const phrase = slice(a.dry.pluck, s, marker, marker + 1)
  assert.ok(phrase.some((x) => Math.abs(x) > 0.1))
  s.support.phrase = 'lead'
  const b = render(s)
  assert.deepEqual(slice(b.dry.pluck, s, marker - 1, marker), phrase)
  assert.ok(!slice(b.dry.pluck, s, marker, marker + 1).some(Boolean))
  for (const lane of ['front', 'body', 'upper', 'tick', 'pad', 'sub'] as const)
    assert.deepEqual(a.dry[lane], b.dry[lane])
  s.harmony.regions[Math.floor(marker / 4)].cents = 50
  assert.notDeepEqual(render(s).dry.pluck, b.dry.pluck)
})

test('seeded reed articulations follow the echo, spread, decay and voice level', () => {
  const x = call(48000)
  assert.deepEqual(x, call(48000))
  assert.notDeepEqual(x, call(48000, {}, 108))
  assert.notDeepEqual(x, call(48000, { spread: 0 }))
  for (const timbre of ['pluck', 'brass', 'whistle'] as const) assert.notDeepEqual(x, call(48000, { timbre }))
  const echo = call(48000, { phrase: 'echo' })
  assert.deepEqual(echo, call(48000, { motif: [1, 6, 3, 1] }))
  const short = call(48000, { decay: 0 })
  assert.ok(short.findLastIndex(Boolean) < x.findLastIndex(Boolean) - 2000)
  assert.ok(!call(48000, { pluck: 0 }).some(Boolean))
  for (const sr of [44100, 48000])
    for (const degree of [0, 7]) {
      const v = call(sr, { spread: 1, motif: [degree, degree, degree, degree] })
      assert.ok(v.every((y) => Number.isFinite(y) && Math.abs(y) < 0.8))
      for (const time of [0, 3, 5, 8, 12]) {
        const index = Math.round((v.length * time) / 12)
        if (index > 0) assert.ok(v[index - 1] === 0)
        if (index < v.length) assert.ok(v[index] === 0)
      }
    }
})

// An isolated offbeat lets the tongue catch the note before it releases.
// Measure a few frequencies directly rather than depending on FFT bin width.
test('the reed scoops into a stable tuned core with audible higher partials', () => {
  for (const sr of [44100, 48000]) {
    const x = call(sr, { phrase: 'offbeat', motif: [0, 0, 0, 0] }).subarray(sr / 4)
    const hz = solve(defaultHarmony(1))[0].rising![0] / 2
    function amplitude(f: number, from = 0.24, to = 0.61) {
      let a = 0,
        b = 0,
        n = 0
      for (let i = Math.ceil(from * x.length); i < to * x.length; i++) {
        const phase = (2 * Math.PI * i * f) / sr
        a += x[i] * Math.cos(phase)
        b += x[i] * Math.sin(phase)
        n++
      }
      return (2 * Math.hypot(a, b)) / n
    }
    assert.ok(amplitude(0.77 * hz, 0.005, 0.12) > amplitude(hz, 0.005, 0.12))
    assert.ok(amplitude(hz) > 2 * amplitude(0.77 * hz))
    for (const k of [1, 3, 5]) assert.ok(amplitude(k * hz) > 0.035)
  }
})
