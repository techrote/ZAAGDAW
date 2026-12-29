// Hardware time drives the curves. Host time is only used for detecting gaps
// and delayed reports. All outputs are normalized before the panel's ranges.
export type MotionFrame = {
  seq: number
  ms: number
  epoch: number
  ready: boolean
  pitch: number
  roll: number
  gx: number
  gy: number
  gz: number
  accel: number
  left: boolean
  right: boolean
}
const sides = ['left', 'right'] as const
type Side = (typeof sides)[number]
const actions = ['off', 'clutch', 'note', 'gate', 'write', 'macro', 'recenter'] as const
export type MotionAction = (typeof actions)[number]
export type MotionSettings = {
  mode: 'absolute' | 'rate'
  sensitivity: number
  deadzone: number
  curve: number
  smoothing: number
  left: MotionAction
  right: MotionAction
  flick: boolean
  draw?: boolean
}
export const motionDefaults: MotionSettings = {
  mode: 'absolute',
  sensitivity: 1,
  deadzone: 2,
  curve: 1.2,
  smoothing: 36,
  left: 'clutch',
  right: 'note',
  flick: false,
}
type Point = { x: number; y: number }
export type MotionEvent =
  | ({ kind: 'move' } & Point)
  | { kind: 'release' }
  | { kind: 'touch'; side: Side; action: MotionAction; down: boolean }
  | { kind: 'flick'; strength: number }

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
const bounded = (n: number, lo: number, hi: number, fallback: number) =>
  Number.isFinite(n) ? clamp(n, lo, hi) : fallback
const elapsed = (now: number, then: number) => (now - then) >>> 0
const timeout = 150

// The dead zone and exponent follow TiltMouse's mouse_motion axis law.
// Keep the fractional result. A full tilt maps to a musical limit or rate.
function axis(angle: number, s: MotionSettings) {
  const delta = (((angle % 360) + 540) % 360) - 180
  const span = Math.max(1, 30 / s.sensitivity - s.deadzone)
  return Math.sign(delta) * clamp((Math.abs(delta) - s.deadzone) / span) ** s.curve
}

export function tiltPoint(frame: MotionFrame, settings: MotionSettings): Point {
  return { x: 0.5 + 0.5 * axis(frame.roll, settings), y: 0.5 + 0.5 * axis(frame.pitch, settings) }
}

// Pick up wherever the player grips the board. Use the remaining distance to
// each limit separately so either extreme is reachable from any starting mix.
const sweep = (from: number, v: number) => from + v * (v < 0 ? from : 1 - from)

export class MotionLogic {
  private settings = { ...motionDefaults }
  private armed = false
  private ready = false
  private previous?: MotionFrame
  private arrival = 0
  private lag = 0
  private held = { left: false, right: false }
  private waitForLift = { left: true, right: true }
  private position: Point = { x: 0.5, y: 0.5 }
  private grip?: Point & { pitch: number; roll: number }
  private velocity = { x: 0, y: 0 }
  private sent?: Point
  private flickReady = false
  private flickAt?: number

  get state() {
    return { armed: this.armed, ready: this.ready, active: !!this.grip, ...this.position }
  }

  private lift(events: MotionEvent[]) {
    if (this.sent) events.push({ kind: 'release' })
    this.grip = this.sent = undefined
    this.flickReady = false
    this.velocity = { x: 0, y: 0 }
  }

  private touch(side: Side, down: boolean, events: MotionEvent[]) {
    if (down === this.held[side]) return
    this.held[side] = down
    const action = this.settings[side]
    if (action !== 'off' && action !== 'clutch') events.push({ kind: 'touch', action, side, down })
  }

  private release() {
    const events: MotionEvent[] = []
    this.lift(events)
    for (const side of sides) {
      this.touch(side, false, events)
      this.waitForLift[side] = !this.ready || !!this.previous?.[side]
    }
    return events
  }

  configure(settings: Partial<MotionSettings>) {
    const events = this.release()
    const next = { ...this.settings, ...settings }
    this.settings = {
      mode: next.mode === 'rate' ? 'rate' : 'absolute',
      sensitivity: bounded(next.sensitivity, 0.25, 4, motionDefaults.sensitivity),
      deadzone: bounded(next.deadzone, 0, 12, motionDefaults.deadzone),
      curve: bounded(next.curve, 0.25, 3, motionDefaults.curve),
      smoothing: bounded(next.smoothing, 0, 500, motionDefaults.smoothing),
      left: actions.includes(next.left) ? next.left : 'off',
      right: actions.includes(next.right) ? next.right : 'off',
      flick: next.flick === true,
      draw: next.draw === true,
    }
    return events
  }

  arm(on: boolean, x = this.position.x, y = this.position.y) {
    const events = this.release()
    this.armed = on
    if (on) this.position = { x: bounded(x, 0, 1, 0.5), y: bounded(y, 0, 1, 0.5) }
    return events
  }

  reset() {
    this.armed = this.ready = false
    this.previous = this.flickAt = undefined
    this.lag = 0
    return this.release()
  }

  tick(now: number): MotionEvent[] {
    if (!this.ready || now - this.arrival < timeout) return []
    this.ready = false
    return this.release()
  }

  feed(frame: MotionFrame, now: number): MotionEvent[] {
    const events = this.tick(now)
    const before = this.previous
    const seq = before ? elapsed(frame.seq, before.seq) : 1
    const dt = before ? elapsed(frame.ms, before.ms) : 0
    if (!seq || seq >= 0x80000000 || dt >= 0x80000000) return events

    // A suspended tab may receive a backlog in one read. Track excess transit
    // time over the fastest observed path and ignore reports until caught up.
    if (before) this.lag = Math.max(0, this.lag + now - this.arrival - dt * 1.001)
    this.arrival = now
    this.previous = { ...frame }
    const valid =
      frame.ready &&
      this.lag < timeout &&
      [frame.roll, frame.pitch, frame.gx, frame.gy, frame.gz, frame.accel].every(Number.isFinite)
    if (!valid || frame.epoch !== before?.epoch || dt >= timeout) {
      this.ready = false
      events.push(...this.release())
      if (!valid) return events
    }
    this.ready = true
    if (!this.armed) return events
    const s = this.settings
    for (const side of sides) {
      if (!frame[side]) this.waitForLift[side] = false
      if (!this.waitForLift[side]) this.touch(side, frame[side], events)
    }
    const clutch = sides.filter((side) => s[side] === 'clutch')
    if (clutch.length && !clutch.some((side) => this.held[side])) {
      if (this.grip) this.lift(events)
      return events
    }

    const start = !this.grip
    const grip = (this.grip ??= { ...this.position, pitch: frame.pitch, roll: frame.roll })
    const step = Math.min(dt, 50)
    const alpha = !s.smoothing || start ? 1 : -Math.expm1(-step / s.smoothing)
    const mix = (a: number, b: number) => a + alpha * (b - a)
    const rate = s.mode === 'rate' && !s.draw
    const target = s.draw ? tiltPoint(frame, s) : undefined
    const update = (key: keyof Point, tilt: 'pitch' | 'roll') => {
      const value = this.position[key]
      if (target) return mix(value, target[key])
      const v = axis(frame[tilt] - grip[tilt], s)
      if (!rate) return mix(value, sweep(grip[key], v))
      // Rate control stops dead at neutral, with no inertial drift or catch-up.
      this.velocity[key] = v ? mix(this.velocity[key], v) : 0
      return clamp(value + (this.velocity[key] * step) / 800)
    }
    const x = update('x', 'roll'),
      y = update('y', 'pitch')
    this.position = { x, y }
    const last = this.sent ?? grip
    const writing = events.some((e) => e.kind === 'touch' && e.action === 'write' && e.down)
    if (writing || (start && s.draw) || Math.max(Math.abs(x - last.x), Math.abs(y - last.y)) >= 0.0002) {
      this.sent = this.position
      events.push({ kind: 'move', x, y })
    }
    // A wrist twist uses angular speed about the board normal, never a yaw
    // estimate. Ordinary fast pitch and roll should remain just axis movement.
    if (s.flick && !s.draw) {
      const twist = Math.abs(frame.gz)
      if (twist < 40) this.flickReady = true
      if (this.flickReady && twist >= 130) {
        this.flickReady = false
        if (
          twist >= 1.3 * Math.max(Math.abs(frame.gx), Math.abs(frame.gy)) &&
          (this.flickAt === undefined || elapsed(frame.ms, this.flickAt) >= 220)
        ) {
          this.flickAt = frame.ms
          events.push({ kind: 'flick', strength: clamp(twist / 320) })
        }
      }
    }
    return events
  }
}
