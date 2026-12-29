function ramp(x: number) {
  if (x <= 0) return 0
  if (x >= 1) return 1
  return x * x * (3 - 2 * x)
}

// The same pitched, drifting material as the following vowel excites
// a short, falling resonance in the attack. It lives on Front so wet
// attack rolls retrigger it, and leaving the attack off removes it.
export function strike(
  front: Float32Array,
  source: Float32Array,
  amount: number,
  sr: number,
  zaag: boolean,
  curve?: Float32Array,
) {
  const n = source.length
  let low = 0,
    mid = 0,
    dc = 0
  const cut = 1 - Math.exp((-2 * Math.PI * 335) / sr)
  const width = zaag ? 1.18 : 0.86
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const x = front[i]
    const sweep = Math.exp(-t * (zaag ? 77 : 48))
    const center = zaag ? 840 + 2950 * sweep : 510 + 2080 * sweep
    const g = Math.tan((Math.PI * center) / sr)
    const excitation = 0.58 * source[i] + 0.44 * x
    const bp = (mid + g * (excitation - low)) / (1 + g * (g + width))
    const lp = low + g * bp
    low = lp * 2 - low
    mid = bp * 2 - mid
    const bright = 0.89 * bp + 0.26 * (excitation - lp)
    dc += cut * (bright - dc)
    const pressure = ramp(t / 0.0018) * (0.38 + 0.62 * Math.exp(-t * 36)) * ramp((0.081 - t) / 0.056)
    const skin = pressure * (zaag ? 0.55 : 0.48) * Math.tanh(2.1 * (bright - dc))
    // Give the body the centre once its first few cycles have opened.
    const thin = ramp((t - 0.012) / 0.015) * ramp((0.086 - t) / 0.042)
    const eased = 0.97 * Math.tanh((x * (1 - 0.56 * thin) + skin) * 1.21)
    front[i] = x + (curve?.[i] ?? amount) * ramp((n - 1 - i) / (0.007 * sr)) * (eased - x)
  }
}
