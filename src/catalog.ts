import { create, patterns, type Score } from './score.ts'
import { soloVoice } from './voicePresets.ts'

const demos = new Map<string, () => Score>(patterns.map((name, i) => [name, () => create(i)]))
for (const family of ['zaag', 'krach'] as const) {
  demos.set(soloVoice(family).name, () => soloVoice(family))
}
for (const index of [6, 7]) {
  const name = patterns[index] + ' · 0.1'
  demos.set(name, () => ({ ...create(index, true), name }))
}

export const demoNames = [...demos.keys()]
export function demo(name: string) {
  const factory = demos.get(name)
  if (!factory) throw Error('Unknown scene')
  return factory()
}
