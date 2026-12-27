import type { Score, Gesture } from './score.ts'
import { defaultVoice } from './voice.ts'

// Both instruments use the same struck pitch and low-mid knock. The zaag
// pronounces a question in a single beat. The krach breathes every two.
export function dress(s: Score, color: 'zaag' | 'krach', intensity = 0.75) {
  const x = Math.max(0, Math.min(1, intensity))
  const torn = color === 'zaag'
  const common = {
    ...defaultVoice(color),
    sweep: 0.79,
    click: 0.16,
    clickMs: 6,
    mass: 0.96,
    tear: Math.min(1, 0.71 + 0.36 * x),
    follow: 1,
    phase: 0.02,
    drive: 0.54 + 0.21 * x,
    bias: 0.49,
    flutter: 0.05,
  }
  s.voice = torn
    ? {
        ...common,
        // Confine the rip to a band. The pitched bark below it shapes the call.
        routing: 'band',
        mode: 'weights',
        curve: [0.12, 0.9, 0.76, 0.16],
        throat: 0.44 + 0.16 * x,
        flow: 0.36,
        focus: 0.53,
        shove: 0.75,
        smack: 0.78,
        impact: 0.71,
        split: 0.23,
        tilt: 0.28 + 0.16 * x,
        grain: 0.68,
        motion: 0.99,
        pump: 0.68,
        pulseRatio: 1,
        bloom: 0.1,
        emphasis: 0.48,
        air: 0.32 + 0.2 * x,
        mix: 0.59,
        fold: 0.12 + 0.16 * x,
        coupling: 0.16,
      }
    : {
        ...common,
        // The held bass feeds the nonlinear stage continuously. The teeth
        // roughen its middle in the FX return while the dry body is free to ring.
        routing: 'joint',
        mode: 'weights',
        curve: [0.43, 0.12, 0.51, 0.84],
        throat: 0.12 + 0.05 * x,
        flow: 0.33,
        focus: 0.21,
        shove: 0.85,
        smack: 0.5,
        impact: 0.89,
        split: 0.16,
        tilt: 0.22 + 0.1 * x,
        grain: 0.7,
        motion: 0.82,
        pump: 0.82,
        pulseRatio: 0.5,
        bloom: 0.05,
        emphasis: 0.68,
        air: 0.37 + 0.18 * x,
        mix: 0.51,
        fold: 0.1 + 0.14 * x,
      }
  Object.assign(s.levels, {
    front: torn ? 1.05 : 1.1,
    body: torn ? 1 : 1.09,
    upper: torn ? 1.12 : 1.28,
    bus: 1,
  })
  s.master = torn ? -9.35 : -8.55
}

// Coordinates are resonance, grit and articulation on the existing editor.
// A small amount pulls every point towards its neutral value while the
// strike, oscillator pitch and low anchor stay unchanged.
const shapes = {
  call: [
    [0.18, 0.8, 0.91, 0.35],
    [0.77, 0.83, 0.57, 0.32],
    [0, 0.01, 0.03, 0.05],
  ],
  answer: [
    [0.75, 0.17, 0.42, 0.97],
    [0.46, 0.81, 0.92, 0.57],
    [0.13, 0, 0.02, 0.18],
  ],
  bite: [
    [0.71, 0.84, 0.45, 0.16],
    [0.99, 0.88, 0.32, 0.13],
    [0.45, 0.79, 0.23, 0.04],
  ],
  hollow: [
    [0.35, 0.11, 0.05, 0.29],
    [0.38, 0.12, 0.07, 0.24],
    [0, 0.02, 0, 0],
  ],
  swell: [
    [0.09, 0.19, 0.48, 0.78],
    [0.21, 0.37, 0.78, 0.93],
    [0, 0, 0.12, 0.32],
  ],
  fracture: [
    [0.34, 0.77, 0.91, 0.26],
    [0.66, 0.85, 0.99, 0.75],
    [0.42, 0.82, 0.98, 0.87],
  ],
}

export function vowel(kind: keyof typeof shapes, amount = 1): Gesture {
  const x = Math.max(0, Math.min(1, amount))
  const [resonance, grit, articulation] = shapes[kind]
  const blend = (y: number) => 0.5 + x * (y - 0.5)
  // Leave some broad, untuned rasp under even the brightest peaks.
  return {
    resonance: resonance.map((y) => 0.5 + 0.74 * x * (y - 0.5)),
    grit: grit.map(blend),
    articulation: articulation.map((y) => x * y),
  }
}
