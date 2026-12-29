import { LiveVoice } from './liveVoice.ts'
import type { InkKey } from './parameters.ts'
import type { LiveMessage, LiveClock, LivePlan } from './livePlan.ts'

type Event = LivePlan['events'][number]
// The same clock that starts the backing buffer schedules this voice.
// UI animation frames never gate the onset or release of a sequenced note.
export class LiveEngine {
  keys: LiveVoice
  lead: LiveVoice
  sr: number
  private pending?: LiveClock
  private clock?: LiveClock
  private event?: Event
  private cursor = 0
  private index = -1
  private lap = -1
  private held = new Map<InkKey, number>()
  private shared = new Map<InkKey, number>()
  private scratch = new Float32Array(128)
  private gain = 0
  constructor(sr: number) {
    this.sr = sr
    this.keys = new LiveVoice(sr)
    this.lead = new LiveVoice(sr, 1)
  }
  private stop() {
    this.clock = undefined
    this.event = undefined
    this.lap = this.index = -1
    this.cursor = 0
    this.lead.noteOff(0)
  }
  message(m: LiveMessage) {
    switch (m.kind) {
      case 'patch':
        this.keys.patch(m.voice, m.bpm, m.aux)
        this.shared.clear()
        for (const [k, v] of this.held) this.keys.param(k, v)
        break
      case 'on':
        this.keys.noteOn(m.note, m.velocity, m.id)
        break
      case 'off':
        this.keys.noteOff(m.id)
        break
      case 'bend':
        this.keys.bend(m.value)
        break
      case 'muteKeys':
        this.keys.panic()
        this.keys.bend(0)
        break
      case 'panic':
        this.keys.panic()
        this.keys.bend(0)
        this.lead.panic()
        this.held.clear()
        this.shared.clear()
        this.keys.clearParam()
        this.lead.clearParam()
        this.pending = undefined
        this.stop()
        break
      case 'clock':
        this.pending = m.clock
        break
      case 'pause':
        this.pending = undefined
        this.stop()
        break
      case 'shared':
        this.shared.set(m.key, m.value)
        this.keys.param(m.key, m.value)
        if (this.event?.shared) this.lead.param(m.key, m.value)
        break
      case 'touch':
        this.held.set(m.key, m.value)
        this.lead.param(m.key, m.value)
        this.keys.param(m.key, m.value)
        break
      case 'release': {
        this.held.delete(m.key)
        const value = this.shared.get(m.key)
        if (value !== undefined) this.keys.param(m.key, value)
        else this.keys.clearParam(m.key)
        this.index = -1
        break
      }
      case 'curve': {
        for (const c of [this.clock, this.pending]) {
          const b = c?.plan.beats[m.i]
          if (!b) continue
          if (!b.curves[m.key]) b.keys.push(m.key)
          b.curves[m.key] = m.curve
        }
      }
    }
  }

  private sequence(p: LivePlan, place: number, lap: number, count: number) {
    const events = p.events
    if (lap !== this.lap) {
      this.lead.noteOff(0)
      this.event = undefined
      this.cursor = 0
      this.lap = lap
    }
    let next = events[this.cursor]
    if (next && next.at <= place + 1e-8) {
      while (events[this.cursor + 1]?.at <= place + 1e-8) this.cursor++
      const e = events[this.cursor++]
      next = events[this.cursor]
      this.lead.noteOff(0)
      this.event = undefined
      if (place < e.end) {
        this.event = e
        this.index = -1
        this.lead.patch(e.voice, p.bpm, p.aux)
      }
    }
    const frames = (60 * this.sr) / p.bpm
    if (next) count = Math.min(count, Math.max(1, Math.ceil((next.at - place) * frames - 1e-7)))
    const e = this.event
    if (!e) return count
    if (place >= e.end) {
      this.lead.noteOff(0)
      this.event = undefined
      return count
    }
    const until = (e.end - place) * frames
    count = Math.min(count, Math.max(1, Math.ceil(until)))
    if (e.top > place) count = Math.min(count, Math.ceil((e.top - place) * frames))
    if (e.bottom > place) count = Math.min(count, Math.ceil((e.bottom - place) * frames))
    const i = Math.min(e.last, Math.max(e.i, Math.floor(place)))
    const b = p.beats[i]
    const first = i === e.i ? e.start : i
    const last = i === e.last ? e.stop : i + 1
    const phase = Math.min(1, Math.max(0, (place - first) / (last - first)))
    if (i !== this.index) {
      this.lead.clearParam()
      if (e.shared) for (const [k, v] of this.shared) this.lead.param(k, v)
      for (const [k, v] of this.held) this.lead.param(k, v)
    }
    for (const k of b.keys) {
      if (this.held.has(k)) continue
      const curve = b.curves[k]!
      const x = (curve.length - 1) * phase,
        j = Math.min(curve.length - 2, Math.floor(x))
      this.lead.param(k, curve[j] + (curve[j + 1] - curve[j]) * (x - j))
    }
    this.lead.transposeUpper(b.pitch)
    const roll = (((place - e.at) / e.duration) * e.repeats) % 1
    const top = place >= e.top ? 0 : e.action === 'upper' && roll > 0.68 ? 0.25 : 1
    const f = p.levels
    this.lead.levels(e.attack ? f.front : 0, place < e.bottom ? f.body : 0, f.upper * top, f.aux * top)
    if (this.freshEvent !== e || this.lastLap !== lap) {
      this.lead.noteOn(e.note, e.velocity, 0, e.duration)
      this.freshEvent = e
      this.lastLap = lap
    }
    this.index = i
    return count
  }
  private freshEvent?: Event
  private lastLap = -1
  render(out: Float32Array, frame: number) {
    this.keys.render(out)
    if (!this.clock && !this.pending && !this.lead.active) return
    if (this.scratch.length < out.length) this.scratch = new Float32Array(out.length)
    for (let a = 0; a < out.length;) {
      let count = Math.min(64, out.length - a)
      if (this.pending) {
        const left = Math.round(this.pending.when * this.sr) - frame - a
        if (left <= 0) {
          this.stop()
          this.clock = this.pending
          this.pending = undefined
          this.freshEvent = undefined
          this.gain = this.clock.plan.gain
        } else count = Math.min(count, left)
      }
      if (this.clock) {
        const c = this.clock,
          t = (frame + a) / this.sr - c.when + c.offset - c.first
        const size = c.end - c.first
        const lap = Math.max(0, Math.floor(t / size))
        if (!c.loop && lap > 0) this.stop()
        else {
          const secs = c.first + Math.max(0, t - size * lap)
          count = Math.min(count, Math.max(1, Math.ceil((c.end - secs) * this.sr - 1e-7)))
          count = this.sequence(c.plan, (secs * c.plan.bpm) / 60, lap, count)
        }
      }
      this.lead.render(this.scratch, a, a + count, true)
      for (let j = a; j < a + count; j++)
        out[j] = Math.max(-1, Math.min(1, out[j] + this.scratch[j] * this.gain))
      a += count
    }
  }
}
