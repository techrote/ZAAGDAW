import { measure, measureDualMono } from './meter.ts'

export const songABVersion = 'zaagdaw/song-ab-1'

/** Linear playback gains in A/B order. Meter each complete print once when
 * the pair changes. Switching takes needs no re-render or PCM edits.
 */
export function songGains(
  a: Float32Array,
  b: Float32Array,
  sr: number,
  sideA?: Float32Array,
  sideB?: Float32Array,
): [number, number] {
  if (a.length !== b.length) throw new RangeError('Song comparison requires equal frame counts')
  const left = sideB && !sideA ? measureDualMono(a, sr) : measure(a, sr, sideA)
  const right = sideA && !sideB ? measureDualMono(b, sr) : measure(b, sr, sideB)
  const aLimit = Math.min(0, -1 - left.truePeakDb)
  const bLimit = Math.min(0, -1 - right.truePeakDb)
  // The meter returns -120 when no block clears the absolute gate. A
  // silent side must not pull the other down to the meter floor.
  if (left.lufs <= -110 || right.lufs <= -110) return [10 ** (aLimit / 20), 10 ** (bLimit / 20)]
  const target = Math.min(left.lufs + aLimit, right.lufs + bLimit)
  return [10 ** ((target - left.lufs) / 20), 10 ** ((target - right.lufs) / 20)]
}
