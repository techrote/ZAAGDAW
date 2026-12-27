import test from 'node:test'
import assert from 'node:assert/strict'
import { solve, defaultHarmony, chordNames, propose } from '../src/harmony.ts'
import { renderSupport, defaultSupport } from '../src/support.ts'
import type { Support } from '../src/support.ts'

const midi = (hz: number) => Math.round(69 + 12 * Math.log2(hz / 440))
const sound = (x: Float32Array) => x.some((v) => Math.abs(v) > 0.005)

test('triads have three distinct voices, ascending within range, including enharmonic names', () => {
  const h = defaultHarmony(1)
  for (const [i, symbol] of chordNames.entries()) {
    const [v] = solve({ ...h, regions: [{ ...h.regions[0], symbol }] })
    assert.ok(v.midi[0] >= h.low && v.midi[2] <= h.high)
    assert.ok(v.midi[0] < v.midi[1] && v.midi[1] < v.midi[2])
    assert.deepEqual(v.hz.map(midi), v.midi)
    const steps = v.midi.map((k) => (k + 120 - i) % 12).sort((a, b) => a - b)
    assert.deepEqual(steps, i < 12 ? [0, 4, 7] : [0, 3, 7])
  }
  const equivalent = ['Dbm', 'C#m', 'D♭m', 'C♯m'].map((symbol) =>
    solve({ ...h, regions: [{ ...h.regions[0], symbol }] }),
  )
  for (const chord of equivalent) assert.deepEqual(chord, equivalent[0])
  h.regions[0].symbol = 'G9'
  assert.throws(() => solve(h), /Bar 1 needs a triad/)
})

test('a pinned last bar influences the first across the seam', () => {
  const h = defaultHarmony(8)
  // Two consecutive copies of Fm across the wrap should retain the exact keys.
  h.regions[7].pin = [53, 56, 60]
  const low = solve(h)
  h.regions[7].pin = [65, 68, 72]
  const high = solve(h)
  assert.deepEqual(high[7].midi, [65, 68, 72])
  assert.deepEqual(low[7].midi, [53, 56, 60])
  assert.deepEqual(low[0].midi, low[7].midi)
  assert.deepEqual(high[0].midi, high[7].midi)
  assert.match(high[0].reason, /3 held.*wrap/)
})

test('conflicting pins, inversions, register or tuning fail with actionable errors', () => {
  const h = defaultHarmony(4)
  h.regions[2].pin = [48, 52, 55]
  h.regions[2].inversion = 2
  assert.throws(() => solve(h), /Bar 3.*Pinned keys conflict/)
  h.regions[2].pin = null
  assert.equal(solve(h)[2].midi[0] % 12, 7)
  assert.throws(() => solve({ ...h, high: 50 }), /Bar 1.*Widen the register/)
  assert.throws(() => solve({ ...h, tuning: [] }), /12 tuning/)
  assert.throws(() => solve({ ...h, bass: 'xyz' as 'pedal' }), /bass policy/)
})

test('seeded suggestions preserve locks, pins and landing, while leaving the input intact', () => {
  const h = defaultHarmony(8)
  h.regions[1].locked = true
  h.regions[3].pin = [49, 53, 56]
  h.regions[7].locked = false
  const snapshot = structuredClone(h)
  const a = propose(h, 71),
    b = propose(h, 72)
  assert.deepEqual(h, snapshot)
  assert.deepEqual(a, propose(h, 71))
  assert.notDeepEqual(a, b)
  for (const i of [0, 1, 3, 7]) assert.deepEqual(a.regions[i], h.regions[i])
  assert.notEqual(a.regions[2].symbol, h.regions[2].symbol)
  a.regions[3].pin![0] = 60
  assert.deepEqual(h, snapshot)
  assert.throws(() => propose(defaultHarmony(2), 42), /Unlock/)
})

test('bass policies and per-class/region tuning remain independent', () => {
  const h = defaultHarmony(4)
  h.regions[1].inversion = 2
  const pedal = solve(h)
  const root = solve({ ...h, bass: 'root' })
  const inverted = solve({ ...h, bass: 'inversion' })
  const stepped = solve({ ...h, bass: 'steps' })
  assert.deepEqual(
    pedal.map((v) => midi(v.bassHz)),
    [29, 29, 29, 29],
  )
  assert.deepEqual(
    root.map((v) => midi(v.bassHz) % 12),
    [5, 1, 0, 5],
  )
  assert.deepEqual(
    stepped.map((v) => midi(v.bassHz) % 12),
    [5, 5, 0, 5],
  )
  assert.equal(midi(inverted[1].bassHz) % 12, 8)
  assert.deepEqual(
    root.map((v) => v.hz),
    pedal.map((v) => v.hz),
  )
  assert.ok(pedal[0].rising![6] > pedal[0].falling![6])
  h.tuning[5] = 12
  h.regions[0].cents = -17
  const v = solve(h)[0]
  const pitch = v.hz[v.midi.findIndex((m) => m % 12 === 5)]
  assert.ok(
    Math.abs(1200 * Math.log2(pitch / pedal[0].hz[pedal[0].midi.findIndex((m) => m % 12 === 5)]) + 5) < 1e-8,
  )
  assert.ok(Math.abs(1200 * Math.log2(v.bassHz / pedal[0].bassHz) - 12) < 1e-8)
})

function fixture(sr = 48000) {
  const chords = solve(defaultHarmony(4))
  const beat = sr / 3
  const events = Array.from({ length: 16 }, (_, i) => ({
    start: i * beat,
    frames: beat,
    bar: i >> 2,
    beat: i % 4,
    reply: i === 8,
    velocity: i === 8 ? 0 : 1,
    curve: [0.2, 0.85, 0.4, 0.5],
    body: 1,
  }))
  const make = (settings: Partial<Support> = {}, seed = 12) =>
    renderSupport({ ...defaultSupport(), ...settings }, chords, events, sr, 16 * beat, seed)
  return { beat, events, make }
}

test('lead is the identical answer one beat earlier, even across a chord change', () => {
  const { make, beat } = fixture()
  const lead = make({ phrase: 'lead' }),
    reply = make({ phrase: 'answer' })
  const motif = reply.pluck.subarray(8 * beat, 9 * beat)
  assert.ok(sound(motif))
  assert.deepEqual(lead.pluck.subarray(7 * beat, 8 * beat), motif)
  assert.ok(!reply.sub.subarray(8 * beat, 9 * beat).some(Boolean))
  assert.ok(!reply.pluck.subarray(0, 8 * beat).some(Boolean))
  assert.ok(!reply.pluck.subarray(9 * beat).some(Boolean))
  assert.deepEqual(reply.pad, lead.pad)
  assert.deepEqual(reply.tick, lead.tick)
})

test('changing motif, colour or echo trajectory changes only the pluck', () => {
  const { make, events } = fixture(44100)
  const base = make()
  for (const settings of [
    { motif: [1, 1, 1, 1] },
    { timbre: 'brass' },
    { timbre: 'whistle' },
    { phrase: 'offbeat' },
  ] as Partial<Support>[]) {
    const v = make(settings)
    assert.notDeepEqual(v.pluck, base.pluck)
    assert.deepEqual(v.pad, base.pad)
    assert.deepEqual(v.sub, base.sub)
    assert.deepEqual(v.tick, base.tick)
  }
  const echo = make({ phrase: 'echo' })
  events[8].curve = [0.9, 0.1, 0.9, 0.2]
  assert.notDeepEqual(make({ phrase: 'echo' }).pluck, echo.pluck)
  assert.deepEqual(make().pluck, base.pluck)
})

test('rests advance the bass phase, all stems are reproducible and levels can reach true silence', () => {
  const { make, beat, events } = fixture()
  const first = make()
  assert.deepEqual(first, make())
  assert.notDeepEqual(first.tick, make({}, 99).tick)
  events[8].velocity = 1
  const full = make()
  assert.ok(sound(full.sub.subarray(8 * beat, 9 * beat)))
  events[8].body = 0
  assert.deepEqual(make().sub, first.sub)
  assert.deepEqual(first.sub.subarray(9 * beat), full.sub.subarray(9 * beat))
  for (const x of Object.values(first)) {
    assert.equal(x.length, 16 * beat)
    assert.ok(sound(x) && x.every(Number.isFinite))
    assert.ok(x[0] === 0 && x[x.length - 1] === 0)
  }
  const quiet = make({ pluck: 0, sub: 0, pad: 0, tick: 0 })
  for (const x of Object.values(quiet)) assert.ok(!x.some(Boolean))
})
