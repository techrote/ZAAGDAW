import test from 'node:test'
import assert from 'node:assert/strict'
import { LiveEngine } from '../src/liveEngine.ts'
import { liveBacking, liveCurve, livePlan, type LiveClock } from '../src/livePlan.ts'
import { create, hit, type Score } from '../src/score.ts'
import { render } from '../src/engine.ts'

const sr = 48000
function scene() {
  const q = create()
  q.bpm = 160
  q.sr = sr
  q.hits = q.hits.map((_, i) => hit(i, 'rest'))
  return q
}
function clock(s: Score, opts: Partial<LiveClock> = {}): LiveClock {
  return {
    plan: livePlan(s),
    first: 0,
    when: 0,
    offset: 0,
    end: (60 * s.hits.length) / s.bpm,
    loop: false,
    ...opts,
  }
}
function play(s: Score, c: LiveClock = clock(s)) {
  const voice = new LiveEngine(s.sr)
  voice.message({ kind: 'clock', clock: c })
  return voice
}
function read(engine: LiveEngine, start: number, length: number) {
  const out = new Float32Array(length).fill(NaN)
  for (let i = 0; i < length; i += 128) engine.render(out.subarray(i, i + 128), start + i)
  assert.ok(out.every(Number.isFinite))
  return out
}
function rms(x: Float32Array) {
  return Math.sqrt(x.reduce((p, v) => p + v * v, 0) / x.length)
}
function onsets(out: Float32Array, expected: number[]) {
  for (const frame of expected) {
    const start = Math.max(0, frame - 256)
    const first = out.subarray(start, frame + 12).findIndex((x) => Math.abs(x) > 1e-8) + start
    assert.ok(first >= frame && first <= frame + 3, 'Expected onset at ' + frame + ', got ' + first)
    assert.ok(rms(out.subarray(frame, frame + 512)) > 0.03)
  }
}

for (const rate of [44100, 48000] as const)
  test('Live clock aligns offsets, double retriggers, silence and held tails at ' + rate, () => {
    const s = scene()
    s.sr = rate
    s.bpm = 173
    s.hits[0] = { ...hit(0, 'double'), offset: 17, length: 0.8, tail: 0.67, body: 0.63 }
    s.hits[2] = hit(2, 'turn')
    s.hits[3] = hit(3, 'hold')
    s.hits[4] = { ...hit(4), source: 'sample' }
    const f = (rate * 60) / s.bpm
    const start = 251
    const c = clock(s, { when: start / rate })
    assert.deepEqual(
      c.plan.events.map((e) => e.i),
      [0, 0, 2],
    )
    const out = read(play(s, c), 0, start + Math.ceil(f * 4.5))
    const offset = 17 / 96
    onsets(
      out,
      [offset, offset + 0.4 * (1 - offset), 2].map((x) => Math.ceil(start + x * f)),
    )
    assert.ok(out.subarray(start + Math.ceil(f), start + Math.floor(2 * f)).every((x) => x === 0))
    assert.ok(rms(out.subarray(start + Math.ceil(3.3 * f), start + Math.floor(3.9 * f))) > 0.04)
    assert.ok(out.subarray(start + Math.ceil(4.2 * f)).every((x) => x === 0))
  })

test('Only the selected range loops. Seek and pause also cancel pending starts.', () => {
  const s = scene(),
    beat = 60 / s.bpm,
    f = beat * sr
  s.hits[0] = hit(0)
  s.hits[6] = { ...hit(6), offset: 24, length: 0.51 }
  s.hits[8] = hit(8)
  const when = 353
  const c = clock(s, { first: 4 * beat, end: 8 * beat, offset: 5.5 * beat, when: when / sr, loop: true })
  const e = play(s, c)
  const output = read(e, 0, when + 10 * f)
  onsets(
    output,
    [0.75, 4.75, 8.75].map((x) => when + x * f),
  )
  for (const i of [2, 6]) assert.ok(output.subarray(when + i * f, when + (i + 2) * f).every((x) => !x))
  const seek = output.length + 517
  e.message({ kind: 'clock', clock: clock(s, { when: seek / sr, offset: 0 }) })
  const restart = read(e, output.length, 2000)
  onsets(restart, [517])
  e.message({ kind: 'clock', clock: clock(s, { when: (seek + 4000) / sr }) })
  e.message({ kind: 'pause' })
  assert.ok(
    read(e, output.length + 2000, 5500)
      .subarray(-3500)
      .every((x) => !x),
  )
})

test('Held live input overrides local lanes until released, then uses the newest drawing', () => {
  const s = scene()
  s.hits[0] = hit(0)
  s.hits[1] = hit(1, 'hold')
  s.levels.front = s.levels.upper = s.levels.aux = 0
  s.hits[0].lanes = { body: { points: [0, 0], fade: 0 } }
  s.hits[1].lanes = { body: { points: [0.6, 0.6], fade: 28 } }
  const handover = liveCurve(s, 1, 'body')
  assert.equal(handover[0], 0)
  assert.ok(Math.abs(handover.at(-1)! - 0.6) < 1e-6)
  const e = play(s)
  e.message({ kind: 'shared', key: 'body', value: 0.4 })
  assert.equal(rms(read(e, 0, 2400)), 0)
  e.message({ kind: 'touch', key: 'body', value: 1 })
  assert.ok(rms(read(e, 2400, 2400)) > 0.08)
  e.message({ kind: 'curve', i: 0, key: 'body', curve: new Float32Array([0.2, 0.2]) })
  assert.ok(rms(read(e, 4800, 2400)) > 0.08)
  e.message({ kind: 'release', key: 'body' })
  const restored = rms(read(e, 7200, 6400).subarray(-1600))
  assert.ok(restored > 0.018 && restored < 0.055)
  const next = read(e, 13600, 9000)
  assert.ok(rms(next.subarray(-2400)) > restored * 2)
  assert.deepEqual(s.hits[0].lanes.body!.points, [0, 0])
})

test('MIDI keys play alongside the scene. Pause releases the scene without stopping held keys.', () => {
  const s = scene()
  s.hits[0] = hit(0)
  const keys = new LiveEngine(sr),
    combined = play(s),
    solo = play(s)
  for (const e of [keys, combined]) {
    e.message({ kind: 'patch', voice: s.voice, bpm: s.bpm, aux: s.aux })
    e.message({ kind: 'on', note: 35, id: 3, velocity: 82 })
    e.message({ kind: 'bend', value: 1 })
  }
  const lead = read(solo, 0, 3200),
    midi = read(keys, 0, 3200),
    together = read(combined, 0, 3200)
  assert.ok(rms(midi) > 0.05 && rms(lead) > 0.05)
  for (let i = 0; i < together.length; i++)
    assert.ok(Math.abs(together[i] - Math.min(1, Math.max(-1, lead[i] + midi[i]))) < 2e-6)
  combined.message({ kind: 'pause' })
  const tail = read(combined, 3200, 4000),
    reference = read(keys, 3200, 4000)
  assert.deepEqual(tail.subarray(-1300), reference.subarray(-1300))
  combined.message({ kind: 'off', id: 3 })
  assert.ok(
    read(combined, 7200, 4000)
      .subarray(-1200)
      .every((x) => !x),
  )
  keys.message({ kind: 'panic' })
  assert.ok(read(keys, 7200, 256).every((x) => !x))
})

test('Live backing carries only the post-duck supporting parts and sample at their saved mix levels', () => {
  const s = create()
  s.levels.pad = 0.56
  s.levels.tick = 0.1
  s.levels.pluck = 0.93
  const stems = render(s)
  const x = liveBacking(s, stems)
  assert.equal(x.length, stems.out.length)
  assert.ok(rms(x) > 0)
  for (let i = 0; i < x.length; i += 73) {
    let sum = 0
    for (const key of ['pad', 'tick', 'pluck', 'sub', 'sample'] as const)
      sum += s.levels[key] * stems.stems[key][i]
    assert.ok(Math.abs(x[i] - sum * 10 ** (s.master / 20)) < 1e-6)
  }
})
