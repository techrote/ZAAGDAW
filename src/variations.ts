import type { Chain } from './chain.ts'
import type { Takebook } from './takebook.ts'

export const choices = {
  copy: 'My edit · Copy to B',
  bass: 'Bass · Open low cut vs follow lead',
  weave: 'Weave · Off vs on',
  hats: 'Hats · Off vs on',
  piep: 'Piep · Off vs written',
  attack: 'Punch + tail space · Same timing',
  tight: 'Tighter kick · Less vowel + FX',
  vowel: 'Formant depth only',
  effects: 'Upper FX · Off vs on',
  width: 'Width · Mono vs stereo',
  bends: 'Pitch · Straight vs drawn',
}

export function compare(chain: Chain, mode: string): Takebook {
  const a = structuredClone(chain),
    b = structuredClone(chain)
  const named = (suffix: string) => chain.name.slice(0, 96 - suffix.length) + ' · ' + suffix
  const fx = chain.scenes.some(({ score: s }) => s.aux.chorus || s.aux.harmony)
  if (mode === 'bass' || mode === 'weave') {
    const rows = chain.scenes.flatMap(({ score }, i) => (score.voice.surge === undefined ? [] : [i]))
    if (!rows.length) throw Error('Enable Continuous in Voice first')
    const woven = rows.some((i) => chain.scenes[i].score.voice.weave)
    for (const i of rows) {
      const va = a.scenes[i].score.voice,
        vb = b.scenes[i].score.voice
      if (mode === 'bass') {
        va.low = 'open'
        vb.low = 'follow'
      } else {
        va.weave = 0
        if (!woven) vb.weave = 0.9
      }
    }
    a.name = named(mode === 'bass' ? 'Open low cut' : 'Weave off')
    b.name = named(mode === 'bass' ? 'Follow lead' : 'Weave on')
  } else if (mode === 'hats') {
    let found = false
    for (const { score } of a.scenes) {
      if (!score.support.air || !score.support.tick) continue
      found = true
      score.support.tick = 0
    }
    if (!found) throw Error('Choose Hats + microperc in Support and raise Hats first')
    a.name = named('Hats off')
  } else if (mode === 'piep') {
    let found = false
    for (const { score: s } of a.scenes) {
      if (s.voice.surge === undefined || !s.voice.whistle) continue
      found ||= s.hits.some((h) => h.diction > 0 && h.action !== 'rest')
      s.voice.whistle = 0
    }
    if (!found) throw Error('Select Continuous in Voice, then raise Piep and a beat’s Piep send')
    a.name = named('Piep off')
  } else if (mode === 'attack') {
    const rows = chain.scenes.flatMap(({ score }, i) =>
      score.voice.surge === undefined &&
      score.hits.some(
        (h) => h.source === 'patch' && h.velocity && h.attack && !['rest', 'hold', 'reply'].includes(h.action),
      )
        ? [i]
        : [],
    )
    if (!rows.length) throw Error('Enable the attack on a shared synth hit first')
    const enabled = rows.some((i) => chain.scenes[i].score.voice.punch || chain.scenes[i].score.voice.space)
    if (enabled) a.name = named('Without punch')
    else b.name = named('Punch')
    for (const i of rows) {
      if (enabled) {
        delete a.scenes[i].score.voice.punch
        delete a.scenes[i].score.voice.space
      } else {
        const v = b.scenes[i].score.voice
        v.punch = v.color === 'zaag' ? 0.74 : 0.85
        v.space = v.color === 'zaag' ? 0.73 : 0.62
      }
    }
  } else if (mode === 'bends') {
    let found = false
    for (const { score } of a.scenes)
      for (const hit of score.hits)
        if (hit.gesture?.pitch) {
          found ||= hit.gesture.pitch.some((n) => n !== 0)
          delete hit.gesture.pitch
        }
    if (!found) throw Error('Draw a pitch turn first in Voice → Gesture → Pitch')
    a.name = named('Straight')
  } else if (mode === 'width') {
    if (!fx) throw Error('Add chorus or harmoniser in Drive → Upper FX to compare width')
    const wide = chain.scenes.some((row) => row.width?.some((x) => x > 0))
    a.name = named('Mono')
    for (const row of a.scenes) delete row.width
    if (!wide) {
      b.name = named('Wide')
      for (const row of b.scenes) if (row.score.aux.chorus || row.score.aux.harmony) row.width = [0.9, 0.9]
    }
  } else if (mode === 'effects') {
    // Preserve the current mix on its original side so an active send
    // can be compared without replacing its interval or modulation rate.
    if (fx) a.name = named('FX off')
    else b.name = named('FX on')
    for (const { score: s } of (fx ? a : b).scenes) {
      s.aux.chorus = fx ? 0 : 0.46
      s.aux.harmony = fx ? 0 : 0.26
    }
  } else if (mode === 'vowel') {
    const full = chain.scenes.every(({ score: s }) => s.voice.formant === 1)
    if (full) b.name = named('Less vowel')
    else a.name = named('Full vowel')
    for (const { score: s } of (full ? b : a).scenes)
      s.voice.formant = full ? (s.voice.color === 'zaag' ? 0.29 : 0.17) : 1
  } else if (mode === 'tight') {
    b.name = named('Tighter')
    for (const { score: s } of b.scenes) {
      if (
        !s.hits.some(
          (h) =>
            h.source === 'patch' &&
            h.velocity &&
            h.action !== 'rest' &&
            h.action !== 'hold' &&
            h.body &&
            h.action !== 'hollow' &&
            h.action !== 'reply',
        )
      )
        continue
      const v = s.voice,
        z = v.color === 'zaag'
      v.formant = z ? 0.29 : 0.17
      v.bind = z ? 0.54 : 0.66
      v.pump = z ? 0.52 : 0.65
      v.flutter = Math.min(v.flutter, 0.05)
      v.fray = z ? 0.84 : 0.9
      v.flow = z ? 0.37 : 0.38
      s.aux = z
        ? { chorus: 0.44, harmony: 0.25, interval: 7, rate: 2.25 }
        : { chorus: 0.23, harmony: 0.12, interval: -5, rate: 1.35 }
    }
  } else if (mode === 'copy') b.name = named('Edit')
  else throw Error('Choose a comparison')
  return { version: 'zaagdaw/takes-1', a, b, selected: 1, beat: 0, favourite: null, reason: '', objection: '' }
}
