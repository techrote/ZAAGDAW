// Stored lanes are always normalized. The instrument, editor, and MIDI share the same ranges.
export const groups = {
  Lead: ['contour', 'pitch', 'resonance', 'grit', 'articulation', 'upper', 'body'],
  Grind: [
    'sweep',
    'tilt',
    'grain',
    'split',
    'motion',
    'tear',
    'bloom',
    'focus',
    'fray',
    'formant',
    'throat',
    'whistle',
    'bind',
  ],
  Pulse: ['flutter', 'rate', 'phase', 'duty', 'pump', 'flow', 'pulseRatio', 'follow', 'curveMs'],
  Attack: ['mass', 'smack', 'shove', 'punch', 'space', 'strike', 'impact', 'click', 'clickMs'],
  Continuous: ['surge', 'weave'],
  'Upper FX': ['chorus', 'chorusRate', 'harmoniser'],
  Drive: ['drive', 'fold', 'bias', 'emphasis', 'air', 'mix', 'coupling', 'pressure'],
} as const
export type InkKey = (typeof groups)[keyof typeof groups][number]
export const keys = Object.values(groups).flat() as InkKey[]
export const names: Record<InkKey, string> = {
  contour: 'Opening',
  resonance: 'Resonance',
  grit: 'Grit',
  articulation: 'Articulation',
  pitch: 'Pitch',
  body: 'Body',
  upper: 'Upper',
  drive: 'Drive',
  mix: 'Wet',
  fold: 'Fold',
  bias: 'Bias',
  sweep: 'Sweep',
  tilt: 'Tilt',
  grain: 'Grain',
  split: 'Split',
  motion: 'Depth',
  tear: 'Tear',
  bloom: 'Bloom',
  focus: 'Mid focus',
  fray: 'Fray',
  formant: 'Formant',
  throat: 'Throat',
  whistle: 'Piep',
  bind: 'Bind',
  flutter: 'Flutter',
  rate: 'Rate',
  phase: 'Phase',
  duty: 'Duty',
  pump: 'Pump',
  flow: 'Flow',
  pulseRatio: 'Pulse ratio',
  follow: 'Root follow',
  curveMs: 'Contour time',
  mass: 'Mass',
  smack: 'Smack',
  shove: 'Shove',
  punch: 'Punch',
  space: 'Tail space',
  strike: 'Strike',
  impact: 'Impact',
  click: 'Click',
  clickMs: 'Click length',
  surge: 'Surge',
  weave: 'Weave',
  chorus: 'Chorus',
  chorusRate: 'Chorus rate',
  harmoniser: 'Harmoniser',
  emphasis: 'Pre tilt',
  air: 'Post air',
  coupling: 'Body coupling',
  pressure: 'Kick pressure',
}
export const isAuxKey = (key: InkKey): key is (typeof groups)['Upper FX'][number] =>
  (groups['Upper FX'] as readonly string[]).includes(key)
export const inkPage = (key: InkKey) =>
  (groups.Drive as readonly string[]).includes(key) || isAuxKey(key) ? 'drive' : 'voice'
const scaled: Partial<Record<InkKey, [number, number, string]>> = {
  chorusRate: [0.1, 6, ' Hz'],
  rate: [1, 12, '×'],
  pulseRatio: [0.5, 3, '×'],
  clickMs: [1, 30, ' ms'],
  curveMs: [0, 1200, ' ms'],
  pitch: [-7, 7, ' st'],
}
export const physical = (key: InkKey, value: number) => {
  const scale = scaled[key]
  return scale ? scale[0] + value * (scale[1] - scale[0]) : value
}
export const normalized = (key: InkKey, value: number) => {
  const scale = scaled[key]
  return scale ? (value - scale[0]) / (scale[1] - scale[0]) : value
}
const percent: [number, number, string] = [0, 100, '%']
export const dialRange = (key: InkKey) => scaled[key] ?? percent
export const displayValue = (key: InkKey, value: number) => {
  const [lo, hi] = dialRange(key)
  return Math.round(100 * (lo + (hi - lo) * value)) / 100
}
export const isInkKey = (key: string): key is InkKey => Object.hasOwn(names, key)
