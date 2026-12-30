import type { CydScene } from './cydScenes.ts'

// Scene slugs and preset names follow CYD-VISI0NS docs/fx-atlas/release-2026-12/fields-and-simulations.md.
// The tuning and two-channel touch renderers are specific to the performance pad.
export const fieldScenes: CydScene[] = [
  {
    id: 1,
    source: 'plasma',
    name: 'Plasma',
    presets: [
      ['Silk chamber', 90, 37, 35, 0],
      ['Solar cells', 116, 63, 72, 3],
      ['Velvet interference', 76, 41, 87, 6],
    ],
  },
  {
    id: 2,
    source: 'interference',
    name: 'Interference',
    presets: [
      ['Three sources', 80, 44, 40, 4],
      ['Prism choir', 115, 63, 82, 6],
      ['Double slit', 89, 55, 28, 0],
    ],
  },
  {
    id: 3,
    source: 'spectral',
    name: 'Spectral',
    presets: [
      ['Copper plate', 89, 47, 31, 3],
      ['Cathedral', 65, 39, 67, 7],
      ['Crossed membrane', 125, 57, 78, 1],
    ],
  },
  {
    id: 4,
    source: 'warp',
    name: 'Warp',
    presets: [
      ['Liquid marble', 78, 45, 54, 1],
      ['Caustic lens', 109, 63, 78, 4],
      ['Woven space', 105, 36, 42, 0],
    ],
  },
  {
    id: 5,
    source: 'ashfire',
    name: 'Ashfire',
    presets: [
      ['Furnace', 100, 62, 53, 3],
      ['Spirit flames', 82, 48, 85, 1],
      ['Solar corona', 133, 61, 64, 2],
    ],
  },
  {
    id: 6,
    source: 'glyphfall',
    name: 'Glyphfall',
    presets: [
      ['Rain script', 99, 47, 21, 5],
      ['Ascending cipher', 73, 70, 63, 4],
      ['Counterflow', 142, 35, 84, 0],
    ],
  },
  {
    id: 7,
    source: 'attractor',
    name: 'Attractor',
    presets: [
      ['Silk butterfly', 83, 53, 35, 6],
      ['Cinder knot', 105, 51, 41, 3],
      ['Magnetic veil', 101, 59, 56, 0],
    ],
  },
  {
    id: 8,
    source: 'flowfield',
    name: 'Flowfield',
    presets: [
      ['Vortex lattice', 92, 46, 53, 0],
      ['Twin eddies', 123, 59, 75, 1],
      ['Braided current', 83, 52, 75, 5],
    ],
  },
  {
    id: 9,
    source: 'morphogen',
    name: 'Morphogen',
    presets: [
      ['Coral labyrinth', 59, 46, 80, 1],
      ['Mitosis', 87, 45, 47, 6],
      ['Fingerprint', 74, 55, 58, 7],
    ],
  },
  {
    id: 10,
    source: 'kaleido',
    name: 'Kaleido',
    presets: [
      ['Heptagram', 78, 49, 62, 2],
      ['Orbital loom', 102, 60, 87, 0],
      ['Crystal engine', 66, 42, 44, 4],
    ],
  },
  {
    id: 11,
    source: 'reticulum',
    name: 'Reticulum',
    presets: [
      ['Living mesh', 99, 57, 56, 4],
      ['Foraging veins', 84, 35, 78, 5],
      ['Nomad colonies', 109, 54, 62, 0],
    ],
  },
  {
    id: 12,
    source: 'organism',
    name: 'Organism',
    presets: [
      ['Coral colony', 80, 49, 44, 6],
      ['Root network', 64, 54, 72, 1],
      ['Electrode garden', 112, 62, 63, 3],
    ],
  },
]
