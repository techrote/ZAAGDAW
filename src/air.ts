// Position in 32nds, emphasis, opening time in 32nds. Each stroke closes
// the preceding one. Leave gaps in the offbeats for the lead's replies.
type Tap = [number, number, number]
const parts: Record<'zaag' | 'krach', Tap[][]> = {
  zaag: [
    [
      [4, 0.91, 3],
      [10, 0.32, 1],
      [12, 0.72, 2],
      [20, 1, 5],
      [26, 0.29, 1],
      [28, 0.67, 2],
    ],
    [
      [4, 0.81, 3],
      [7, 0.2, 1],
      [12, 0.89, 5],
      [16, 0.32, 2],
      [22, 0.46, 2],
      [27, 0.25, 1],
      [28, 0.8, 3],
    ],
    [
      [4, 1, 5],
      [12, 0.69, 2],
      [18, 0.35, 2],
      [20, 0.89, 3],
      [23, 0.23, 1],
      [28, 0.83, 3],
    ],
    [
      [4, 0.81, 3],
      [10, 0.34, 1],
      [12, 0.74, 2],
      [19, 0.24, 1],
      [20, 0.99, 5],
      [22, 0.51, 2],
    ],
  ],
  krach: [
    [
      [4, 1, 5],
      [14, 0.35, 2],
      [19, 0.27, 1],
      [20, 0.93, 4],
      [28, 0.53, 2],
    ],
    [
      [4, 0.96, 5],
      [12, 0.47, 2],
      [20, 0.91, 5],
      [26, 0.34, 2],
      [27, 0.23, 1],
      [30, 0.38, 1],
    ],
    [
      [4, 0.99, 4],
      [7, 0.39, 2],
      [12, 0.61, 2],
      [18, 0.32, 1],
      [20, 0.92, 5],
      [28, 0.53, 2],
    ],
    [
      [4, 0.95, 5],
      [11, 0.22, 1],
      [12, 0.53, 3],
      [14, 0.38, 2],
      [20, 1, 5],
      [22, 0.51, 2],
    ],
  ],
}

function smooth(t: number) {
  return t >= 1 ? 1 : t * t * (3 - 2 * t)
}

// Damped resonances share one noise excitation. The broad band breathes
// for the whole note, while a pair of tighter modes only catch the edge.
function mode(freq: number, damping: number, sr: number) {
  const g = Math.tan((Math.PI * freq) / sr)
  const norm = 1 / (1 + g * (g + damping))
  let mid = 0,
    low = 0
  return (x: number) => {
    const bp = norm * (mid + g * (x - low))
    low += 2 * g * bp
    mid = 2 * bp - mid
    return bp * damping
  }
}

function brush(
  y: Float32Array,
  start: number,
  size: number,
  open: number,
  gain: number,
  sr: number,
  seed: number,
) {
  let state = seed | 0
  const rand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0
    return state / 2147483648
  }
  const bend = 1 + 0.046 * rand()
  const air = mode(9280 * bend, 1.08, sr)
  const rim = mode(5550 * bend, 0.24, sr)
  const upper = mode(11450 * bend, 0.29, sr)
  // A closed stroke catches more of the metal and less of the air.
  // Five inharmonic modes scatter the stick tip before the wash blooms.
  const closed = (5 - open) / 4
  const modes = [3347, 4451, 6337, 8106, 10221].map((hz) => ({
    rate: (2 * Math.PI * hz * (1 + 0.022 * rand())) / sr,
    phase: Math.PI * rand(),
  }))
  const tick = Math.exp(-1 / (sr * (0.0046 + 0.0062 * closed)))
  const decay = Math.exp(-1 / (sr * (0.013 + 0.0052 * open * open)))
  const fade = Math.min(size * 0.24, sr * 0.006)
  let tip = 1,
    wash = 1,
    prev = 0,
    older = 0,
    peak = 0
  for (let j = 0; j < size; j++) {
    const w = rand()
    const x = 0.16 * (w + older) + 0.68 * prev
    older = prev
    prev = w
    const silk = air(x)
    const edge = rim(x),
      ring = upper(x)
    const grit = 0.53 * edge + 0.39 * ring
    const env = smooth(j / (0.00045 * sr)) * smooth((size - 1 - j) / fade)
    let metal = 0
    if (tip > 0.0001) for (const mode of modes) metal += Math.sin(j * mode.rate + mode.phase)
    const hit = (silk * 0.18 + grit * 0.69 + metal * (0.048 + 0.155 * closed)) * tip
    // Let the longer strokes brighten over the first 40 ms.
    const lift = smooth(j / (0.04 * sr))
    const breeze = (silk + (0.37 - 0.34 * lift) * edge + (0.06 + 0.42 * lift) * ring) * wash
    const sample = env * (hit + breeze * (1.14 - 0.83 * closed * closed))
    y[start + j] = sample
    peak = Math.max(peak, Math.abs(sample))
    tip *= tick
    wash *= decay
  }
  // Trim a rare hot stroke as a whole to retain the shape of the tip.
  const scale = gain / Math.max(1, peak)
  for (let j = 0; j < size; j++) y[start + j] *= scale
}

// A single short stroke on the lead clock. The caller owns the onset,
// including any offset and whether this beat of a held note sounds.
export function beatHat(
  y: Float32Array,
  sr: number,
  start: number,
  end: number,
  beat: number,
  seed: number,
  amount: number,
) {
  if (!amount || end <= start) return
  const weight = [1, 0.71, 0.89, 0.72][beat % 4]
  const open = [2.55, 1.65, 2.1, 1.65][beat % 4]
  const size = Math.min(end - start, Math.round(sr * 0.036 * open))
  brush(y, start, size, open, amount * weight, sr, seed ^ Math.imul(beat + 1, 0x9e3779b9))
}

/** A reproducible offbeat layer independent of kick attacks and Holds. */
export function airTrack(
  sr: number,
  frames: number,
  bpm: number,
  seed: number,
  amount: number,
  variant: 'zaag' | 'krach',
) {
  const y = new Float32Array(frames)
  if (amount === 0) return y
  if (!(
    amount >= 0 &&
    amount <= 1 &&
    Number.isFinite(sr) &&
    sr >= 32000 &&
    Number.isFinite(bpm) &&
    bpm > 0 &&
    bpm < 1000
  ))
    throw RangeError('Invalid air track')
  const pos = (tick: number) => Math.round((tick * sr * 60) / (8 * bpm))
  const score = parts[variant]
  for (let bar = 0; pos(bar * 32) < frames; bar++) {
    const taps = score[bar % score.length]
    for (const [i, [step, weight, open]] of taps.entries()) {
      const time = bar * 32 + step
      const start = pos(time)
      if (start >= frames) break
      const end = Math.min(frames, pos(bar * 32 + Math.min(step + open, taps[i + 1]?.[0] ?? 32)))
      brush(y, start, end - start, open, amount * 0.96 * weight, sr, seed ^ Math.imul(time + 1, 0x9e3779b9))
    }
  }
  return y
}
