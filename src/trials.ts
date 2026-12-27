import { type Score, create, hit, swerve } from './score.ts'
import { defaultVoice, extension } from './voice.ts'
import { splitVoice } from './voicePresets.ts'
import { db } from './engine.ts'
import { measure } from './meter.ts'

export const trials = {
  vowel: ['Still', 'Opening weights', 'Moving EQ', 'Upper tuning', 'Level contour', 'Whole slide'],
  pace: ['Short body', 'Held body', 'Flutter', 'Double strike'],
  payoff: ['Straight', 'Low hole', 'Full gap', 'Upper roll', 'Tail carry'],
  link: ['Approach', 'Detour', 'Blank space'],
  memory: ['Cold', 'Matching cue', 'Wrong cue'],
  drive: ['Untouched', 'Upper only', 'Band', 'Shared bus'],
  handover: ['Inside the kick', 'Roll only', 'Answer', 'Answer with pocket', 'Shorter tail'],
  placement: ['Fixed fill', 'Scattered fill', 'Straight', 'Same fill earlier'],
  harmony: ['Pedal', 'Moving bass', 'Voiced top'],
  revision: ['Original', 'Redialled', 'New synth', 'New phrase', 'Uncoupled', 'Split pitch'],
}
export type Trial = keyof typeof trials

// Changes are confined to the intervention. Compare isolated mechanisms before layering.
export function experiment(group: Trial, index: number, color: Score['voice']['color'] = 'zaag'): Score {
  if (group === 'revision') {
    const id = color === 'zaag' ? 6 : 7
    const s = index === 5 ? splitVoice(color) : create(id, index < 3)
    // The first three takes use the same score. Compare new settings on
    // the old signal path before giving the new processing any credit.
    if (index === 1 || index === 2) {
      const patch = create(id)
      s.voice = patch.voice
      s.levels = patch.levels
      if (index === 1) Object.assign(s.voice, extension)
    }
    if (index === 4) s.voice.coupling = 0
    s.name += ' · ' + trials.revision[index]
    return s
  }
  const s = create(group === 'harmony' ? 3 : 5)
  s.voice = defaultVoice(color)
  s.name = color + ' · ' + trials[group][index]
  s.safety = false
  s.master = -6
  s.routes.forEach((x) => (x.enabled = false))
  s.slow.depth = 0.13
  if (group === 'harmony') {
    s.voice.mode = index === 2 ? 'retune' : 'weights'
    s.harmony.bass = index === 1 ? 'root' : 'pedal'
    s.hits.forEach((h, i) => {
      if (i % 4 === 2) h.action = 'turn'
    })
  } else if (group === 'drive' || group === 'vowel') {
    s.hits[9].action = s.hits[11].action = s.hits[14].action = 'turn'
    s.hits[15].action = 'cut'
    if (group === 'vowel') {
      s.voice.mode = (['weights', 'weights', 'eq', 'retune', 'level', 'slide'] as const)[index]
      if (index === 0) s.voice.motion = 0
      // A still EQ or retuned bank can already sound unlike the dry setup.
      // Use one common source for everything except the authored turns.
      for (const h of s.hits)
        if (h.action === 'plain' || h.action === 'cut') {
          h.source = color
          h.curve = [0.5, 0.5, 0.5, 0.5]
        }
    } else s.voice.routing = (['dry', 'upper', 'band', 'joint'] as const)[index]
  } else if (group === 'pace') {
    s.voice.flutter = index === 2 ? 0.84 : 0
    for (const h of s.hits) {
      h.body = index === 0 ? 0.44 : 1
      if (index === 3) h.action = 'double'
    }
  } else if (group === 'payoff') {
    s.hits[10].action = 'turn'
    swerve(s, (['clear', 'hole', 'break', 'burst', 'drag'] as const)[index])
    if (index === 1) s.hits[15].attack = false
  } else if (group === 'link') {
    swerve(s, (['linked', 'detour', 'clear'] as const)[index])
    if (index === 2) for (let i = 12; i < 16; i++) s.hits[i].action = 'rest'
  } else if (group === 'memory') {
    s.support.phrase = 'lead'
    s.support.pluck = index === 0 ? 0 : 0.95
    s.support.motif = index === 2 ? [6, 2, 4, 1] : [1, 6, 4, 2]
    s.hits[13].action = 'rest'
    s.hits[14].action = 'reply'
    s.hits[14].curve = [1 / 7, 6 / 7, 4 / 7, 2 / 7]
    s.hits[15].action = 'turn'
    s.hits[15].curve = s.hits[14].curve
  } else if (group === 'handover') {
    // Keep the exposed low gap, answer duration and all surrounding hits fixed.
    // Only the reply detector is active for the pocket comparison.
    const h = s.hits[14]
    h.action = index === 1 ? 'upper' : 'turn'
    h.curve = [0.12, 0.9, 0.57, 0.15]
    h.body = 0
    h.attack = false
    if (index >= 2) {
      h.action = 'reply'
      s.voice.whistle = 0
      s.support.pluck = 0.98
      s.support.phrase = 'echo'
      h.tail = index === 4 ? 0.31 : 1
      s.routes[2].enabled = index === 3
      s.routes[2].depth = 16
    } else h.tail = 0.46
  } else if (group === 'placement') {
    if (index === 0 || index === 3) {
      const i = index === 0 ? 13 : 9
      s.hits[i] = hit(i, 'cut')
      s.hits[i + 1] = hit(i + 1, 'upper')
      s.hits[i + 2] = hit(i + 2, 'hollow')
    } else if (index === 1) {
      s.fill.from = 1
      swerve(s, 'scatter')
    }
  }
  return s
}
export type Meter = ReturnType<typeof measure>
export function trims(ms: Meter[], match = true) {
  const target = Math.min(...ms.filter((m) => m.lufs > -110).map((m) => m.lufs), -16)
  const offsets = ms.map((m) => (match && m.lufs > -110 ? target - m.lufs : 0))
  const head = Math.min(0, ...ms.map((m, i) => -1.8 - m.truePeakDb - offsets[i]))
  return offsets.map((x) => x + head)
}
export function adjusted(x: Float32Array, trim: number) {
  const gain = db(trim)
  return x.map((y) => y * gain)
}
