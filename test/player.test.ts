import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { Player, type BufferView } from '../src/player.ts'

// A scheduled source can be stopped repeatedly until its end. Buffer copies,
// gain automation and disconnections are observable even before audio starts.
class Gain {
  value = 1
  events: { value: number; time: number }[] = []
  disconnected = false
  get gain() {
    return this
  }
  setValueAtTime(value: number, time: number) {
    this.events.push({ value, time })
  }
  linearRampToValueAtTime(value: number, time: number) {
    this.setValueAtTime(value, time)
  }
  cancelScheduledValues(time: number) {
    this.events = this.events.filter((e) => e.time < time)
  }
  connect() {}
  disconnect() {
    this.disconnected = true
  }
}
class Source {
  clock: Clock
  buffer!: AudioBuffer
  loopStart = 0
  loopEnd = 0
  constructor(clock: Clock) {
    this.clock = clock
  }
  onended: (() => void) | null = null
  level!: Gain
  loop = false
  when = 0
  offset = 0
  natural = Infinity
  stopAt = Infinity
  ended = false
  disconnected = false
  start(when = this.clock.currentTime, offset = 0, duration = Infinity) {
    this.when = when
    this.offset = offset
    this.natural = when + duration
  }
  stop(time = this.clock.currentTime) {
    this.stopAt = time
  }
  connect(level: Gain) {
    return (this.level = level)
  }
  disconnect() {
    this.disconnected = true
  }
}
class Clock {
  currentTime = 0
  sources: Source[] = []
  copies = 0
  createBuffer(numberOfChannels: number, length: number, sampleRate: number) {
    this.copies++
    const data = Array.from({ length: numberOfChannels }, () => new Float32Array(length))
    return { sampleRate, numberOfChannels, length, getChannelData: (i: number) => data[i] }
  }
  createGain() {
    return new Gain()
  }
  createBufferSource() {
    const node = new Source(this)
    this.sources.push(node)
    return node
  }
  get latest() {
    return this.sources.at(-1)!
  }
  advance(to: number) {
    assert.ok(to >= this.currentTime)
    this.currentTime = to
    for (const s of this.sources) {
      if (!s.ended && Math.min(s.stopAt, s.natural) <= to) {
        s.ended = true
        s.onended?.()
      }
    }
  }
  get audible() {
    return this.sources.filter((s) => s.when <= this.currentTime && !s.ended && !s.disconnected)
  }
}
const original = globalThis.AudioContext
globalThis.AudioContext = Clock as unknown as typeof AudioContext
after(() => {
  globalThis.AudioContext = original
})
function view(sr = 48000, bpm = 180, start = 0, end = 16): BufferView {
  const at = (i: number) => Math.round((i * sr * 60) / bpm)
  return { sr, bpm, start: at(start), end: at(end), x: new Float32Array(at(end)), gain: 0.87 }
}
const at = (v: BufferView, i: number) => Math.round((i * v.sr * 60) / v.bpm)
function setup(v: BufferView, loop = true) {
  const p = new Player()
  p.loop = loop
  p.play(v)
  const clock = p.ctx as unknown as Clock
  return { p, clock, first: clock.latest }
}
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' != ' + b)

test('the same mid switches among mono and two stereo returns without losing the loop position', () => {
  const v = view(44100, 173, 4, 8)
  v.x[v.start] = 0.75
  const a = new Float32Array(v.x.length),
    b = new Float32Array(v.x.length)
  a[v.start] = 0.5
  b[v.start] = -0.25
  const { p, clock, first } = setup(v)
  assert.equal(first.buffer.numberOfChannels, 1)
  assert.deepEqual(first.buffer.getChannelData(0), v.x)
  clock.advance(first.when + 0.08)
  p.change({ ...v, side: a })
  const wide = clock.latest
  near(wide.offset * v.sr, v.start + (wide.when - first.when) * v.sr)
  near(wide.loopStart * v.sr, v.start)
  near(wide.loopEnd * v.sr, v.end)
  assert.equal(wide.buffer.numberOfChannels, 2)
  assert.equal(wide.buffer.getChannelData(0)[v.start], 1.25)
  assert.equal(wide.buffer.getChannelData(1)[v.start], 0.25)
  clock.advance(wide.when + 0.03)
  p.seek(v.end - 3)
  assert.equal(clock.latest.buffer, wide.buffer)
  near(clock.latest.offset * v.sr, v.end - 3)
  clock.advance(clock.latest.when + 6 / v.sr)
  near(p.position, v.start + 3)
  p.change({ ...v, side: b })
  const alternate = clock.latest.buffer
  assert.notEqual(alternate, wide.buffer)
  assert.equal(alternate.getChannelData(0)[v.start], 0.5)
  assert.equal(alternate.getChannelData(1)[v.start], 1)
  p.change(v)
  assert.equal(clock.latest.buffer, first.buffer)
  p.change({ ...v, side: a })
  assert.equal(clock.latest.buffer, wide.buffer)
  p.one(v.x, v.sr, 0.67, b)
  assert.equal(clock.latest.buffer, alternate)
  assert.equal(clock.copies, 3)
  assert.notEqual(p.audio(v.x, 48000, a), wide.buffer)
  assert.notEqual(p.audio(v.x.slice(), v.sr, b), alternate)
  assert.throws(() => p.play({ ...v, side: b.subarray(1) }), /frame counts/)
})

test('bar replacement inside the scheduling lead inherits a rounded boundary and its fade', () => {
  const a = view(44100, 173),
    b = view(),
    c = view(48000, 191)
  const { p, clock, first } = setup(a)
  clock.advance(0.1)
  p.change(b, true)
  const discarded = clock.latest,
    bar = first.when + at(a, 4) / a.sr
  near(discarded.when, bar)
  clock.advance(bar - 0.001)
  p.change(c, true)
  assert.equal(p.queued, true)
  assert.ok(discarded.disconnected && discarded.level.disconnected)
  near(clock.latest.when, bar)
  near(clock.latest.offset * c.sr, at(c, 4))
  near(first.stopAt, bar + 0.002)
  assert.equal(first.level.events.filter((e) => e.value === 0 && e.time >= bar - 0.0001).length, 1)
  clock.advance(bar)
  assert.equal(p.queued, false)
  near(p.position, at(c, 4))
  clock.advance(bar + 0.01)
  assert.deepEqual(clock.audible, [clock.latest])
})

test('rapid A/B cancels a queued bar and prior switches, then accepts a later bar edit', () => {
  const a = view(),
    b = view(44100, 149)
  const { p, clock, first } = setup(a)
  clock.advance(0.1)
  p.change(b, true)
  const old = clock.latest
  p.change(a)
  const instant = clock.latest
  assert.ok(old.disconnected)
  for (let i = 0; i < 15; i++) {
    clock.advance(clock.currentTime + 0.001)
    p.change(i % 2 ? a : b)
    near(clock.latest.when, instant.when)
  }
  assert.equal(clock.copies, 2)
  const active = clock.latest
  near(first.stopAt, active.when + 0.002)
  p.change(a, true)
  assert.equal(p.queued, true)
  const after = clock.latest
  near(after.when, active.when + at(b, 4) / b.sr - active.offset)
  clock.advance(active.when + 0.004)
  assert.deepEqual(clock.audible, [active])
  clock.advance(after.when + 0.01)
  assert.deepEqual(clock.audible, [after])
  near(p.position, at(a, 4) + 0.01 * a.sr)
  assert.ok(clock.sources.slice(0, -1).every((s) => s.disconnected && s.level.disconnected))
})

test('pause, seek and resume follow the displayed tempo and sample rate while queued', () => {
  const a = view(44100, 171),
    b = view(48000, 189)
  const { p, clock, first } = setup(a)
  clock.advance(first.when + at(a, 3) / a.sr)
  p.change(b, true)
  near(p.position, at(b, 3))
  p.pause()
  assert.ok(!p.running && !p.queued)
  near(p.position, at(b, 3))
  p.change(a)
  near(p.position, at(a, 3))
  p.play(a)
  near(clock.latest.offset * a.sr, at(a, 3))
  p.change(b, true)
  p.seek(at(b, 7))
  assert.ok(!p.queued && p.running)
  near(clock.latest.offset * b.sr, at(b, 7))
  clock.advance(clock.latest.when + 0.01)
  assert.deepEqual(clock.audible, [clock.latest])
})

test('a hit range wraps at its exclusive end, including across a bar edit', () => {
  const a = view(44100, 187, 5, 6),
    b = view(48000, 149, 5, 6)
  const { p, clock, first } = setup(a)
  const end = first.when + (a.end - a.start) / a.sr
  clock.advance(0.15)
  p.change(b, true)
  near(clock.latest.when, end)
  near(clock.latest.offset * b.sr, b.start)
  clock.advance(end)
  near(p.position, b.start)
  p.pause(true)
  near(p.position, b.start)
  p.seek(b.end)
  near(p.position, b.start)
  p.change(view())
  p.pause(true)
  assert.equal(p.position, 0)
})

test('disabling loop after repeated wraps finishes the current pass exactly once', () => {
  const v = view(48000, 180, 8, 12),
    duration = (v.end - v.start) / v.sr
  const { p, clock, first } = setup(v)
  let ends = 0
  p.onEnd = () => ends++
  clock.advance(first.when + 7.25 * duration)
  p.loop = false
  p.change(v)
  near(p.position, v.start + (v.end - v.start) / 4)
  assert.equal(clock.latest.loop, false)
  near(clock.latest.natural, first.when + 8 * duration)
  clock.advance(first.when + 8 * duration + 0.01)
  assert.ok(!p.running && !p.queued)
  assert.equal(ends, 1)
  assert.equal(p.position, v.start)
  assert.equal(clock.audible.length, 0)
})

test('late non-loop edits finish at the seam, and re-enabling loop carries on', () => {
  const v = view(48000, 180, 2, 3)
  for (const loop of [false, true]) {
    const { p, clock, first } = setup(v, false)
    clock.advance(first.natural - 0.01)
    p.loop = loop
    p.change({ ...v, gain: 0.7 }, true)
    assert.ok(clock.latest.when < first.natural)
    clock.advance(first.natural + 0.022)
    assert.equal(p.running, loop)
    if (loop) near(p.position, v.start + 0.022 * v.sr)
    else assert.equal(p.position, v.start)
    assert.equal(clock.audible.length, loop ? 1 : 0)
  }
})

test('stop before start, repeat shots, restart and stale ends leave no active sources', () => {
  const v = view()
  const { p, clock } = setup(v)
  let ends = 0
  p.onEnd = () => ends++
  p.change(v, true)
  p.pause(true)
  p.play(v)
  p.seek(at(v, 8))
  clock.advance(0.2)
  assert.deepEqual(clock.audible, [clock.latest])
  p.change(v, true)
  const hit = new Float32Array(8192)
  p.one(hit, v.sr)
  p.one(hit, v.sr)
  p.play(v, 0)
  clock.advance(2)
  assert.deepEqual(clock.audible, [clock.latest])
  assert.ok(p.running && !p.queued)
  p.pause(true)
  clock.advance(3)
  assert.ok(clock.sources.every((s) => s.disconnected && s.level.disconnected))
  assert.equal(ends, 0)
})
