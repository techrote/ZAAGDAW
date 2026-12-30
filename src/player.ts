// Buffer views address half-open intervals in the score's frame clock.
export type BufferView = {
  x: Float32Array
  side?: Float32Array
  instrument?: boolean
  sr: number
  bpm: number
  gain: number
  start: number
  end: number
}
type Playing = {
  node: AudioBufferSourceNode
  level: GainNode
  when: number
  offset: number
  view: BufferView
  bar: boolean
}
const fade = 0.002
const step = (v: BufferView) => (60 * v.sr) / v.bpm
const valid = (frame: number, v: BufferView) => (frame >= v.start && frame < v.end ? frame : v.start)

// A/B and paused edits preserve the beat and its fractional position. The
// renderer rounds absolute beat boundaries, not the length of each beat.
function transfer(frame: number, from: BufferView, to: BufferView) {
  if (from.sr === to.sr && from.bpm === to.bpm && valid(frame, to) === frame) return frame
  const a = step(from),
    b = step(to)
  let beat = Math.floor(frame / a)
  if (frame >= Math.round((beat + 1) * a)) beat++
  else if (frame < Math.round(beat * a)) beat--
  const base = Math.round(beat * a)
  const fraction = (frame - base) / (Math.round((beat + 1) * a) - base)
  const start = Math.round(to.start / b),
    count = Math.round((to.end - to.start) / b)
  if (!count) return to.start
  const selected = start + ((((beat - start) % count) + count) % count)
  const target = Math.round(selected * b)
  return valid(target + fraction * (Math.round((selected + 1) * b) - target), to)
}

export class Player {
  ctx?: AudioContext
  private master?: GainNode
  private live?: Playing
  // At most one immediate switch followed by one quantised edit.
  private pending: Playing[] = []
  private requested?: BufferView
  private shot?: AudioBufferSourceNode
  private stopped?: number
  private buffers = new WeakMap<Float32Array, AudioBuffer>()
  private stereo = new WeakMap<Float32Array, WeakMap<Float32Array, AudioBuffer>>()
  volume = 0.32
  loop = true
  onEnd = () => {}
  onStart = (_v: BufferView, _offset: number, _when: number) => {}
  onPause = () => {}
  // Read-only monitor tap. Previewing lights must never initialize or resume audio.
  get monitor() {
    return this.master
  }
  get output() {
    this.unlock()
    return this.master!
  }
  get running() {
    return !!this.live
  }
  get queued() {
    this.refresh()
    return this.pending.some((p) => p.bar)
  }
  unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' })
      this.master = this.ctx.createGain()
      this.master.gain.value = this.volume
      this.master.connect(this.ctx.destination)
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
    return this.ctx
  }
  // Renders are immutable. Reuse their buffers when seeking or switching A/B.
  audio(src: Float32Array, sr: number, side?: Float32Array) {
    // A single immutable mid can have several alternate side returns. A
    // weak cache per side lets unused variants and their buffers expire.
    let bank = this.buffers
    if (side) {
      if (side.length !== src.length) throw new RangeError('Mid and side must have equal frame counts')
      bank = this.stereo.get(side) ?? new WeakMap<Float32Array, AudioBuffer>()
      this.stereo.set(side, bank)
    }
    const cached = bank.get(src)
    if (cached?.sampleRate === sr) return cached
    const buf = this.ctx!.createBuffer(side ? 2 : 1, src.length, sr)
    const left = buf.getChannelData(0)
    if (side) {
      const right = buf.getChannelData(1)
      for (let i = 0; i < src.length; i++) {
        left[i] = src[i] + side[i]
        right[i] = src[i] - side[i]
      }
    } else left.set(src)
    bank.set(src, buf)
    return buf
  }
  level(gain: number) {
    this.volume = gain
    if (this.ctx) this.master!.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.011)
  }
  get position() {
    const now = this.refresh()
    if (!this.live) return this.stopped ?? this.requested?.start ?? 0
    return transfer(this.positionAt(this.live, now), this.live.view, this.requested!)
  }
  private positionAt(p: Playing, when: number) {
    const { view: v } = p
    const t = p.offset + Math.max(0, when - p.when) * v.sr
    // Avoid displaying the last frame instead of zero at an exact wrap.
    const frame = Math.abs(t - Math.round(t)) < 1e-6 ? Math.round(t) : t
    return p.node.loop ? v.start + ((frame - v.start) % (v.end - v.start)) : Math.min(frame, v.end - 1)
  }
  private refresh() {
    const now = this.ctx?.currentTime ?? 0
    while (this.pending.length && this.pending[0].when <= now) this.live = this.pending.shift()
    return now
  }
  private source(v: BufferView, buffer: AudioBuffer, offset: number, when: number, bar = false) {
    const c = this.ctx!,
      node = c.createBufferSource(),
      level = c.createGain()
    node.buffer = buffer
    node.connect(level)
    level.connect(this.master!)
    node.loop = this.loop
    node.loopStart = v.start / v.sr
    node.loopEnd = v.end / v.sr
    level.gain.setValueAtTime(0, when)
    level.gain.linearRampToValueAtTime(v.gain, when + fade)
    if (this.loop) node.start(when, offset / v.sr)
    else node.start(when, offset / v.sr, (v.end - offset) / v.sr)
    this.onStart(v, offset, when)
    const playing = { node, level, when, offset, view: v, bar }
    node.onended = () => {
      node.disconnect()
      level.disconnect()
      this.refresh()
      if (this.live === playing && !this.pending.length) {
        this.live = undefined
        this.stopped = undefined
        this.onEnd()
      }
    }
    return playing
  }
  private discard(p: Playing) {
    p.node.onended = null
    p.node.stop()
    p.node.disconnect()
    p.level.disconnect()
  }
  private silence(p: Playing, time: number) {
    if (time <= p.when) return this.discard(p)
    const g = p.level.gain
    g.cancelScheduledValues(time)
    g.setValueAtTime(p.view.gain * Math.min(1, (time - p.when) / fade), time)
    g.linearRampToValueAtTime(0, time + fade)
    p.node.stop(time + fade)
  }
  pause(reset = false) {
    this.onPause()
    const now = this.refresh()
    this.stopped = reset ? undefined : this.position
    if (this.live) this.silence(this.live, now)
    for (const p of this.pending) this.discard(p)
    this.shot?.stop()
    this.shot = undefined
    this.live = undefined
    this.pending = []
  }
  seek(frame: number) {
    if (this.live && this.requested) this.play(this.requested, frame)
    else this.stopped = this.requested ? valid(frame, this.requested) : frame
  }
  play(v: BufferView, frame?: number) {
    const c = this.unlock(),
      buffer = this.audio(v.x, v.sr, v.side)
    this.pause()
    const offset = frame ?? (this.requested ? transfer(this.position, this.requested, v) : this.position)
    this.requested = v
    this.live = this.source(v, buffer, valid(offset, v), c.currentTime + 0.012)
  }
  change(v: BufferView, bar = false) {
    if (!this.live) {
      if (this.stopped !== undefined && this.requested) this.stopped = transfer(this.stopped, this.requested, v)
      this.requested = v
      return
    }
    const buffer = this.audio(v.x, v.sr, v.side)
    const now = this.refresh(),
      live = this.live!
    this.requested = v
    bar = bar && this.loop && live.node.loop
    const keep = bar && this.pending[0] && !this.pending[0].bar ? 1 : 0
    const p = keep ? this.pending[0] : live
    const { view: old } = p
    let when = now + 0.018
    if (bar) {
      const lead = Math.max(now + 0.006, p.when)
      const pos = this.positionAt(p, lead),
        size = 4 * step(old)
      let n = Math.floor(pos / size) + 1
      if (Math.round(n * size) <= pos) n++
      const boundary = Math.min(old.end, Math.round(n * size))
      when = lead + (boundary - pos) / old.sr
    } else if (!p.node.loop || !this.loop) {
      // A late edit must neither replay the final sample after natural end
      // nor roll into one more pass when the loop button is switched off.
      const at = Math.max(now, p.when)
      const end = p.node.loop
        ? at + (old.end - this.positionAt(p, at)) / old.sr
        : p.when + (old.end - p.offset) / old.sr
      if (end <= now) return
      when = Math.min(when, (at + end) / 2)
    }
    // Never move a previously scheduled fade later. A late replacement
    // inherits the committed boundary, even inside the scheduling lead.
    if (this.pending[keep]) when = Math.min(when, this.pending[keep].when)
    const offset = transfer(this.positionAt(p, when), old, v)
    const next = this.source(v, buffer, offset, when, bar)
    for (const prior of this.pending.splice(keep)) this.discard(prior)
    this.silence(p, when)
    this.pending.push(next)
  }
  one(x: Float32Array, sr: number, gain = 1, side?: Float32Array) {
    const c = this.unlock()
    this.pause()
    const node = c.createBufferSource(),
      level = c.createGain()
    node.buffer = this.audio(x, sr, side)
    level.gain.value = gain
    node.connect(level).connect(this.master!)
    node.onended = () => {
      node.disconnect()
      level.disconnect()
      if (this.shot === node) this.shot = undefined
    }
    this.shot = node
    node.start()
  }
}
