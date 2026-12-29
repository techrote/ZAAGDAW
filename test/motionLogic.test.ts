import assert from 'node:assert/strict'
import test from 'node:test'
import {
  MotionLogic,
  motionDefaults,
  tiltPoint,
  type MotionFrame,
  type MotionSettings,
} from '../src/motionLogic.ts'

const neutral: MotionFrame = {
  seq: 0,
  ms: 0,
  epoch: 1,
  ready: true,
  pitch: 0,
  roll: 0,
  gx: 0,
  gy: 0,
  gz: 0,
  accel: 1,
  left: false,
  right: false,
}
const linear = { ...motionDefaults, deadzone: 0, smoothing: 0, curve: 1 }
const move = (x: number, y: number) => ({ kind: 'move', x, y })
const release = { kind: 'release' }
const touch = (side: 'left' | 'right', action: string, down: boolean) => ({ kind: 'touch', side, action, down })
const near = (value: number, expected: number) =>
  assert.ok(Math.abs(value - expected) < 1e-8, value + ' vs ' + expected)

function rig(settings: Partial<MotionSettings> = {}) {
  const m = new MotionLogic()
  m.configure({ ...linear, ...settings })
  let f = neutral
  const send = (data: Partial<MotionFrame> = {}, dt = 8) => {
    f = { ...f, ms: f.ms + dt, seq: f.seq + 1, ...data }
    return m.feed(f, f.ms)
  }
  m.arm(true)
  send()
  return { m, send }
}

test('Tilt axes have independent physical dead zones, response, sensitivity and hard limits', () => {
  const s = { ...linear, deadzone: 3, curve: 2, sensitivity: 2 }
  const view = (roll: number, pitch: number) => tiltPoint({ ...neutral, roll, pitch }, s)
  assert.deepEqual(view(3, -3), { x: 0.5, y: 0.5 })
  assert.deepEqual(view(-9, 15), { x: 0.375, y: 1 })
  assert.deepEqual(view(80, -90), { x: 1, y: 0 })
  assert.deepEqual(view(357, -359), { x: 0.5, y: 0.5 })
})

test('Clutch picks up at the current mix, reaches both limits and can regrip at any angle', () => {
  const { m, send } = rig()
  m.arm(true, 0.75, 0.25)
  assert.deepEqual(send({ roll: 15, pitch: -10 }), [])
  assert.deepEqual(send({ left: true }), [])
  assert.equal(m.state.active, true)
  assert.deepEqual(send({ roll: 30, pitch: -25 }), [move(0.875, 0.125)])
  assert.deepEqual(send({ roll: 45, pitch: -40 }), [move(1, 0)])
  assert.deepEqual(send({ roll: -15, pitch: 20 }), [move(0, 1)])
  assert.deepEqual(send({ left: false }), [release])
  assert.deepEqual(send({ roll: 60, pitch: -25 }), [])
  assert.deepEqual(send({ left: true }), [])
  assert.deepEqual(send({ roll: 75, pitch: -40 }), [move(0.5, 0.5)])
  assert.deepEqual(m.arm(false), [release])
  assert.deepEqual(send({ right: true, roll: 90 }), [])
  m.arm(true)
  assert.deepEqual(send(), [])
  assert.equal(m.state.active, false)
})

test('Always-on motion and recenter are silent at pickup even at a noncentral value', () => {
  const { m, send } = rig({ left: 'off' })
  m.arm(true, 0.25, 0.75)
  assert.deepEqual(send({ roll: 179 }), [])
  assert.deepEqual(send({ roll: -166 }), [move(0.625, 0.75)])
  assert.deepEqual(send({ epoch: 2, roll: 0, pitch: 0 }), [release])
  assert.deepEqual(send(), [])
  assert.deepEqual(m.state, { armed: true, active: true, ready: true, x: 0.625, y: 0.75 })
  assert.deepEqual(send({ roll: -30, pitch: 30 }), [move(0, 1)])
})

test('Drawing uses absolute calibrated angles, including the first point after every lift', () => {
  const { m, send } = rig({ mode: 'rate', draw: true, smoothing: 45, flick: true })
  m.arm(true, 0.99, 0.01)
  assert.deepEqual(send({ roll: -15, pitch: 15, left: true }), [move(0.25, 0.75)])
  assert.deepEqual(send({ gz: 240 }), [])
  assert.deepEqual(send({ left: false }), [release])
  assert.deepEqual(send({ roll: 0, pitch: 0, left: true }), [move(0.5, 0.5)])
})

test('Time-based smoothing is invariant to report subdivision and rate mode stops at neutral', () => {
  function value(dt: number) {
    const { m, send } = rig({ left: 'off', smoothing: 40 })
    for (let t = 0; t < 80; t += dt) send({ roll: 30 }, dt)
    return m.state.x
  }
  near(value(8), 1 - Math.exp(-2) / 2)
  near(value(16), value(8))
  const { m, send } = rig({ mode: 'rate', deadzone: 2 })
  send({ left: true })
  for (let i = 0; i < 5; i++) send({ pitch: 30, roll: -16 }, 32)
  near(m.state.x, 0.4)
  near(m.state.y, 0.7)
  for (let i = 0; i < 30; i++) assert.deepEqual(send({ pitch: -1, roll: 1 }), [])
  assert.deepEqual(send({ pitch: 30, roll: 30 }, 240), [release])
  assert.equal(m.state.active, false)
  near(m.state.x, 0.4)
  near(m.state.y, 0.7)
})

test('Touch actions have paired edges even across remap, fault, and unplug while held', () => {
  const { m, send } = rig({ left: 'gate', right: 'macro' })
  const gate = (down: boolean) => touch('left', 'gate', down)
  const macro = (down: boolean) => touch('right', 'macro', down)
  assert.deepEqual(send({ left: true, right: true }), [gate(true), macro(true)])
  assert.deepEqual(send(), [])
  assert.deepEqual(send({ left: false }), [gate(false)])
  assert.deepEqual(m.configure({ right: 'note' }), [macro(false)])
  assert.equal(m.state.ready, true)
  assert.deepEqual(send(), [])
  send({ right: false })
  assert.deepEqual(send({ right: true }), [touch('right', 'note', true)])
  assert.deepEqual(send({ ready: false }), [touch('right', 'note', false)])
  assert.deepEqual(send({ ready: true, left: true }), [])
  send({ left: false, right: false })
  assert.deepEqual(send({ left: true }), [gate(true)])
  assert.deepEqual(m.reset(), [gate(false)])
  assert.deepEqual(m.reset(), [])
  assert.equal(m.state.armed, false)
  assert.equal(m.state.ready, false)
})

test('Write receives held values on press and expiry releases the axes before stopping Write', () => {
  const { m, send } = rig({ left: 'write', right: 'recenter' })
  assert.deepEqual(send({ roll: 15 }), [move(0.75, 0.5)])
  assert.deepEqual(send({ left: true }), [touch('left', 'write', true), move(0.75, 0.5)])
  assert.deepEqual(send({ right: true }), [touch('right', 'recenter', true)])
  assert.deepEqual(send({ right: false }), [touch('right', 'recenter', false)])
  assert.deepEqual(m.tick(190), [release, touch('left', 'write', false)])
  assert.deepEqual(m.tick(202), [])
  assert.deepEqual(send({ roll: -30, left: true }, 220), [])
  assert.equal(m.state.x, 0.75)
})

test('Delayed, duplicate and out-of-order frames cannot replay a note or keep it alive', () => {
  const m = new MotionLogic()
  m.arm(true)
  m.feed(neutral, 0)
  const press = { ...neutral, seq: 1, ms: 8, right: true }
  assert.deepEqual(m.feed(press, 8), [touch('right', 'note', true)])
  assert.deepEqual(m.feed(neutral, 90), [])
  assert.deepEqual(m.feed(press, 140), [])
  assert.deepEqual(m.tick(159), [touch('right', 'note', false)])
  // USB backlog arrives after a main thread stall.
  assert.deepEqual(m.feed({ ...neutral, seq: 2, ms: 16 }, 510), [])
  assert.deepEqual(m.feed({ ...press, seq: 3, ms: 24 }, 510), [])
  assert.equal(m.state.ready, false)
  assert.deepEqual(m.feed({ ...press, seq: 64, ms: 512 }, 515), [])
  assert.equal(m.state.ready, true)
  assert.deepEqual(m.feed({ ...neutral, seq: 65, ms: 520 }, 522), [])
  assert.deepEqual(m.feed({ ...press, seq: 66, ms: 528 }, 530), [touch('right', 'note', true)])
  assert.deepEqual(m.feed({ ...press, seq: 67, ms: 536, roll: NaN }, 536), [touch('right', 'note', false)])
})

test('Sequence and sensor time can wrap without dropping a held note', () => {
  const m = new MotionLogic()
  m.arm(true)
  m.feed({ ...neutral, seq: 0xfffffffe, ms: 0xfffffff0 }, 8)
  const down = { ...neutral, seq: 0xffffffff, ms: 0xfffffff8, right: true }
  assert.deepEqual(m.feed(down, 16), [touch('right', 'note', true)])
  assert.deepEqual(m.feed({ ...neutral, right: true }, 24), [])
  assert.deepEqual(m.feed({ ...neutral, seq: 1, ms: 8 }, 32), [touch('right', 'note', false)])
})

test('Flick listens for an isolated twist with release and cooldown, leaving tilt untouched', () => {
  const { m, send } = rig({ flick: true })
  assert.deepEqual(send({ gz: 250 }), [])
  assert.deepEqual(send({ left: true }), [])
  send({ gz: 0 })
  assert.deepEqual(send({ gz: 160, gx: 195 }), [])
  send({ gz: 0, gx: 0 })
  assert.deepEqual(send({ gz: -160 }), [{ kind: 'flick', strength: 0.5 }])
  assert.deepEqual(send({ gz: -190 }), [])
  send({ gz: 0 })
  assert.deepEqual(send({ gz: 225 }), [])
  for (let i = 0; i < 30; i++) send({ gz: 0 })
  assert.deepEqual(send({ gz: 385 }), [{ kind: 'flick', strength: 1 }])
  assert.equal(m.state.x, 0.5)
  assert.equal(m.state.y, 0.5)
})
