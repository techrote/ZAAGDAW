import { joinsGesture, type GestureSpan } from './gesture.ts'
import { inkAt } from './lanes.ts'
import { shape } from './grind.ts'

function ease(x: number) {
  return x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)
}

function point(v: number[], k: number, f: number) {
  return v[k] + f * (v[k + 1] - v[k])
}

// A separate pitched exciter. Two banks take turns breaking up around the
// same harmonic grid as the vowel. The irregularity comes from their beating.
export class Fray {
  private source: Float32Array
  private level: Float32Array
  private sr: number
  private torn: boolean

  constructor(sr: number, length: number, torn: boolean, spans?: GestureSpan[]) {
    this.sr = sr
    this.torn = torn
    this.source = new Float32Array(length)
    this.level = new Float32Array(length).fill(1)
    // Carry the consonant through articulation troughs. The gesture still
    // determines where it frays and where the briefly swallowed sound sits.
    if (spans)
      for (const [j, span] of spans.entries()) {
        const { start, end, repeats, gesture, ink } = span
        const linkedLeft = joinsGesture(spans[j - 1], span)
        const linkedRight = joinsGesture(span, spans[j + 1])
        const n = end - start
        if (n < 2) continue
        for (let i = Math.max(0, start); i < Math.min(end, length); i++) {
          const pos = (i - start) / (n - 1),
            k = Math.min(2, Math.floor(pos * 3)),
            f = ease(3 * pos - k)
          const phase = (((i - start) * repeats) / n) % 1
          const open = ease(phase / 0.07) * ease((0.76 - phase) / 0.41)
          const edge = ease(
            Math.min(linkedLeft ? Infinity : i - start, linkedRight ? Infinity : end - i - 1) / (sr * 0.004),
          )
          const grit = ink?.lanes.grit ? inkAt(ink, 'grit', i) : point(gesture.grit, k, f)
          const resonance = ink?.lanes.resonance ? inkAt(ink, 'resonance', i) : point(gesture.resonance, k, f)
          const articulation = ink?.lanes.articulation
            ? inkAt(ink, 'articulation', i)
            : point(gesture.articulation, k, f)
          this.level[i] +=
            edge * (0.64 * (grit - 0.5) + 0.23 * (resonance - 0.5) + articulation * (0.5 * open - 0.27))
        }
      }
  }

  write(
    i: number,
    texture: number,
    diffuse: number,
    phase: number,
    twin: number,
    hz: number,
    mouth: number,
    push: number,
  ) {
    const a = 2 * Math.PI * phase,
      b = 2 * Math.PI * twin
    const cutoff = this.sr * 0.435
    const edge = ease((cutoff - 39 * hz) / (0.14 * this.sr))
    const tooth = ease((cutoff - 73 * hz) / (0.14 * this.sr))
    // The top carrier is the 107th. Reserve room for four sidebands
    // either side from modulation at 17 times the pitch.
    const upper = ease((cutoff - 175 * hz) / (0.14 * this.sr))
    const bark = ease((cutoff - 17 * hz) / (0.14 * this.sr))
    const lobe = bark * Math.sin(a * 17 + 0.4)
    const ridge = Math.sin(3 * a + 0.21) + 0.63 * Math.sin(5 * b + 0.78)
    this.source[i] =
      0.151 * texture +
      0.096 * diffuse +
      0.14 * lobe +
      edge * (0.19 + 0.046 * mouth) * Math.sin(b * 39 + 0.71) +
      tooth * (0.097 + 0.08 * mouth) * Math.sin(a * 73 + 1.1) +
      upper * (0.102 + 0.034 * mouth) * Math.sin(b * 107 + 2 * lobe)
    this.level[i] *= (0.76 + 0.41 * push) * (0.84 + 0.33 * mouth) * (0.96 + 0.31 * ridge)
  }

  mix(upper: Float32Array, amount: number, release: number, curve?: Float32Array) {
    const y = shape(
      this.source,
      { routing: 'upper', oversample: 2, mix: 1, drive: 0.56, fold: 0.19, bias: 0.55, emphasis: 0.5, air: 0.5 },
      2,
      16,
    )
    // A damped high-pass leaves the anchor and the vocal center in place.
    const g = Math.tan((Math.PI * (this.torn ? 2800 : 2100)) / this.sr)
    const d = 1 / (1 + g * (Math.SQRT2 + g))
    let s1 = 0,
      s2 = 0,
      energy = 0
    // Ease the exciter over the initial knock. A short energy follower
    // catches phase coincidences without clipping the high-pass return.
    const average = 1 - Math.exp(-1 / (this.sr * 0.0016))
    for (let i = 0; i < upper.length; i++) {
      const high = d * (y[i] - (Math.SQRT2 + g) * s1 - s2)
      const band = s1 + g * high
      s1 = band + g * high
      s2 += 2 * g * band
      const edge = ease((i / this.sr - 0.005) / 0.017) * ease((upper.length - 1 - i) / release)
      const drive = high * this.level[i] * (this.torn ? 1.73 : 1.43)
      const pressure = 0.45 + 0.55 * ease((i / this.sr - 0.035) / 0.028)
      energy += average * (drive * drive - energy)
      if (edge > 0) upper[i] += ((curve?.[i] ?? amount) * edge * pressure * drive) / Math.sqrt(1 + 14 * energy)
    }
  }
}
