import { gyre } from './gyre.ts'
import { create, patterns, type Score } from './score.ts'
import { soloVoice, splitVoice } from './voicePresets.ts'

const demos = new Map<string, () => Score>(patterns.map((name, i) => [name, () => create(i)]))
for (const family of ['zaag', 'krach'] as const) {
  demos.set(soloVoice(family).name, () => soloVoice(family))
}
for (const index of [6, 7]) {
  demos.set(patterns[index], () => splitVoice(index === 6 ? 'zaag' : 'krach'))
  for (const rev of ['0.2', '0.1']) {
    const name = patterns[index] + ' · ' + rev
    demos.set(name, () => ({ ...create(index, rev === '0.1'), name }))
  }
}

demos.set('Gyre', gyre)
export const demoNames = [...demos.keys()]
export function demo(name: string) {
  const factory = demos.get(name)
  if (!factory) throw Error('Unknown scene')
  return factory()
}
