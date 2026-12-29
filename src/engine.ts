import { airTrack, beatHat } from './air.ts'
import { driveInk, inkSamples, inkSpan, type InkSpan, type DriveInk } from './lanes.ts'
import { neutralGesture } from './gesture.ts'
import { tailSpace } from './punch.ts'
import { auxReturn, chorusPhase } from './upperFx.ts'
import { bindSamples, type BindPoint } from './automation.ts'
import { defaultVoice, synthesize, type Voice } from './voice.ts'
import { driveDelta, pressureDelta } from './grind.ts'
import { solve } from './harmony.ts'
import { renderSupport } from './support.ts'
import { duck, type Lane, type Lanes } from './mixer.ts'
import { lanes, curveFor, validate, type Score, type Hit, type Clip } from './score.ts'

export const ticks = 96
// Longest release used by a pinned strike. Chain replaces this full window
// when a final Drag leaves a pinned loop for a different destination.
export const pinReleaseSeconds = 0.008
export function frame(tick: number, sr: number, bpm: number) {
  return Math.round((tick * 60 * sr) / (ticks * bpm))
}
export function schedule(s: Score) {
  const at = (t: number) => frame(t, s.sr, s.bpm)
  return s.hits.map((h, i) => {
    const start = at(i * ticks + h.offset),
      bar = i >> 2,
      beat = i % 4
    const phase = (i - s.slow.phase) / s.slow.period
    const scale = 1 - s.slow.depth * (0.5 - 0.5 * Math.cos(phase * 2 * Math.PI))
    return {
      id: h.id,
      start,
      frames: at((i + 1) * ticks) - start,
      bar,
      beat,
      body: ['hollow', 'reply'].includes(h.action) ? 0 : h.body,
      reply: h.action === 'reply',
      velocity: ['rest', 'hold'].includes(h.action) ? 0 : h.velocity * scale,
      curve: voiceAt(s, h).curve,
    }
  })
}
export function decode(clip: Clip, rate: number) {
  const bytes = Uint8Array.from(atob(clip.data), (c) => c.charCodeAt(0))
  const raw = new Float32Array(bytes.buffer)
  if (raw.length > clip.rate * 5 || !raw.every((x) => Number.isFinite(x) && Math.abs(x) < 20))
    throw Error('Sample must be finite float PCM up to five seconds')
  if (clip.rate === rate) return raw
  return Float32Array.from({ length: Math.round((raw.length * rate) / clip.rate) }, (_, i) => {
    const p = (i * clip.rate) / rate,
      k = Math.floor(p)
    return raw[k] + ((raw[k + 1] ?? raw[k]) - raw[k]) * (p - k)
  })
}
export function encode(data: Float32Array, rate: number, name: string): Clip {
  const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
  let out = ''
  for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return { name, rate, data: btoa(out) }
}
export const db = (value: number) => Math.pow(10, value / 20)
export function sum(stems: Lanes, levels: Score['levels']) {
  const mix = new Float32Array(stems.front.length)
  for (const name of lanes) {
    const from = stems[name],
      gain = levels[name]
    if (!gain) continue
    for (let i = 0; i < mix.length; i++) mix[i] += from[i] * gain
  }
  return mix
}
export function master(input: Float32Array, level: number, safety: boolean) {
  const gain = db(level)
  let peak = 0
  const out = new Float32Array(input.length)
  for (let i = 0; i < out.length; i++) {
    let x = input[i] * gain
    // Memoryless safety knee, separate from drive and disabled for null tests.
    if (safety && Math.abs(x) > 0.79) x = Math.sign(x) * (0.79 + 0.12 * Math.tanh((Math.abs(x) - 0.79) / 0.12))
    peak = Math.max(peak, Math.abs(x))
    out[i] = x
  }
  if (!Number.isFinite(peak)) throw Error('Non-finite output')
  return { out, peak }
}

function copyInto(
  dst: Float32Array,
  src: Float32Array,
  offset: number,
  count: number,
  gain: number,
  fade: number,
  wrap = false,
) {
  const end = Math.min(src.length, count, wrap ? dst.length : dst.length - offset)
  if (gain === 0 || end <= 0) return
  const taper = end < src.length ? Math.min(fade, end) : 0
  for (let i = 0; i < end; i++) {
    const a = i < end - taper ? 1 : 0.5 - 0.5 * Math.cos((Math.PI * (end - i - 1)) / taper)
    dst[(offset + i) % dst.length] += src[i] * a * gain
  }
}

export function voiceAt(s: Score, h: Hit): Voice {
  const patch = h.source === 'zaag' || h.source === 'krach' ? defaultVoice(h.source) : s.voice
  const v = { ...patch, curve: curveFor(patch, h) }
  if (!h.attack && v.punch) v.punch = 0
  if (v.throat) v.throat *= h.diction
  if (h.action === 'flutter') v.flutter = Math.max(0.84, v.flutter)
  if (h.action === 'hollow') v.split = Math.max(0.55, v.split)
  if (h.action === 'reply' && v.surge === undefined) v.whistle = Math.max(0.32, v.whistle)
  return v
}
const sources = new Map<string, ReturnType<typeof synthesize>>()
// Four Float32 channels per hit. Budget by frames too, since a sustained
// source can last the entire scene, even when the tempo is very low.
const frameBudget = 48_000 * 40
let cachedFrames = 0
function cached(v: Voice, p: Parameters<typeof synthesize>[1], auto?: { points: BindPoint[]; start: number }) {
  const k = JSON.stringify([v, { ...p, chordHz: v.mode === 'retune' ? p.chordHz : [] }, auto])
  if (!sources.has(k)) {
    if (auto) p.bindCurve = bindSamples(auto.points, auto.start, p.frames)
    if (p.frames > frameBudget) return synthesize(v, p)
    while (sources.size >= 72 || cachedFrames + p.frames > frameBudget) {
      const oldest = sources.keys().next().value!
      cachedFrames -= sources.get(oldest)!.upper.length
      sources.delete(oldest)
    }
    sources.set(k, synthesize(v, p))
    cachedFrames += p.frames
  }
  return sources.get(k)!
}
// A very short roll of the first 15 ms would repeat the silent opening
// pocket. Take a single slice from the bloom, softening its new start.
function upperSlice(upper: Float32Array, sr: number, pump: number, repeats: number) {
  // A strongly pulsed hit can close almost completely in the old
  // 48 ms slice. Take the late scrape instead, leaving a whole slice.
  const early = Math.min(0.048 * sr, 0.4 * upper.length)
  const open = Math.min(0.68 * upper.length, upper.length - Math.ceil(upper.length / repeats))
  const offset = Math.round(pump > 0.55 ? open : early)
  const wave = upper.slice(offset)
  const fade = Math.min(wave.length, Math.round(0.001 * sr))
  for (let j = 0; j < fade; j++) wave[j] *= 0.5 - 0.5 * Math.cos((Math.PI * j) / fade)
  return wave
}

// A Hold carves the continuing upper in place on the score clock. The
// source may itself be a repeated slice. Copy it only on the first overlap
// and preserve its length so the normal tail cut still tapers correctly.
function chopHolds(src: Float32Array, start: number, length: number, s: Score, first: number, held: number) {
  const end = Math.min(length, src.length)
  const ease = (x: number) => x * x * (3 - 2 * x)
  let wave = src
  for (let beat = first; beat < first + held; beat++) {
    const { chop, repeats } = s.hits[beat]
    if (!chop) continue
    const edge = (k: number) => frame(beat * ticks + (k * ticks) / repeats, s.sr, s.bpm) - start
    if (edge(0) >= end || edge(repeats) <= 0) continue
    if (wave === src) wave = src.slice()
    for (let k = 0; k < repeats; k++) {
      const a = edge(k),
        b = edge(k + 1),
        size = b - a
      // A rounded shoulder, a short pocket, then a faster opening that
      // reaches unity at the next subdivision, including the last seam.
      const close = a + Math.round(size * 0.41)
      const fall = Math.max(1, Math.round(size * 0.19))
      const rise = Math.max(1, Math.round(Math.min(size * 0.09, s.sr * 0.003)))
      for (let j = Math.max(0, close); j < Math.min(end, b); j++) {
        const dip = Math.min(1, (j - close) / fall, (b - 1 - j) / rise)
        wave[j] *= 1 - chop * ease(dip)
      }
    }
  }
  return wave
}
// Reuse expensive oversampling on identical gated hits. The whole PCM
// input and every drive parameter must match. Retain at most 4.4 MiB
// of float samples across both inputs and differences.
const jointCache: { key: string; input: Float32Array; delta: Float32Array; drive?: DriveInk; size: number }[] =
  []
let jointSamples = 0
function equalSamples(a?: Float32Array, b?: Float32Array) {
  if (a === b) return true
  if (!a || !b || a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false
  return true
}

function busDelta(
  x: Float32Array,
  v: Voice,
  sr: number,
  pressure: number,
  drive?: DriveInk,
  mix?: Float32Array,
  press?: Float32Array,
) {
  const joint = v.routing === 'joint'
  const n = x.length
  const key =
    joint && !press && n <= sr * 2
      ? JSON.stringify([
          sr,
          n,
          v.color,
          v.drive,
          v.fold,
          v.bias,
          v.emphasis,
          v.air,
          v.mix,
          v.oversample,
          pressure,
          x[n >> 1],
        ])
      : undefined
  if (key) {
    const cached = jointCache.find(
      (entry) =>
        entry.key === key &&
        equalSamples(entry.input, x) &&
        equalSamples(entry.drive?.mix, mix) &&
        equalSamples(entry.drive?.bias, drive?.bias) &&
        equalSamples(entry.drive?.drive, drive?.drive) &&
        equalSamples(entry.drive?.emphasis, drive?.emphasis) &&
        equalSamples(entry.drive?.air, drive?.air) &&
        equalSamples(entry.drive?.fold, drive?.fold),
    )
    if (cached) return cached.delta
  }
  const delta = joint ? driveDelta(x, v, sr, undefined, drive) : new Float32Array(n)
  const input = key && pressure ? x.slice() : x
  if (pressure || press) {
    if (joint) for (let j = 0; j < n; j++) x[j] += delta[j]
    const packed = pressureDelta(x, pressure, v.color === 'zaag' ? 1.19 : 0.98, v.oversample, mix, press)
    for (let j = 0; j < n; j++) delta[j] += packed[j]
  }
  for (let j = 0; j < n; j++) delta[j] *= Math.min(1, j / (sr * 0.001), (n - 1 - j) / (sr * 0.004))
  if (key) {
    const size = n * (2 + (drive ? Object.keys(drive).length : 0))
    while (jointCache.length >= 32 || jointSamples + size > 48000 * 24) jointSamples -= jointCache.shift()!.size
    jointCache.push({ key, input, delta, drive, size })
    jointSamples += size
  }
  return delta
}

export function render(s: Score) {
  validate(s)
  const events = schedule(s),
    chords = solve(s.harmony),
    sr = s.sr
  const at = (t: number) => frame(t, sr, s.bpm)
  const motion = s.bind?.map((p) => ({ beat: at(p.beat * ticks), value: p.value }))
  const total = at(s.hits.length * ticks)
  // Pins live on the destination strike. An earlier Drag or overlong
  // release must yield before its onset, including on a cyclic wrap.
  const pins = events.flatMap((e, i) => (s.hits[i].pinAttack && e.velocity > 0 ? [e.start] : []))
  const newLane = () => new Float32Array(total)
  const support = renderSupport(s.support, chords, events, sr, total, s.seed)
  if (s.support.air && !s.support.onBeat)
    support.tick = airTrack(sr, total, s.bpm, s.seed, s.support.tick, s.voice.color)
  const dry: Lanes = {
    ...support,
    front: newLane(),
    body: newLane(),
    upper: newLane(),
    bus: newLane(),
    sample: newLane(),
    aux: newLane(),
  }
  const clip = s.clip ? decode(s.clip, sr) : null
  const marker = newLane(),
    ret = at(s.fill.land * ticks) % total
  // For a loop-boundary return the marker rises just inside the end of this pass.
  const m = ret === 0 ? total - 1 : ret
  marker.fill(1, m, Math.min(m + Math.floor(sr * 0.008), total))
  for (const [i, e] of events.entries()) {
    const h = s.hits[i],
      a = h.action
    if (e.velocity === 0) continue
    const barrier = pins.length ? (pins.find((n) => n > e.start) ?? total + pins[0]) : Infinity
    const v = voiceAt(s, h)
    const ch = chords[e.bar],
      hz = ch.bassHz * Math.pow(2, h.bend / 12)
    const t = i * ticks + h.offset
    const repeats =
      a === 'double' ? 2 : h.source !== 'sample' && (a === 'upper' || a === 'front') ? h.repeats : 1
    let held = 0
    // Hold extends the preceding strike. Initial holds have no prior source.
    while (s.hits[i + held + 1]?.action === 'hold') held++
    if (s.support.air && s.support.onBeat) {
      // Match the initial event and each held gesture on its own score beat.
      for (let j = i; j <= i + held; j++) {
        const start = j === i ? e.start : at(j * ticks)
        beatHat(support.tick, sr, start, at((j + 1) * ticks), j, s.seed, s.support.tick * e.velocity)
      }
    }
    const units = Math.max(held + 1, a === 'drag' ? 1.48 : h.length)
    const span = a === 'drag' || held || h.length > 1 ? units * ticks - h.offset : h.length * (ticks - h.offset)
    const pos = (j: number) => at(t + (j * span) / repeats)
    const count = pos(repeats) - e.start
    const shorten = a === 'cut' ? 0.42 : 1
    if (h.source === 'sample' && clip) {
      // A sample has no separable front, body or upper. Edit the whole
      // recording by timing, gain, cut, double, hold or carry, without drive.
      for (let j = 0; j < repeats; j++) {
        const start = pos(j),
          duration = Math.round((pos(j + 1) - start) * h.tail * shorten)
        if (start >= total) break
        copyInto(
          dry.sample,
          clip,
          start,
          Math.min(duration, Math.max(0, barrier - start)),
          e.velocity * (j ? 0.9 : 1),
          Math.round(0.003 * sr),
          a === 'drag',
        )
      }
      continue
    }
    const beatFrames = at(ticks)
    const joint = v.routing === 'joint'
    let drawn: InkSpan[] | undefined
    const gestures: NonNullable<Parameters<typeof synthesize>[1]['gestures']> = []
    for (let j = i; j <= i + held; j++) {
      const { gesture, repeats: rate } = s.hits[j]
      if (!gesture && !s.hits[j].lanes) continue
      // A held beat owns its own automation and stays on the score
      // clock even if the original strike came in late.
      const start = j === i ? 0 : at(j * ticks) - e.start
      const end = j === i + held ? count : at((j + 1) * ticks) - e.start
      const ink = inkSpan(s, j, start, end)
      if (ink) {
        // An explicitly suppressed attack stays off. Diction still scales the local throat.
        if ((!h.attack && ink.lanes.punch) || (ink.lanes.throat && h.diction !== 1)) {
          ink.lanes = { ...ink.lanes }
          if (!h.attack) delete ink.lanes.punch
          if (ink.lanes.throat) {
            const t = ink.lanes.throat
            ink.lanes.throat = { ...t, points: t.points.map((x) => x * h.diction) }
            ink.previous.throat = ink.previous.throat! * h.diction
          }
        }
        ;(drawn ??= []).push(ink)
      }
      if (
        end > start &&
        (gesture || ink?.lanes.grit || ink?.lanes.resonance || ink?.lanes.articulation || ink?.lanes.pitch)
      )
        gestures.push({ start, end, gesture: gesture ?? neutralGesture(), repeats: rate, ink })
    }
    const drive = joint ? driveInk(drawn, count, v) : undefined
    const press = v.routing === 'dry' ? undefined : inkSamples(drawn, 'pressure', count, v.pressure)
    const space = inkSamples(drawn, 'space', count, v.space ?? 0)
    const mix = joint
      ? drive?.mix
      : (v.pressure || press) && v.routing !== 'dry'
        ? inkSamples(drawn, 'mix', count, v.mix)
        : undefined
    const pressure = v.routing === 'dry' ? 0 : v.pressure * (mix ? 1 : Math.min(1, v.mix * 2))
    if (press && !mix) {
      const scale = Math.min(1, v.mix * 2)
      for (let j = 0; j < count; j++) press[j] *= scale
    }
    const kickBus = joint || pressure || press ? new Float32Array(count) : null
    const low = inkSamples(drawn, 'body', count, 1),
      high = inkSamples(drawn, 'upper', count, 1)
    // FX follow the full strike clock, including held beats and rolls.
    const aux = drawn && {
      chorus: inkSamples(drawn, 'chorus', count, -1),
      harmony: inkSamples(drawn, 'harmoniser', count, -1),
      phase: chorusPhase(inkSamples(drawn, 'chorusRate', count, -1), sr, s.aux.rate),
    }
    if (aux?.chorus || aux?.harmony || aux?.phase) {
      // An FX-only edit must reuse dry oscillators. In particular a roll
      // must not reslice a different point in the sequence Bind curve.
      drawn = drawn?.flatMap((span) => {
        if (!span.lanes.chorus && !span.lanes.harmoniser && !span.lanes.chorusRate) return [span]
        const lanes = { ...span.lanes }
        const previous = { ...span.previous }
        for (const key of ['chorus', 'harmoniser', 'chorusRate'] as const) {
          delete lanes[key]
          delete previous[key]
        }
        return Object.keys(lanes).length ? [{ ...span, lanes, previous }] : []
      })
      if (!drawn?.length) drawn = undefined
    }
    const make = (len: number, onset = e.start) => {
      // Retriggers reset oscillator phase but keep reading the same drawing.
      const shift = drawn ? onset - e.start : 0
      const local = shift
        ? drawn?.map((span) => ({ ...span, start: span.start - shift, end: span.end - shift }))
        : drawn
      const atStart = (start: number) => local?.find((span) => span.start === start - shift)
      return cached(
        joint ? { ...v, routing: 'dry' } : v,
        {
          sampleRate: sr,
          frames: len,
          beatFrames,
          hz,
          chordHz: ch.hz,
          upperPitch: h.upperPitch,
          ink: local,
          lead:
            v.surge === undefined
              ? undefined
              : s.hits
                  .slice(i, i + held + 1)
                  .map((note, k) => ({
                    start: k === 0 ? 0 : Math.max(0, at((i + k) * ticks) - e.start - shift),
                    end: k === held ? len : Math.min(len, at((i + k + 1) * ticks) - e.start - shift),
                    ink: atStart(k === 0 ? 0 : at((i + k) * ticks) - e.start),
                    note: note.upperPitch,
                    accent: note.diction,
                    chord: chords[(i + k) >> 2].hz,
                    gesture: note.gesture ?? undefined,
                    repeats: note.repeats,
                  }))
                  .filter((part) => part.end > part.start),
          gestures: gestures.length
            ? gestures
                .map((g) => ({
                  ...g,
                  start: Math.max(0, g.start - shift),
                  end: Math.min(len, g.end - shift),
                  ink: atStart(g.start),
                }))
                .filter((g) => g.start < g.end)
            : undefined,
          seed: h.seed,
        },
        motion && h.source === 'patch' ? { points: motion, start: onset } : undefined,
      )
    }
    const base = make(Math.max(count, Math.round(sr * 0.045)))
    const roll = a === 'upper' ? upperSlice(base.upper, sr, v.pump, repeats) : null
    const write = (name: Lane, from: Float32Array, start: number, limit: number, scale = 1, wrap = false) => {
      const len = Math.max(0, Math.min(Math.round(limit), barrier - start)),
        fade = Math.round((name === 'body' ? pinReleaseSeconds : 0.0025) * sr)
      const level = name === 'upper' ? high : name === 'body' ? low : undefined
      if (level) {
        // Scale a copy before both the FX send and the joint distortion.
        // Cached oscillators may be shared by other beats in this render.
        from = from.slice()
        const offset = start - e.start
        for (let j = 0; j < Math.min(len, from.length); j++) from[j] *= level[offset + j]
      }
      const release = name === 'upper' ? space?.subarray(start - e.start) : undefined
      if (name === 'upper' && len && (s.aux.chorus || s.aux.harmony || aux?.chorus || aux?.harmony)) {
        let wet: Float32Array = auxReturn(from.subarray(0, len), sr, start, s.aux, aux, start - e.start)
        if (held) wet = chopHolds(wet, start, len, s, i + 1, held)
        if (v.space || release) wet = tailSpace(wet, len, sr, v.space ?? 0, release)
        copyInto(dry.aux, wet, start, len, e.velocity * scale, fade, wrap)
      }
      if (name === 'upper' && held) from = chopHolds(from, start, len, s, i + 1, held)
      if (name === 'upper' && (v.space || release)) from = tailSpace(from, len, sr, v.space ?? 0, release)
      copyInto(dry[name], from, start, len, e.velocity * scale, fade, wrap)
      if (kickBus) copyInto(kickBus, from, start - e.start, len, e.velocity * scale, fade)
    }
    const bottom = a === 'hollow' || a === 'reply' ? 0 : h.body
    const top = h.tail * (a === 'reply' ? 0.46 : 1)
    // A roll slices a rendered front or top. Only a full double retriggers the low.
    for (let j = 0; j < repeats; j++) {
      const start = pos(j),
        part = pos(j + 1) - start
      if (start >= total) break
      const rolled = a === 'double',
        gain = j === 0 ? 1 : j === repeats - 1 ? 0.9 : 0.77
      const z = rolled ? make(Math.max(part, Math.round(0.045 * sr)), start) : base
      if (h.attack && (j === 0 || a === 'front' || rolled))
        write('front', z.front, start, (a === 'front' || rolled ? part : count) * shorten, gain)
      if (j === 0 || rolled)
        write(
          'body',
          z.body,
          start,
          Math.min(rolled ? part : count, a === 'drag' ? e.frames : count) * bottom * shorten,
          gain,
        )
      if (j === 0 || rolled || a === 'upper') {
        const dur = (rolled || a === 'upper' ? part : count) * top * shorten
        const segment =
          roll && drawn && j ? upperSlice(make(base.upper.length, start).upper, sr, v.pump, repeats) : roll
        write('upper', segment ?? z.upper, start, dur, gain, a === 'drag')
      }
    }
    if (kickBus) {
      const delta = busDelta(kickBus, v, sr, pressure, drive, mix, press)
      copyInto(
        dry.bus,
        delta,
        e.start,
        Math.min(count, barrier - e.start),
        1,
        Math.round(0.002 * sr),
        a === 'drag',
      )
    }
  }
  const { lanes: stems, removed, detectors } = duck(dry, marker, s.routes, sr)
  const pre = sum(stems, s.levels),
    { out, peak } = master(pre, s.master, s.safety)
  return { sr, events, chords, dry, stems, removed, detectors, marker, pre, out, peak }
}
export type Render = ReturnType<typeof render>
export function printRange(x: Float32Array, s: Score, returnBar = false) {
  if (!returnBar) return x
  const frames = frame((s.hits.length + 4) * ticks, s.sr, s.bpm)
  const result = new Float32Array(frames)
  result.set(x)
  for (let i = x.length; i < result.length; i++) result[i] = x[(i - x.length) % x.length]
  return result
}
export function slice(x: Float32Array, s: Score, fromBeat: number, toBeat: number) {
  return x.slice(frame(fromBeat * ticks, s.sr, s.bpm), frame(toBeat * ticks, s.sr, s.bpm))
}
