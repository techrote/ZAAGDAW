// A pitched air pulse feeding three damped resonances. Tune the resonances
// in Hz so a transposed hit keeps the same vowels. The lower oscillator
// never goes through the tract.
class Band {
  private lo = 0
  private bp = 0
  private g = 0
  private slope = 0
  private damping: number

  constructor(q: number) {
    this.damping = 1 / q
  }
  tune(hz: number, sr: number, n: number) {
    const g = Math.tan(Math.PI * Math.min(0.36, hz / sr))
    if (!this.g) this.g = g
    this.slope = (g - this.g) / n
  }
  next(x: number) {
    const g = (this.g += this.slope)
    const band = (this.bp + g * (x - this.lo)) / (1 + g * (g + this.damping))
    const low = this.lo + g * band
    this.bp = 2 * band - this.bp
    this.lo = 2 * low - this.lo
    return band * this.damping
  }
}

const TAU = 2 * Math.PI
// Geometrically tapered harmonic series in closed form. Its last partial
// at Nyquist is down ~69 dB. Both the energy and taper follow pitch.
function exciter(phase: number, pole: number) {
  const a = TAU * phase
  return (Math.sqrt(2 * (1 - pole * pole)) * Math.sin(a)) / (1 - 2 * pole * Math.cos(a) + pole * pole)
}

export class Throat {
  private first: Band
  private second: Band
  private edge = new Band(1.55)
  private pole = 0
  private slope = 0
  private torn: boolean
  constructor(torn: boolean) {
    this.torn = torn
    this.first = new Band(torn ? 3.2 : 2.55)
    this.second = new Band(torn ? 2.65 : 2.1)
  }
  tune(hz: number, vowel: number, sr: number, n: number) {
    const f1 = this.torn ? 405 * 2 ** (1.45 * vowel) : 355 * 2 ** (1.28 * vowel)
    const f2 = this.torn ? 1080 * 2 ** (1.85 * vowel) : 810 * 2 ** (1.92 * vowel)
    this.first.tune(f1, sr, n)
    this.second.tune(f2, sr, n)
    this.edge.tune(4100 - 1280 * vowel, sr, n)
    const pole = Math.exp((-16 * hz) / sr)
    if (!this.pole) this.pole = pole
    this.slope = (pole - this.pole) / n
  }
  next(phase: number, twin: number, texture: number, vowel: number, relief: number) {
    this.pole += this.slope
    // Spread the closures across a cycle. A single bright pulse per
    // period sounds hollow and leaves the following silence too deep.
    const pair = this.pole * this.pole
    const air =
      0.48 * exciter(phase, this.pole) -
      0.38 * exciter(twin + 0.31, this.pole) +
      0.49 * exciter(2 * phase + 0.21, pair) -
      0.33 * exciter(3 * twin + 0.63, pair * this.pole)
    const x = air + 0.67 * texture
    const throat = this.first.next(x)
    const lip = this.second.next(x)
    const edge = this.edge.next(x)
    return (
      (2.65 - 0.96 * vowel) * throat +
      (0.76 + 2.03 * vowel) * lip +
      (0.22 + 0.61 * vowel + 0.35 * relief) * edge
    )
  }
}
