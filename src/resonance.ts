// A moving, phase-locked cluster. Each member stays on one harmonic of the
// upper oscillator. The centre travels continuously between them. Partial
// phases are dispersed so the whole stack doesn't peak at the same instant.
const tau = Math.PI * 2
const count = 10
const phase = Float64Array.from({ length: 256 }, (_, i) => tau * ((i * i * 0.064 + i * 0.17) % 1))

export class Resonance {
  private bands = new Float64Array(count)
  private slopes = new Float64Array(count)
  private base = 0
  // Interpolate gains, never oscillator phases, when a new harmonic comes
  // into range. During the pitch transient the bank can move by several bins.
  update(hz: number, opening: number, torn: boolean, rate: number, block: number) {
    const center = torn ? 467 * 2 ** (1.22 * opening) : 495 * 2 ** (0.73 * opening)
    const target = Math.max(7, Math.min(235, center / hz))
    const base = Math.floor(target) - 4
    const offset = base - this.base
    if (offset !== 0) {
      if (Math.abs(offset) >= count) this.bands.fill(0)
      else if (offset > 0) this.bands.copyWithin(0, offset).fill(0, count - offset)
      else this.bands.copyWithin(-offset, 0, count + offset).fill(0, 0, -offset)
      this.base = base
    }
    const width = torn ? 2.2 : 2.65
    const slope = Math.min(1, Math.max(0, (rate * 0.44 - (base + count) * hz) / (rate * 0.1)))
    for (let j = 0; j < count; j++) {
      const distance = base + j - target
      // At a crossing the discarded member has already faded away.
      const taper = Math.min(1, 5 - Math.abs(distance))
      const w = Math.exp((-distance * distance) / (width * width)) * slope * taper * taper * (3 - 2 * taper)
      this.slopes[j] = (w - this.bands[j]) / block
    }
  }
  next(p: number) {
    const a = tau * p,
      cos = Math.cos(a),
      sin = Math.sin(a)
    let s = Math.sin(this.base * a),
      c = Math.cos(this.base * a),
      sum = 0
    for (let j = 0; j < count; j++) {
      this.bands[j] += this.slopes[j]
      const h = this.base + j
      sum += this.bands[j] * (s * pc[h] + c * ps[h])
      const ns = s * cos + c * sin
      c = c * cos - s * sin
      s = ns
    }
    return 0.84 * sum
  }
}
const ps = phase.map(Math.sin),
  pc = phase.map(Math.cos)
