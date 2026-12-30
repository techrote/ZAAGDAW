// The S3's 64 physical pixels are the canvas. Each layer has its own clock,
// meters and trail. USB packing, orientation and brightness happen downstream.
export type MatrixFrame = {
  ms: number
  x: number
  y: number
  spin: number
  left: boolean
  right: boolean
  armed: boolean
  writing: boolean
  ready: boolean
  level: number
  phase: number
  playing: boolean
  bands: Uint8Array
}

// The array index is the saved effect ID. Append new effects at the end.
export const matrixFx = [
  { name: 'Tilt cursor', group: 'Gesture' },
  { name: 'Spectrum 16', group: 'Spectrum' },
  { name: 'Wrist comet', group: 'Gesture' },
  { name: 'Compass', group: 'Gesture' },
  { name: 'Clutch gates', group: 'Gesture' },
  { name: 'Horizon', group: 'Gesture' },
  { name: 'XY scope', group: 'Gesture' },
  { name: 'Peak caps', group: 'Spectrum' },
  { name: 'Spectrogram', group: 'Spectrum' },
  { name: 'Bass ripple', group: 'Spectrum' },
  { name: 'Low / high', group: 'Spectrum' },
  { name: 'Pinwheel', group: 'Spectrum' },
  { name: 'Beat clock', group: 'Pulse' },
  { name: 'Bounce', group: 'Pulse' },
  { name: 'Step lights', group: 'Pulse' },
  { name: 'Solar flare', group: 'Pulse' },
  { name: 'Twin moons', group: 'Pattern' },
  { name: 'Plasma', group: 'Pattern' },
  { name: 'Code rain', group: 'Pattern' },
  { name: 'Pixel face', group: 'Gesture' },
  { name: 'Ribbon knot', group: 'Pattern' },
  { name: 'Spiral arms', group: 'Pattern' },
  { name: 'Embers', group: 'Pattern' },
  { name: 'Neon tunnel', group: 'Pattern' },
]

const tau = 2 * Math.PI
const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n))
const frac = (n: number) => n - Math.floor(n)
const pulse = (n: number) => clamp(1 - Math.abs(n))
const hyp = Math.hypot
const { sin, cos } = Math

export function createMatrixFx() {
  const cool = new Float32Array(64),
    warm = new Float32Array(64)
  const trail = new Float32Array(64),
    peaks = new Float32Array(8)
  const trace = new Float32Array(16)
  const ink = new Uint8Array(15)
  let last = -1,
    effect = -1,
    time = 0,
    timeRow = 0,
    beat = 0,
    previousPhase = 0
  let previousX = 0,
    previousY = 0,
    drift = 0,
    bassHold = 0,
    playing = false

  // Subpixel dots keep slow gestures continuous. Repeated visits to the same
  // spot keep the strongest sample so intersections stay coloured.
  function put(bank: Float32Array, x: number, y: number, power: number) {
    if (x < 0 || x > 7 || y < 0 || y > 7 || power <= 0) return
    const index = y * 8 + x
    if (bank[index] < power) bank[index] = power
  }
  function dot(bank: Float32Array, x: number, y: number, power = 1) {
    const u = Math.floor(x),
      v = Math.floor(y)
    for (let j = v; j <= v + 1; j++) {
      for (let i = u; i <= u + 1; i++) {
        put(bank, i, j, power * Math.sqrt(pulse(x - i) * pulse(y - j)))
      }
    }
  }
  function line(bank: Float32Array, x: number, y: number, u: number, v: number, power = 1) {
    const steps = Math.ceil(1.5 * hyp(u - x, v - y)) || 1
    for (let i = 0; i <= steps; i++) dot(bank, x + ((u - x) * i) / steps, y + ((v - y) * i) / steps, power)
  }

  return (id: number, f: MatrixFrame, colors: string[], speed: number, amount: number): Uint8Array => {
    if (!Number.isInteger(id) || !matrixFx[id]) id = 0
    const ms = Number.isFinite(f.ms) ? f.ms : 0
    const gap = ms - last
    const reset = id !== effect || gap < 0 || gap > 300
    const dt = reset ? 0 : gap / 1000
    speed = clamp(speed, 0.25, 2)
    amount = clamp(amount)
    const x = f.ready ? 7 * clamp(f.x) : 3.5
    const y = f.ready ? 7 * (1 - clamp(f.y)) : 3.5
    const spin = f.ready ? clamp(f.spin, -1, 1) : 0
    const dx = x - 3.5,
      dy = y - 3.5
    const phase = clamp(f.phase),
      level = clamp(f.level)
    const left = f.left && f.ready,
      right = f.right && f.ready
    const band = (i: number) => clamp((f.bands[i] || 0) / 254)
    const pair = (i: number) => Math.max(band(i * 2), band(i * 2 + 1))
    const bass = Math.max(pair(0), pair(1)),
      air = Math.max(pair(6), pair(7))
    if (reset) {
      time = (ms * speed) / 1000
      timeRow = time
      peaks.fill(0)
      trail.fill(0)
      trace.fill(-1)
      bassHold = drift = beat = 0
    } else {
      time += dt * speed
      if (f.playing && playing && previousPhase - phase > 0.5) beat = (beat + 1) % 8
    }
    if (!f.playing) beat = 0
    playing = f.playing
    previousPhase = phase
    last = ms
    effect = id
    const t = time
    const step = f.playing ? phase : frac(time * 0.58)
    // A moving phase carries the beat. Use a decaying envelope for accents.
    const kick = f.playing ? (1 - phase) ** 3 : 0
    const drive = level * (0.25 + 0.75 * amount)
    const velocity = dt ? clamp(hyp(x - previousX, y - previousY) / dt / 28) : 0
    previousX = x
    previousY = y
    drift = Math.max(velocity, drift * Math.exp(-dt * 6))
    bassHold = Math.max(bass, bassHold * Math.exp(-dt * 5))
    const cx = 3.5 + dx * 0.36,
      cy = 3.5 + dy * 0.36
    cool.fill(0)
    warm.fill(0)
    switch (id) {
      case 0: {
        if (!f.ready) {
          dot(cool, 3.5 + 1.4 * cos(2 * t), 3.5 + 1.4 * sin(2 * t), 0.4)
          break
        }
        const active = f.writing || right ? warm : cool
        const power = f.armed ? 0.95 : 0.62
        dot(active, x, y, power)
        if (f.armed) {
          dot(cool, x, 7, 0.28 + drive * 0.35)
          dot(warm, 0, y, 0.28 + drive * 0.35)
        }
        if (left) line(cool, 0, 2, 0, 5, 0.85)
        if (right) line(warm, 7, 2, 7, 5, 0.85)
        if (f.writing) put(warm, 7, 0, 0.85)
        break
      }
      case 1: {
        // Low-to-mid bins rise from the floor. Upper bins descend from the
        // ceiling. A single input bin always owns a unique four-pixel lane.
        for (let i = 0; i < 16; i++) {
          const height = 4 * clamp(band(i) * (0.6 + 0.85 * amount))
          for (let j = 0; j < 4; j++)
            put(i < 8 ? cool : warm, i % 8, i < 8 ? 7 - j : j, clamp(height - j) * (0.47 + 0.17 * j))
        }
        break
      }
      case 2: {
        const damp = Math.exp(-dt * speed * (7 - 5 * amount))
        for (let i = 0; i < 64; i++) cool[i] = trail[i] *= damp
        dot(trail, x, y, 0.78)
        dot(warm, x, y, 0.85 + drift * 0.15)
        break
      }
      case 3: {
        const bearing = hyp(dx, dy) < 0.24 ? -Math.PI / 2 : Math.atan2(dy, dx)
        const u = cos(bearing),
          v = sin(bearing),
          size = 1.65 + 1.75 * clamp(hyp(dx, dy) / 3.5)
        const a = 3.5 + u * size,
          b = 3.5 + v * size
        line(cool, 3.5 - 2.5 * u, 3.5 - 2.5 * v, a - u, b - v, 0.55)
        for (const d of [-1, 1]) {
          const width = 1.2 + amount * 0.8 + drive * 0.4
          line(warm, a, b, a - 1.8 * u + d * width * v, b - 1.8 * v - d * width * u, 0.92)
        }
        break
      }
      case 4: {
        for (const side of [0, 1]) {
          const down = side ? right : left
          const u = side ? 7 : 0,
            sign = side ? -1 : 1,
            bank = side ? warm : cool
          const v = down ? u + sign * (1.5 + amount) : u
          line(bank, v, 1, v, 6, down ? 0.82 : 0.26)
          for (const j of [1, 6]) line(bank, v, j, v + sign, j, down ? 0.9 : 0.45)
          dot(bank, v, y, 0.87)
        }
        dot(cool, x, y, 0.5 + drive * 0.45)
        break
      }
      case 5: {
        const slope = dx * (0.17 + 0.22 * amount)
        for (let u = 0; u < 8; u++) dot(u < 4 ? cool : warm, u, cy + (u - 3.5) * slope, 0.6)
        dot(warm, x, clamp(cy + (x - 3.5) * slope - 1.2, 0, 7), 0.95)
        dot(cool, 3.5, 7, 0.35 + drive * 0.4)
        break
      }
      case 6:
      case 8: {
        // Advance columns in elapsed time. Repeated preview paints must not
        // age the trace or insert synthetic motion.
        if (!reset && t - timeRow >= 0.075) {
          timeRow = t
          if (id === 6) trace.copyWithin(0, 2)
          else trail.copyWithin(0, 8)
        }
        if (id === 6) {
          trace[14] = x
          trace[15] = y
          for (let i = 0; i < 8; i++) {
            if (trace[2 * i] < 0) continue
            for (let k = 0; k < 2; k++) {
              const row = trace[i * 2 + k],
                bank = k ? warm : cool
              const power = (0.33 + i * 0.09) * (0.68 + amount * 0.32)
              const next = trace[i * 2 + k + 2]
              if (i < 7 && next >= 0) line(bank, i, row, i + 1, next, power)
              else dot(bank, i, row, power)
            }
          }
        } else {
          for (let i = 0; i < 8; i++) trail[56 + i] = clamp(pair(i) * (0.6 + 0.85 * amount))
          for (let i = 0; i < 64; i++) {
            const p = trail[i] * (0.32 + (0.68 * Math.floor(i / 8)) / 7)
            cool[i] = p * 0.72
            warm[i] = p ** 2 * 1.18
          }
        }
        break
      }
      case 7: {
        for (let i = 0; i < 8; i++) {
          const h = 8 * clamp(pair(i) * (0.65 + 0.8 * amount))
          peaks[i] = Math.max(h, peaks[i] - dt * speed * 5)
          for (let j = 0; j < 8; j++) put(cool, i, 7 - j, 0.57 * clamp(h - j))
          if (peaks[i] > 0.08) dot(warm, i, clamp(8 - peaks[i], 0, 7), clamp(peaks[i]))
        }
        break
      }
      case 9: {
        const radius = 0.8 + step * (2 + amount * 2) + bassHold * 0.5
        for (let j = 0; j < 8; j++)
          for (let i = 0; i < 8; i++) {
            const d = hyp(i - cx, j - cy)
            put(cool, i, j, pulse(d - radius) * (0.15 + 0.8 * bassHold) * (1 - step))
            put(warm, i, j, pulse(d - 0.55) * (0.9 * bass + kick * 0.32))
          }
        break
      }
      case 10: {
        // Two needles, one for each end of the spectrum.
        for (let k = 0; k < 2; k++) {
          const bank = k ? warm : cool,
            u = k ? 7 : 0
          const angle = 0.12 + clamp((k ? air : bass) * (0.7 + 0.7 * amount)) * 1.28
          const height = (k ? pair(5) : pair(2)) * 1.3 + 2.7
          line(bank, u, 6, u + (k ? -1 : 1) * sin(angle) * height, 6 - cos(angle) * height, 0.83)
          put(bank, u, 7, 0.5)
        }
        break
      }
      case 11: {
        for (let i = 0; i < 16; i++) {
          const a = (i * tau) / 16 + t * 0.55 + spin
          const r = 1 + band(i) * (1.3 + amount * 1.4)
          dot(i < 8 ? cool : warm, cx + cos(a) * r, cy + sin(a) * r, band(i))
        }
        break
      }
      case 12: {
        for (let i = 0; i < 4; i++) {
          const a = (i * tau) / 4
          dot(
            i === beat % 4 ? warm : cool,
            3.5 + 3.35 * sin(a),
            3.5 - 3.35 * cos(a),
            i === beat % 4 ? 0.9 : 0.35,
          )
        }
        const angle = step * tau
        line(cool, 3.5, 3.5, 3.5 + 2.9 * sin(angle), 3.5 - 2.9 * cos(angle), 0.77)
        dot(warm, 3.5, 3.5, 0.3 + drive * 0.65)
        break
      }
      case 13: {
        const h = 6 - sin(Math.PI * step) * (2 + 2 * amount + 2 * drive)
        const pos = 3.5 + dx * 0.55 + sin(t * 2 + spin) * 1.2
        dot(warm, pos, h)
        dot(warm, pos, h - 1, 0.4)
        line(cool, x - 1.3, 7, x + 1.3, 7, 0.72)
        break
      }
      case 14: {
        const pos = f.playing ? beat : Math.floor(t * 1.6) % 8
        for (let i = 0; i < 8; i++) {
          const j = i <= pos ? 6 : 7
          put(cool, i, j, i === pos ? 1 : 0.32)
          const v = clamp(pair(i) * (0.65 + amount))
          dot(warm, i, 4 - v * 4, i === pos ? 0.94 : 0.14 + v * 0.46)
        }
        break
      }
      case 15: {
        for (let i = 0; i < 9; i++) {
          const a = (i * tau) / 9 + spin + t * 0.25
          const r = step * (2 + amount * 2.5 + sin(i * 17.2) * 0.7)
          dot(i % 3 ? cool : warm, cx + cos(a) * r, cy + sin(a) * r, 0.95 - step * 0.72)
        }
        dot(warm, cx, cy, 0.25 + drive * 0.72)
        break
      }
      case 16: {
        for (let i = 0; i < 8; i++) {
          const a = t * 1.9 - i * 0.25 + spin,
            b = -t * 1.33 + i * 0.19 - spin
          const r = 2 + amount + drive * 0.6
          const p = 0.95 * (1 - i / 8) ** 1.6
          dot(cool, cx + cos(a) * r, cy + sin(a) * 1.7, p)
          dot(warm, cx + sin(b) * 1.4, cy + cos(b) * r, p)
        }
        break
      }
      case 17:
      case 21: {
        for (let j = 0; j < 8; j++)
          for (let i = 0; i < 8; i++) {
            const u = i - cx,
              v = j - cy,
              r = hyp(u, v)
            const z =
              id === 17
                ? (sin(u * 0.9 + t) + sin(v * 1.2 - t * 0.8) + cos(r * (1 + amount) - 2 * t + spin)) / 3
                : sin(2 * Math.atan2(v, u) - r * (0.9 + amount) + 2 * t + spin)
            const s = id === 17 ? clamp((Math.abs(z) - 0.36) * 1.65) : clamp((Math.abs(z) - 0.76) * 4)
            put(z > 0 ? cool : warm, i, j, s * (0.5 + drive * 0.35))
          }
        break
      }
      case 18: {
        for (let i = 0; i < 8; i++) {
          const p = frac(i * 0.618 + t * (0.24 + i * 0.018) * (0.55 + amount))
          const h = p * 12 - 1
          const offset = dx * h * 0.09
          for (let k = 0; k < 4; k++)
            dot(i % 3 ? cool : warm, i + offset, h - k, (0.7 + 0.3 * pair(i)) * (1 - k / 4) ** 2)
        }
        break
      }
      case 19: {
        const eyelid = (u: number, closed: boolean) => {
          const pos = u + dx * 0.17
          const row = 2 + dy * 0.24
          if (closed) line(cool, pos - 0.65, row, pos + 0.65, row, 0.88)
          else line(cool, pos, row - 0.55, pos, row + 0.55, 0.97)
        }
        eyelid(1.6, left)
        eyelid(5.4, right)
        const mouth = 5.5 + Math.min(0.85, drive + air * 0.2)
        line(warm, 2, mouth, 5, mouth, 0.82)
        for (const u of [1, 6]) dot(warm, u, f.armed ? mouth - 0.88 : mouth - 0.12, 0.8)
        if (f.writing) line(warm, 2, 4.43, 5, 4.43, 0.5)
        break
      }
      case 20: {
        for (let i = 0; i < 34; i++) {
          const a = t + (i * tau) / 34
          dot(
            i < 17 ? cool : warm,
            cx + sin(2 * a + t * 0.27 + spin) * (1.9 + amount),
            cy + cos(3 * a) * (1.6 + drive),
            0.74,
          )
        }
        break
      }
      case 22: {
        for (let i = 0; i < 17; i++) {
          const h = frac(i * 0.618 + t * (0.15 + (i % 5) * 0.03))
          const u = 3.5 + 3.5 * sin(i * 4.35) + dx * (1 - h) * 0.5 + sin(i - t * 2) * h
          const v = 7.4 - h * (5 + amount * 2 + bassHold * 2)
          dot(i % 4 ? warm : cool, u, v, (1 - h) * (0.72 + drive * 0.27))
        }
        break
      }
      case 23: {
        for (let i = 0; i < 2; i++) {
          const p = frac(t * 0.34 + i * 0.5 + spin * 0.12)
          const r = 0.47 + p * (2.4 + amount + drive * 0.55)
          const u = cx - r,
            v = cy - r
          const bank = i ? cool : warm
          const power = 0.68 - 0.31 * p
          line(bank, u, v, u + 2 * r, v, power)
          line(bank, u + 2 * r, v, u + 2 * r, v + 2 * r, power)
          line(bank, u + 2 * r, v + 2 * r, u, v + 2 * r, power)
          line(bank, u, v + 2 * r, u, v, power)
        }
      }
    }
    // Treat the two ends of the five-stop ramp as separate light sources.
    // The centre only tints low intensities. Unlit pixels stay completely off.
    for (let i = 0; i < 5; i++) {
      const packed = Number.parseInt(colors[i]?.slice(1), 16)
      ink[3 * i] = packed >> 16
      ink[3 * i + 1] = packed >> 8
      ink[3 * i + 2] = packed
    }
    function channel(p: number, d: number, k: number) {
      const u = clamp(p)
      const position = 2 + u * 2 * d
      const i = Math.min(3, Math.floor(position))
      const mix = position - i
      return u * (ink[i * 3 + k] * (1 - mix) + ink[i * 3 + k + 3] * mix)
    }
    const frame = new Uint8Array(192)
    for (let i = 0; i < 64; i++) {
      if (!cool[i] && !warm[i]) continue
      for (let k = 0; k < 3; k++)
        frame[i * 3 + k] = Math.min(255, Math.round(channel(cool[i], -1, k) + channel(warm[i], 1, k)))
    }
    return frame
  }
}
