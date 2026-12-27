/** Mono programme meter for render comparisons. ITU-R BS.1770-5 Annexes 1–2
 * https://www.itu.int/rec/R-REC-BS.1770-5-202311-I/en
 * Shorter than a single 400 ms block: extend with silence as a convenience.
 * Use the repeated phrase, not this short-block extension, when matching.
 */
function integrated(x: Float32Array, sr: number): number {
  // Bilinear form of the K-weighting shelf and RLB high-pass, following
  // De Man's parameterisation at rates other than 48 kHz.
  const g = Math.tan((Math.PI * 1681.974450955532) / sr)
  const m = g / 0.7071752369554193
  const v = 10 ** (3.99984385397 / 20)
  const s = v ** 0.499666774155
  const norm = 1 / (1 + m + g * g)
  const b0 = (v + s * m + g * g) * norm
  const b1 = 2 * (g * g - v) * norm
  const b2 = (v - s * m + g * g) * norm
  const a1 = 2 * (g * g - 1) * norm
  const a2 = (1 - m + g * g) * norm
  const k = Math.tan((Math.PI * 38.13547087613982) / sr)
  const r = k / 0.5003270373253953
  const c1 = (2 * (k * k - 1)) / (1 + r + k * k)
  const c2 = (1 - r + k * k) / (1 + r + k * k)

  // 75% overlap. Filter continuously and reuse the energy in each 100 ms hop.
  const hop = Math.round(sr / 10)
  const energy = new Float64Array(Math.max(4, Math.floor(x.length / hop)))
  let z1 = 0,
    z2 = 0,
    z3 = 0,
    z4 = 0
  for (let j = 0; j < energy.length; j++) {
    let sum = 0
    for (let i = j * hop, end = i + hop; i < end; i++) {
      const a = i < x.length ? x[i] : 0
      const b = b0 * a + z1
      z1 = b1 * a - a1 * b + z2
      z2 = b2 * a - a2 * b
      const y = b + z3
      z3 = -2 * b - c1 * y + z4
      z4 = b - c2 * y
      sum += y * y
    }
    energy[j] = sum / hop
  }

  function gatedMean(threshold: number): number {
    let count = 0,
      sum = 0
    for (let i = 3; i < energy.length; i++) {
      const block = 0.25 * (energy[i] + energy[i - 1] + energy[i - 2] + energy[i - 3])
      if (block > threshold) {
        count++
        sum += block
      }
    }
    return count ? sum / count : 0
  }
  const absolute = 10 ** ((-70 + 0.691) / 10)
  const relative = gatedMean(absolute) / 10
  const mean = gatedMean(Math.max(relative, absolute))
  return mean > 0 ? -0.691 + 10 * Math.log10(mean) : -120
}

/** Two phases of the Annex 2 interpolation filter, scaled by 8192.
 * Reversing the arguments gives the other two. Keep the inner products
 * unrolled: the same render may be metered several times in a trial.
 */
function twoPhases(
  a: number,
  b: number,
  c: number,
  d: number,
  e: number,
  f: number,
  g: number,
  h: number,
  i: number,
  j: number,
  k: number,
  l: number,
) {
  return Math.max(
    Math.abs(
      14 * a +
        90 * b -
        161 * c +
        272 * d -
        487 * e +
        1125 * f +
        7964 * g -
        838 * h +
        390 * i -
        218 * j +
        122 * k -
        68 * l,
    ),
    Math.abs(
      -239 * a +
        240 * b -
        424 * c +
        730 * d -
        1364 * e +
        3810 * f +
        6388 * g -
        1641 * h +
        832 * i -
        477 * j +
        271 * k -
        155 * l,
    ),
  )
}

const db = (v: number) => 20 * Math.log10(Math.max(1e-6, v))

export function measure(x: Float32Array, sr: number): { lufs: number; truePeakDb: number; peakDb: number } {
  if (!Number.isInteger(sr) || sr < 8000 || sr > 384000) throw new RangeError('Invalid sample rate')
  let a = 0,
    b = 0,
    c = 0,
    d = 0,
    e = 0,
    f = 0,
    g = 0,
    h = 0,
    i = 0,
    j = 0,
    k = 0,
    l = 0
  let peak = 0,
    interpolated = 0
  // Zero-pad both FIR boundaries. Include original samples in the estimate
  // so that a single full-scale impulse can never report below full scale.
  for (let frame = 0; frame < x.length + 11; frame++) {
    l = k
    k = j
    j = i
    i = h
    h = g
    g = f
    f = e
    e = d
    d = c
    c = b
    b = a
    a = frame < x.length ? x[frame] : 0
    peak = Math.max(peak, Math.abs(a))
    interpolated = Math.max(
      interpolated,
      twoPhases(a, b, c, d, e, f, g, h, i, j, k, l),
      twoPhases(l, k, j, i, h, g, f, e, d, c, b, a),
    )
  }
  if (!Number.isFinite(peak)) throw new RangeError('Non-finite meter input')
  return { lufs: integrated(x, sr), truePeakDb: db(Math.max(peak, interpolated / 8192)), peakDb: db(peak) }
}
