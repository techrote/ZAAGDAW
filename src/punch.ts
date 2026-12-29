function smooth(x: number) {
  return x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)
}

// A damped head under the existing contact. Integrate the two falling
// modes analytically so changing the beat length, note or sample rate
// leaves the attack in the same place. This lives entirely on Front.
export function beater(front: Float32Array, sr: number, zaag: boolean, amount: number, curve?: Float32Array) {
  const end = Math.min(front.length, Math.round(sr * 0.059))
  const tau = Math.PI * 2
  let dc = 0
  for (let i = 1; i < end - 1; i++) {
    const t = i / sr
    const phase = tau * ((zaag ? 153 : 112) * t - 1.76 * Math.expm1(-184 * t) - 0.39 * Math.expm1(-1450 * t))
    const head = Math.sin(phase) + 0.39 * Math.sin(3 * phase + 0.12) + 0.18 * Math.sin(6 * phase)
    const rim = Math.exp(-t * 155) * (0.42 * Math.sin(4.6 * phase) + 0.31 * Math.sin(8.3 * phase))
    const level = smooth(t / 0.00042) * smooth((end - 1 - i) / (0.017 * sr)) * Math.exp(-t * (zaag ? 63 : 49))
    const x = front[i]
    const weight = smooth((end - 1 - i) / (0.006 * sr)) * (1 - smooth((t - 0.009) / 0.033))
    const wet = 1.51 * Math.tanh(0.98 * x + level * (0.83 * head + rim))
    const delta = (curve?.[i] ?? amount) * weight * (wet - x)
    front[i] = x + delta
    dc += delta
  }
  for (let i = 1; i < end - 1; i++) front[i] -= (dc / (end - 1)) * (1 - Math.cos((tau * i) / (end - 1)))
}

// Let the leading teeth give way to the drum, then hand back to the
// drawn turn. This only runs once. A Hold never restarts the envelope.
export function recess(top: Float32Array, sr: number, beat: number, amount: number, curve?: Float32Array) {
  const close = Math.min(beat * 0.32, sr * 0.076)
  const n = Math.min(top.length, Math.round(beat * 0.78))
  for (let i = 0; i < n; i++) {
    const dip =
      smooth((i - 0.017 * sr) / (close - 0.017 * sr)) * (1 - smooth((i - 0.31 * beat) / (0.47 * beat)))
    top[i] *= 1 - (curve?.[i] ?? amount) * 0.79 * dip
  }
}

// Release only the written grind and its return. Use the actual cut
// length, including rolls. Work on a copy as oscillator hits are cached.
export function tailSpace(x: Float32Array, length: number, sr: number, amount: number, curve?: Float32Array) {
  const n = Math.min(length, x.length)
  // Each frame reads the current release length. Keep the minimum
  // sequencer fade intact, including on a retriggered short roll.
  const span = Math.min(Math.round(0.048 * sr * (curve ? 1 : amount)), Math.floor(0.42 * n))
  if (span < 2) return x
  // Keep a lookahead sample on a shortened hit so the sequencer still
  // recognises a cut and applies its minimum declick fade.
  const out = x.slice(0, n + 1)
  for (let i = 0; i < span; i++) {
    const k = n - i - 1
    const width = curve ? Math.min(span, Math.round(0.048 * sr * (curve[k] ?? amount))) : span
    if (width >= 2 && i < width) out[k] *= smooth((i / width - 0.19) / 0.81)
  }
  return out
}
