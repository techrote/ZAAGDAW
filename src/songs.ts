import type { Chain } from './chain.ts'
import { songs04 } from './legacySongs.ts'
import { velvet05 } from './velvet05.ts'
import { tide05 } from './tide05.ts'

export { priorSongs, songs04 } from './legacySongs.ts'

export function songs(): Chain[] {
  const [teeth, tide] = songs04()
  return [velvet05(teeth), tide05(tide)]
}

// C leaves the entire 0.4 performance intact, including old hit overrides,
// envelopes, gain staging, rhythm, layers and FX. Only the synth patch changes.
export function voiceOn04(index: number): Chain {
  const score = songs04()[index],
    next = songs()[index]
  score.name += ' · 0.5 voice on 0.4'
  score.scenes.forEach(({ score }, i) => (score.voice = structuredClone(next.scenes[i].score.voice)))
  return score
}
