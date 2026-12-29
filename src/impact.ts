const tau = 2 * Math.PI

function ramp(x: number) {
  if (x <= 0) return 0
  if (x >= 1) return 1
  return x * x * (3 - 2 * x)
}

// Integrate the falling pitch analytically. Each fracture lands at the same
// time and starts at zero even between sample boundaries.
function splinter(t: number, ratio: number) {
  if (t <= 0) return 0
  const phase = tau * ratio * (980 * t - 1.25 * Math.expm1(-1010 * t))
  const modes = Math.sin(phase) + 0.79 * Math.sin(phase * 1.79) + 0.67 * Math.sin(phase * 2.83)
  return 1.51 * ramp(t / 0.00011) * Math.exp(-t * 341) * modes
}

function knock(t: number) {
  // A short contact, then a falling membrane resonance. The rim rings
  // inharmonically for only the first few cycles.
  const phase = tau * (113 * t - 1.15 * Math.expm1(-212 * t))
  const rim = Math.exp(-t * 206) * (0.43 * Math.sin(phase * 2.36) + 0.22 * Math.sin(phase * 4.17))
  return ramp(t / 0.00053) * Math.exp(-t * 65) * (Math.sin(phase) + 0.24 * Math.sin(3 * phase) + rim)
}

/** Blend a second striker into one isolated front before sequencing or drive. */
export function impact(
  front: Float32Array,
  sr: number,
  color: 'zaag' | 'krach',
  amount: number,
  curve?: Float32Array,
): void {
  if (!amount && !curve) return
  const crack = color === 'zaag'
  const n = Math.min(front.length, Math.round(sr * (crack ? 0.017 : 0.045)))
  const fade = sr * (crack ? 0.006 : 0.015)
  let dc = 0
  for (let i = 1; i < n - 1; i++) {
    const t = i / sr
    const dry = front[i]
    const strike = crack
      ? splinter(t, 1) - 0.93 * splinter(t - 0.0033, 0.81) + 0.79 * splinter(t - 0.0082, 1.19)
      : 1.63 * knock(t)
    const wet = 1.45 * Math.tanh(((crack ? 1.08 : 0.47) * dry + strike) / 1.45)
    const addition = (curve?.[i] ?? amount) * ramp((n - 1 - i) / fade) * (wet - dry)
    front[i] = dry + addition
    dc += addition
  }
  // The falling knock has asymmetric cycles. Null the added DC over the
  // same interval with a raised cosine so neither endpoint moves.
  for (let i = 1; i < n - 1; i++) {
    front[i] -= (dc / (n - 1)) * (1 - Math.cos((tau * i) / (n - 1)))
  }
}
