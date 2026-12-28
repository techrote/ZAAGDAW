function smooth(x: number) {
  return x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)
}

/** Capture the actual low oscillator angle, including the attack sweep.
 * An automated depth replaces the patch for the entire strike. */
export function bindPhases(frames: number, depth: number, curve?: Float32Array) {
  if (curve !== undefined) {
    if (!(curve instanceof Float32Array) || curve.length !== frames)
      throw new RangeError('Bind needs one depth per frame')
    let active = false
    for (let i = 0; i < frames; i++) {
      const x = curve[i]
      if (!(x >= 0 && x <= 1)) throw new RangeError('Invalid bind depth')
      if (x > 0) active = true
    }
    if (!active) return
  } else {
    if (depth === 0 || depth === undefined) return
    if (!(depth > 0 && depth <= 1)) throw new RangeError('Invalid bind depth')
  }
  return new Float32Array(frames)
}

/** Bend the grind once per low cycle. Each section is a lossless rotation
 * between the current signal and a delayed sample. Its corner swings with
 * the bass angle, so the partials above it turn through the cycle together.
 * The bass itself never enters the audio path. */
export function bind(
  upper: Float32Array,
  phase: Float32Array,
  sr: number,
  torn: boolean,
  depth: number,
  curve?: Float32Array,
) {
  const center = ((torn ? 1160 : 840) * Math.PI) / sr
  const cut = 1 - Math.exp((-Math.PI * 2 * 85) / sr)
  let first = 0,
    second = 0,
    third = 0,
    fourth = 0,
    floor = 0
  for (let i = 0; i < upper.length; i++) {
    const theta = phase[i]
    const bow = Math.sin(theta - 0.34)
    const ridge = Math.sin(2 * theta + 0.93)
    const g = center * 2 ** (1.73 * bow + 0.48 * ridge)
    const a = (g - 1) / (g + 1)
    const b = Math.sqrt(1 - a * a)
    const x = upper[i]
    const y = a * x + b * first
    first = b * x - a * first
    const z = a * y + b * second
    second = b * y - a * second
    const w = a * z + b * third
    third = b * z - a * third
    const r = a * w + b * fourth
    fourth = b * w - a * fourth
    // Keep the dry contact, the final taper and every unbound frame exact.
    const mix =
      (curve ? curve[i] : depth) *
      smooth((i / sr - 0.008) / 0.027) *
      smooth((upper.length - 1 - i) / (0.004 * sr))
    // An even number of rotations keeps the top from cancelling against
    // the original signal at intermediate depth. Zaag turns further.
    const turn = torn ? 0.82 * r + 0.18 * z : 0.13 * r + 0.87 * z
    const pull = Math.sin(3 * theta + 0.44) + 0.53 * Math.sin(5 * theta - 0.4)
    const shear = (y - w) * 0.48 * pull + (x - z) * 0.21 * bow
    const wet = turn * (0.96 + 0.36 * ridge - 0.15 * bow) + shear
    // Remove secondary bass products from the difference signal. Track
    // this before reading the depth so punching in mid-hold is seamless.
    floor += cut * (wet - x - floor)
    if (mix) upper[i] = (x + mix * (wet - x - floor)) * (1 + 0.73 * mix * (1 - mix))
  }
}
