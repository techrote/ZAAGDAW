import { actionBanner } from './studio.ts'
import type { DragMode } from './arrangement.ts'
import { btn, icon, knob, param, select, pad, note, esc, opts, t, type Icon } from './design.ts'
import { neutralGesture, type Gesture } from './gesture.ts'
import { lanes, curveFor, nextAttack, type Score } from './score.ts'
import { chordNames, solve } from './harmony.ts'
import { defaultVoice } from './voice.ts'
import { backingNames } from './backing.ts'
import { trials } from './trials.ts'
import type { Render } from './engine.ts'

export const pages = {
  voice: ['Voice', 'AudioWaveform'],
  drive: ['Drive', 'Zap'],
  chords: ['Chords', 'Piano'],
  support: ['Support', 'Waves'],
  routes: ['Sidechain', 'Waypoints'],
  mixer: ['Mixer', 'SlidersHorizontal'],
  fill: ['Swerve', 'Shuffle'],
  lab: ['Compare', 'Ear'],
} as const
export type Page = keyof typeof pages
export const titles: Record<string, string> = {
  front: 'Front',
  body: 'Body',
  upper: 'Grind',
  bus: 'Joint FX',
  sample: 'Sample',
  aux: 'Upper FX',
  pluck: 'Reply',
  pad: 'Chord bed',
  tick: 'Tick',
  sub: 'Sub',
}
export const modes = {
  weights: 'Harmonic weights',
  eq: 'Moving EQ',
  retune: 'Chord tracking',
  slide: 'Whole slide',
  level: 'Level only',
}
const values = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => String(a + i))
const title = (name: string, right = '', iconName?: Icon) =>
  '<div class="heading"><h2>' +
  (iconName ? icon(iconName, 17) : '') +
  name +
  '</h2><div class="inline">' +
  right +
  '</div></div>'
const card = (x: string, cl = '') => '<section class="card ' + cl + '">' + x + '</section>'
const section = (name: string, text: string, cl = '') =>
  '<div class="minor ' + cl + '"><h3>' + name + '</h3>' + text + '</div>'
const control = (s: Score, k: string, n: string, min = 0, max = 1, step = 0.01, unit = '%') =>
  param('voice.' + k, n, s.voice[k as keyof typeof s.voice] as number, min, max, step, unit)
const b = (cmd: string, caption: string, active = false) => btn(cmd, caption, undefined, active ? 'on' : '')
export type UI = {
  page: Page
  i: number
  scope: 'patch' | 'hit' | keyof Gesture
  monitor: string
  part: number
  range: 'scene' | 'block' | 'bar' | 'hit'
  pinned: import('./lanes.ts').InkKey[]
  dragMode: DragMode
  blind: boolean
  trial: string
  compare: boolean
  alt: boolean
  character: boolean
}
export function nav(ui: UI) {
  const items = Object.entries(pages).map(([id, [label, ic]]) =>
    btn('tab:' + id, '<span>' + label + '</span>', ic, ui.page === id ? 'active' : ''),
  )
  return items.join('')
}
export function chartValues(s: Score, ui: UI) {
  const h = s.hits[ui.i]
  if (ui.scope === 'pitch') return (h.gesture?.pitch ?? [0, 0, 0, 0]).map((n) => 0.5 + n / 14)
  if (ui.scope !== 'hit' && ui.scope !== 'patch') return (h.gesture ?? neutralGesture())[ui.scope]
  const voice = h.source === 'zaag' || h.source === 'krach' ? defaultVoice(h.source) : s.voice
  return ui.scope === 'patch' ? s.voice.curve : curveFor(voice, h)
}
export function panels(s: Score, ui: UI, r?: Render) {
  const h = s.hits[ui.i],
    v = s.voice,
    bar = ui.i >> 2,
    hitKey = 'hits.' + ui.i + '.',
    p = s.support
  const vk = (k: string, n: string, min = 0, max = 1, step = 0.01, unit = '%') =>
    control(s, k, n, min, max, step, unit)
  const grid = (x: string, cols = 2) => '<div class="grid" style="--cols:' + cols + '">' + x + '</div>'
  const shape = chartValues(s, ui)
  const continuous = v.surge !== undefined
  const lanesList = Object.fromEntries(lanes.map((k) => [k, k === 'tick' && p.air ? 'Hats' : titles[k]]))
  const shared = ui.scope === 'patch'
  const gesture = !shared && ui.scope !== 'hit'
  const target = nextAttack(s, ui.i)
  const pinned = s.hits[target]?.pinAttack
  const paths = shape
    .map(
      (y, i) =>
        '<button aria-label="Point ' +
        (i + 1) +
        '" title="Drag vertically or use arrow keys" data-point="' +
        i +
        '" style="left:' +
        (i * 100) / 3 +
        '%;top:' +
        (1 - y) * 100 +
        '%" class="handle"></button>',
    )
    .join('')
  switch (ui.page) {
    case 'voice':
      return card(
        title(
          gesture ? 'Gesture · ' + pad(ui.i + 1) : 'Upper contour',
          continuous
            ? '<span class="eyebrow">LEAD · ' +
                (h.action === 'hold' ? 'HOLD' : h.action.toUpperCase()) +
                '</span>'
            : '<div class="segments">' +
                b('scope:patch', 'Shared', shared) +
                b('scope:hit', 'This hit', ui.scope === 'hit') +
                b('scope:gesture', 'Gesture', gesture) +
                '</div>',
          'Activity',
        ) +
          '<div id="scope" class="scope' +
          (ui.scope === 'pitch' ? ' pitchScope' : '') +
          '"><canvas id="wave"></canvas><div id="tracebox"><svg id="line" viewBox="0 0 600 150" preserveAspectRatio="none"><path id="trace"></path></svg>' +
          paths +
          '</div><div id="needle"></div><div class="scope-info"><span class="legend">GRIND</span><span class="legend curve">' +
          (gesture ? ui.scope.toUpperCase() : 'OPENING') +
          '</span></div><div id="ms">0 MS</div></div>' +
          '<div class="presets">' +
          (gesture
            ? '<div class="segments">' +
              b('scope:resonance', 'Resonance', ui.scope === 'resonance') +
              b('scope:grit', 'Grit', ui.scope === 'grit') +
              b('scope:articulation', 'Articulation', ui.scope === 'articulation') +
              b('scope:pitch', 'Pitch', ui.scope === 'pitch') +
              '</div>' +
              (ui.scope === 'pitch'
                ? btn('flatPitch', 'Flat', undefined, 'quiet', 'Clear the pitch gesture only')
                : btn('clearGesture', 'Clear', undefined, 'quiet', 'Clear the gestures on this beat'))
            : Object.entries({
                plain: 'Flat',
                open: 'Rise',
                close: 'Fall',
                dip: 'Dip',
                turn: 'Turn',
                late: 'Late',
              })
                .map(([k, n]) => b('curve:' + k, n))
                .join('')) +
          '</div>' +
          '<div class="under">' +
          (continuous
            ? select(hitKey + 'repeats', 'Flutter count', ['2', '3', '4', '6'], h.repeats) +
              param(hitKey + 'upperPitch', 'Lead pitch', h.upperPitch, -12, 12, 0.1, ' st') +
              param(hitKey + 'diction', 'Piep send', h.diction)
            : gesture
              ? select(hitKey + 'repeats', 'Subdivisions', ['2', '3', '4', '6'], h.repeats) +
                vk('shove', 'Shove') +
                (target < 0
                  ? '<small>No attack</small>'
                  : btn(
                      'pinNext',
                      (pinned ? 'Unpin ' : 'Pin next · ') + pad(target + 1),
                      undefined,
                      pinned ? 'on' : '',
                      'Fade earlier kick tails before this attack, including across a loop or scene boundary',
                    ))
              : select('voice.mode', 'Movement', modes, v.mode) +
                vk('follow', 'Root follow') +
                vk('motion', 'Depth')) +
          '</div>' +
          '<p class="foot">' +
          (continuous
            ? ui.scope === 'pitch'
              ? '<span id="pitchReadout"></span> · Bend the lead by up to 7 semitones over this beat. The bass keeps its pitch.'
              : 'Hold keeps the bass and lead running. Piep send briefly focuses a band of the lead on this beat.'
            : gesture
              ? h.source === 'sample' && h.action !== 'hold'
                ? 'Sample audio stays intact. Choose a synth source to hear this gesture.'
                : h.action === 'rest'
                  ? 'Select a sounding beat or a held tail to hear the gesture.'
                  : ui.scope === 'pitch'
                    ? '<span id="pitchReadout"></span> · Bend the upper by up to 7 semitones. Strike protects the first 92 ms. Holds use the whole beat.'
                    : (h.action === 'hold' ? 'Held tail · ' : 'This beat · ') +
                      (h.gesture ? 'Gesture active. ' : 'Drag to add a curve. ') +
                      'Subdivisions also set rolls and chops. Shove affects the shared voice.'
              : shared
                ? h.source !== 'patch' ||
                  h.curve ||
                  ['open', 'plain', 'close', 'cut', 'double', 'front'].includes(h.action)
                  ? 'This step has a local shape. Edit This hit or select Drawn turn to follow the shared curve.'
                  : 'Drag a point to shape the shared voice. Plain hits keep a flat contour.'
                : 'Draw a local variation. The other hits keep their shape.') +
          '</p>' +
          actionBanner(s, ui),
        'contour',
      )
    case 'drive':
      return card(
        title(
          'Upper FX',
          b('solo:aux', 'Hear return', ui.monitor === 'aux') + b('solo:mix', 'Full mix', ui.monitor === 'mix'),
          'Waves',
        ) +
          grid(
            param('aux.chorus', 'Chorus', s.aux.chorus) +
              param('aux.rate', 'Chorus rate', s.aux.rate, 0.1, 6, 0.01, ' Hz') +
              param('aux.harmony', 'Harmoniser', s.aux.harmony) +
              select(
                'aux.interval',
                'Interval',
                {
                  '-12': '−12 · Octave',
                  '-7': '−7 · Fifth',
                  '-5': '−5 · Fourth',
                  3: '+3 · Minor third',
                  4: '+4 · Major third',
                  5: '+5 · Fourth',
                  7: '+7 · Fifth',
                  12: '+12 · Octave',
                },
                s.aux.interval,
              ),
            4,
          ) +
          '<p class="foot">Upper only · ' +
          (v.routing === 'dry'
            ? 'Drive bypassed'
            : v.routing === 'joint'
              ? 'Joint drive'
              : v.routing === 'band'
                ? 'Band drive'
                : 'Upper drive') +
          ' → Chorus + harmony → Mixer</p>',
        'auxCard',
      )
    case 'chords': {
      const voices = solve(s.harmony),
        vo = voices[bar],
        reg = s.harmony.regions[bar],
        k = 'harmony.regions.' + bar + '.'
      return card(
        title(
          'Progression',
          btn('propose', 'New voicing path', 'Dices') + btn('tune', 'Tuning', 'Settings2'),
          'Piano',
        ) +
          '<div class="chordlist">' +
          s.harmony.regions
            .map(
              (c, i) =>
                '<button class="chord ' +
                (bar === i ? 'on' : '') +
                '" data-do="event:' +
                i * 4 +
                '"><span>' +
                pad(i + 1) +
                (c.locked ? icon('LockKeyhole', 12) : '') +
                (c.pin ? icon('Pin', 12) : '') +
                '</span><strong>' +
                esc(c.symbol) +
                '</strong><small>' +
                voices[i].midi.map(note).join(' ') +
                '</small></button>',
            )
            .join('') +
          '</div>' +
          '<div class="chordedit">' +
          select(k + 'symbol', 'Bar ' + pad(bar + 1), [...new Set([reg.symbol, ...chordNames])], reg.symbol) +
          select(
            k + 'inversion',
            'Inversion',
            { '-1': 'Auto', 0: 'Root', 1: 'First', 2: 'Second' },
            reg.inversion,
          ) +
          param(k + 'cents', 'Fine tune', reg.cents, -100, 100, 1, ' ct') +
          btn(
            'chordLock',
            reg.locked ? 'Locked' : 'Lock',
            reg.locked ? 'LockKeyhole' : 'LockKeyholeOpen',
            reg.locked ? 'on' : '',
          ) +
          btn('pin', reg.pin ? 'Unpin keys' : 'Pin keys', 'Pin', reg.pin ? 'on' : '') +
          '</div>' +
          '<p class="reason">' +
          esc(vo.reason) +
          ' · bass ' +
          vo.bassHz.toFixed(1) +
          ' Hz · ' +
          vo.hz.map((n) => n.toFixed(0)).join(' / ') +
          ' Hz</p>' +
          grid(
            select(
              'harmony.bass',
              'Bass movement',
              { pedal: 'Pedal', steps: 'Two-bar steps', root: 'Follow roots', inversion: 'Follow inversion' },
              s.harmony.bass,
            ) +
              param('harmony.root', 'Bass anchor', s.harmony.root, 24, 38, 1, 'note') +
              select('voice.mode', 'Upper mapping', modes, v.mode) +
              param('support.pad', 'Chord bed', p.pad),
            4,
          ) +
          '<p class="foot">A lock protects the chord during generation. Pin keeps the exact keys. Choose Chord tracking to hear the voicing inside the grind.</p>',
      )
    }
    case 'support': {
      const pk = (k: keyof typeof p, n: string) => knob('support.' + k, n, p[k] as number)
      return (
        '<div class="two">' +
        card(
          title(
            'Supporting voices',
            '<select id="backing" title="Replace the backing and its sidechains" aria-label="Backing preset"><option value="">Load backing…</option>' +
              opts(backingNames, '') +
              '</select>',
            'Waves',
          ) +
            '<div class="knobs drive">' +
            pk('pluck', 'Reply') +
            pk('pad', 'Chord bed') +
            pk('sub', 'Sub') +
            pk('tick', lanesList.tick) +
            pk('decay', 'Decay') +
            pk('spread', 'Detune') +
            '</div>' +
            '<div class="row wrap">' +
            select(
              'support.air',
              'Percussion',
              { tick: 'Tick', beat: 'Hats · On beat', air: 'Hats · 0.12 syncopation' },
              p.air ? (p.onBeat ? 'beat' : 'air') : 'tick',
            ) +
            ['pluck', 'pad', 'sub', 'tick']
              .map((x) => b('solo:' + x, lanesList[x], ui.monitor === x))
              .join('') +
            b('solo:mix', 'Mix', ui.monitor === 'mix') +
            '</div><div class="support-print"><span>Stem WAV</span>' +
            ['pluck', 'pad', 'sub', 'tick']
              .map((key) =>
                btn(
                  'stemWav:' + key,
                  lanesList[key],
                  'Download',
                  '',
                  'Download this part after sidechain processing, before the mixer fader',
                ),
              )
              .join('') +
            '</div>',
        ) +
        card(
          title('Call & response', btn('markReply', 'Place reply', 'Plus'), 'Blend') +
            grid(
              select('support.timbre', 'Timbre', ['pluck', 'brass', 'whistle', 'reed'], p.timbre) +
                select(
                  'support.phrase',
                  'Play',
                  { answer: 'On reply', lead: 'Before reply', echo: 'From contour', offbeat: 'Offbeats' },
                  p.phrase,
                ),
            ) +
            section(
              'Scale steps',
              p.phrase === 'echo'
                ? '<p class="foot">The four contour points supply the notes in this mode.</p>'
                : '<div class="motif">' +
                    p.motif
                      .map(
                        (deg, i) =>
                          '<div>' +
                          Array.from({ length: 8 }, (_, j) =>
                            btn(
                              'degree:' + i + ':' + (7 - j),
                              String(8 - j),
                              undefined,
                              deg === 7 - j ? 'on' : '',
                            ),
                          ).join('') +
                          '</div>',
                      )
                      .join('') +
                    '</div>',
            ) +
            '<p class="foot">Place a Reply on the destination beat. Offbeats play throughout the phrase.</p>',
        ) +
        '</div>'
      )
    }
    case 'routes':
      return card(
        title(
          'Sidechain matrix',
          btn('allRoutes', s.routes.some((r) => r.enabled) ? 'Bypass all' : 'Enable all', 'ToggleLeft') +
            btn('addRoute', 'Route', 'Plus'),
          'Waypoints',
        ) +
          '<p class="foot">Keys tap the original lanes. Rows process top to bottom. Listen to a key or the difference removed by the row. Offline lookahead adds no output delay.</p>' +
          '<div class="matrix">' +
          s.routes
            .map((rule, i) => {
              const base = 'routes.' + i + '.'
              const par = (k: 'depth' | 'attack' | 'hold' | 'release' | 'lookahead', l: string, max: number) =>
                param(base + k, l, rule[k], 0, max, 1, k === 'depth' ? ' dB' : ' ms')
              return (
                '<div class="route">' +
                btn('enable:' + i, pad(i + 1), undefined, rule.enabled ? 'on' : '', 'Toggle route ' + (i + 1)) +
                select(base + 'detector', 'Key', { ...lanesList, return: 'Return' }, rule.detector) +
                select(base + 'target', 'Target', lanesList, rule.target) +
                select(
                  base + 'band',
                  'Band',
                  { full: 'Full', low: 'Low', lowmid: 'Low mid', mid: 'Mid', high: 'High' },
                  rule.band,
                ) +
                par('depth', 'Depth', 36) +
                par('attack', 'Attack', 150) +
                par('hold', 'Hold', 300) +
                par('release', 'Release', 1000) +
                par('lookahead', 'Ahead', 50) +
                '<div class="inline">' +
                b('solo:key' + i, 'Key', ui.monitor === 'key' + i) +
                b('solo:diff' + i, 'Δ', ui.monitor === 'diff' + i) +
                btn('removeRoute:' + i, '', 'Trash2', 'quiet', 'Remove route') +
                '</div></div>'
              )
            })
            .join('') +
          '</div><div class="row">' +
          b('solo:mix', 'Full mix', ui.monitor === 'mix') +
          '<span class="foot">Bands at 120 Hz · 500 Hz · 3.2 kHz</span></div>',
      )
    case 'mixer':
      return card(
        title('Lane mixer', btn('resetMix', 'Unity', 'Undo2'), 'SlidersHorizontal') +
          '<div class="channels">' +
          lanes
            .map(
              (k) =>
                '<div class="channel"><label>' +
                lanesList[k] +
                '</label><canvas id="stem-' +
                k +
                '"></canvas>' +
                param('levels.' + k, 'Level', s.levels[k], 0, 2, 0.01) +
                b('solo:' + k, 'Solo', ui.monitor === k) +
                b('mute:' + k, 'Mute', !s.levels[k]) +
                '</div>',
            )
            .join('') +
          '</div>' +
          '<div class="mixer-bottom">' +
          btn('safety', 'Safety knee', 'Zap', s.safety ? 'on' : '') +
          param('master', 'Master', s.master, -36, 6, 0.5, ' dB') +
          b('solo:pre', 'Pre-master', ui.monitor === 'pre') +
          b('solo:mix', 'Mix', ui.monitor === 'mix') +
          btn('sample', 'Load sample', 'Upload') +
          '</div><p class="foot">Solo taps post-sidechain audio before the fader. Joint FX is the additive drive difference. Imported audio is embedded in saved projects.</p>',
      )
    case 'fill': {
      const f = s.fill
      return (
        '<div class="two">' +
        card(
          title('Variation window', btn('window', 'Use this bar', 'ScanLine'), 'Shuffle') +
            grid(
              select(
                'fill.from',
                'Start',
                Object.fromEntries(values(1, f.to + 1).map((x) => [+x - 1, 'Beat ' + x])),
                f.from,
              ) +
                select(
                  'fill.to',
                  'End',
                  Object.fromEntries(values(f.from + 1, f.land).map((x) => [+x - 1, 'Beat ' + x])),
                  f.to,
                ) +
                select(
                  'fill.land',
                  'Landing',
                  Object.fromEntries(
                    values(f.to + 1, s.hits.length).map((x) => [
                      x,
                      +x === s.hits.length ? 'Loop start' : 'Beat ' + (+x + 1),
                    ]),
                  ),
                  f.land,
                ),
              3,
            ) +
            '<div class="tricks">' +
            Object.entries({
              clear: 'Straight',
              hole: 'Hollow',
              break: 'Gap',
              burst: 'Burst',
              drag: 'Drag',
              linked: 'Approach',
              detour: 'Detour',
              scatter: 'Scatter',
            })
              .map(([k, l]) => btn('trick:' + k, l))
              .join('') +
            '</div>' +
            '<div class="row">' +
            btn('reroll:position', 'Move surprise', 'Shuffle') +
            btn('reroll:content', 'Change surprise', 'Dices', 'accent') +
            '</div>' +
            '<p class="foot">These edits replace unlocked steps inside the window. Pin a hit to protect it. The landing stays put.</p>',
        ) +
        card(
          title('Pulse layers', '', 'Activity') +
            grid(
              param('slow.period', 'Accent cycle', s.slow.period, 1, 32, 1, ' beats') +
                param('slow.phase', 'Offset', s.slow.phase, 0, 31, 1, ' beats') +
                param('slow.depth', 'Depth', s.slow.depth) +
                vk('rate', 'Flutter rate', 1, 12, 1, '×') +
                vk('flutter', 'Flutter') +
                vk('duty', 'Duty'),
            ) +
            '<p class="foot">Slow accents change the weight across beats. Flutter repeats the upper texture within a hit. Double creates real onsets.</p>' +
            btn('shot', 'Hear hit', 'Play', 'listen'),
        ) +
        '</div>'
      )
    }
    case 'lab':
      return card(
        title(
          'Listening bench',
          btn('blind', ui.blind ? 'Reveal' : 'Hide labels', 'Ear', ui.blind ? 'on' : ''),
          'Headphones',
        ) +
          '<p class="foot">Load a controlled session below or capture your own A. Use B to try an edit and switch during playback. Keep common gain for gaps and returns.</p>' +
          '<div class="trial-list">' +
          b('trial:revision:zaag', 'Jawbreaker', ui.trial === 'revision' && v.color === 'zaag') +
          b('trial:revision:krach', 'Undertow', ui.trial === 'revision' && v.color === 'krach') +
          Object.entries({
            vowel: 'Contour',
            pace: 'Gait',
            payoff: 'Payoff',
            link: 'Bridge',
            memory: 'Memory',
            drive: 'Drive',
            handover: 'Handover',
            placement: 'Placement',
            harmony: 'Harmony',
          })
            .map(([id, label]) => b('trial:' + id, label, id === ui.trial))
            .join('') +
          '</div>' +
          (ui.trial
            ? '<div class="trial-content">' +
              trials[ui.trial as keyof typeof trials]
                .map((l, i) =>
                  btn('stimulus:' + i, ui.blind ? 'Take ' + (i + 1) : l, 'Disc3', ui.part === i ? 'on' : ''),
                )
                .join('') +
              '</div>'
            : '') +
          '<div class="row wrap">' +
          btn('capture', 'Capture A', 'Copy') +
          btn('match', ui.compare ? 'Matched loudness' : 'Common gain', 'Headphones', ui.compare ? 'on' : '') +
          btn('favorite', 'Keep with a note', 'Heart') +
          btn('library', 'Favourites', 'FolderOpen') +
          '</div>' +
          (ui.trial === 'revision' && !ui.blind
            ? '<p class="foot">The first three takes keep the old pattern. New phrase is the 0.2 performance. Uncoupled removes the low oscillator from the drive input. Split pitch adds the new attack and moves the grind independently over a fixed pedal.</p>'
            : '<p class="foot">Try the same reply cold, after a matching cue, and after the wrong cue. The audition script adds hidden repeats and a separate level check.</p>'),
      )
  }
}
