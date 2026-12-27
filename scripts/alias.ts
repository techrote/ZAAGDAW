/**
 * Reproducible engineering probes for the offline waveshaper. All inputs synthetic.
 * Run with node scripts/alias.ts. Rows are measured, not a release threshold.
 */
import { driveDelta, shape } from '../src/grind.ts'
import { defaultVoice, synthesize } from '../src/voice.ts'

const sampleRate = 48000,
  frames = 16384
const p = { sampleRate, frames, beatFrames: 16000, hz: 43.65, chordHz: [220, 264, 328], seed: 45 }
const v = defaultVoice('zaag')
const test = (sample: (i: number) => number) =>
  Float32Array.from({ length: frames }, (_, i) => sample(i) * Math.min(1, i / 320, (frames - i - 1) / 320))

const w = (2 * Math.PI) / sampleRate
const patch = synthesize({ ...v, routing: 'dry' }, p).upper
const cases = {
  sweep: test((i) => 0.24 * Math.sin(w * i * (55 + (((14700 - 55) * i) / frames) * 0.5))),
  pair: test((i) => 0.15 * Math.sin(w * i * 9137) + 0.13 * Math.sin(w * i * 11237)),
  patch,
}
const rms = (a: Float32Array) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length)
const db = (v: number) => 20 * Math.log10(Math.max(v, 1e-12))
const rel = (a: Float32Array, ref: Float32Array) => {
  const gain = rms(ref) / rms(a)
  return db(rms(a.map((x, i) => x * gain - ref[i])) / rms(ref))
}

// Integral of squared DFT bins for a real signal. The band measure includes
// natural leakage from the finite window and shoulders of the chosen filters.
function powerByRegion(input: Float32Array) {
  const n = input.length
  const x = Float64Array.from(input),
    y = new Float64Array(n)
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    while (j & bit) {
      j ^= bit
      bit >>= 1
    }
    j ^= bit
    if (i < j) [x[i], x[j]] = [x[j], x[i]]
  }
  for (let step = 1; step < n; step *= 2) {
    for (let k = 0; k < step; k++) {
      const c = Math.cos((-Math.PI * k) / step),
        s = Math.sin((-Math.PI * k) / step)
      for (let i = k; i < n; i += 2 * step) {
        const j = i + step,
          re = c * x[j] - s * y[j],
          im = s * x[j] + c * y[j]
        x[j] = x[i] - re
        y[j] = y[i] - im
        x[i] += re
        y[i] += im
      }
    }
  }
  const bins = [0, 0, 0]
  for (let k = 0; k <= n / 2; k++) {
    const hz = (k * sampleRate) / n
    const band = hz >= 460 && hz <= 5600 ? 0 : hz < 230 || hz > 11200 ? 2 : 1
    bins[band] += (k && k < n / 2 ? 2 : 1) * (x[k] ** 2 + y[k] ** 2)
  }
  const all = bins.reduce((a, b) => a + b)
  return bins.map((x) => ((100 * x) / all).toFixed(4))
}

function time(fn: () => unknown) {
  for (let i = 0; i < 3; i++) fn()
  const samples = []
  for (let i = 0; i < 11; i++) {
    const start = performance.now()
    fn()
    samples.push(performance.now() - start)
  }
  return samples.sort((a, b) => a - b)[5]
}

const refs = Object.values(cases).map((x) => shape(x, v, 32, 48))
const impulse = new Float32Array(frames)
impulse[frames / 2] = 0.25

console.log('Factor | Blackman taps | sweep | pair | patch | µs/frame | impulse peak lag (samples)')
for (const factor of [1, 2, 4, 8]) {
  for (const half of factor === 1 ? [12] : [6, 12, 24]) {
    const y = shape(impulse, v, factor, half)
    const lag = y.indexOf(Math.max(...y)) - frames / 2
    const errors = Object.values(cases).map((x, i) => rel(shape(x, v, factor, half), refs[i]).toFixed(2))
    const us = (1000 * time(() => shape(patch, v, factor, half))) / frames
    console.log([factor, factor === 1 ? '—' : half * 4 - 1, ...errors, us.toFixed(3), lag].join(' | '))
  }
}

console.log(
  'Input | band delta power <230 or >11200, shoulders, 460–5600 (%) | upper wet gain (dB) | upper DC (dBFS)',
)
for (const [name, x] of Object.entries(cases)) {
  const y = driveDelta(x, v, sampleRate).map((d, i) => d + x[i])
  const delta = driveDelta(x, { ...v, routing: 'band' }, sampleRate)
  console.log(
    [
      name,
      ...powerByRegion(delta).reverse(),
      db(rms(y) / rms(x)).toFixed(3),
      db(Math.abs(y.reduce((a, b) => a + b, 0) / y.length)).toFixed(2),
    ].join(' | '),
  )
}

for (const color of ['zaag', 'krach'] as const) {
  const voice = defaultVoice(color)
  for (const oversample of [1, 2, 4, 8] as const) {
    const ms = time(() => synthesize({ ...voice, oversample }, { ...p, frames: 16000 }))
    console.log(color, oversample + 'x', ms.toFixed(2) + ' ms/beat')
  }
}
