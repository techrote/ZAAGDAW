import { btn, icon, knob, opts, param, select } from './design.ts'
import { isInkKey } from './parameters.ts'
import type { Render } from './engine.ts'
import type { UI } from './panels.ts'
import type { Score } from './score.ts'
import { patchNames } from './stress.ts'

const shapes = {
  zaag: 'M0 13L7 2V13L14 2V13L21 2V13L28 2',
  krach: 'M0 7H2V2H6V13H9V5H12V11H16V1H20V13H23V5H26V9H28',
}

export function rack(s: Score, ui: UI, r?: Render) {
  const v = s.voice
  const continuous = v.surge !== undefined
  const dry = v.routing === 'dry'
  const h = s.hits[ui.i]
  const bass = r?.chords[ui.i >> 2]?.bassHz
  const color = (key: keyof typeof shapes, name: string) =>
    btn(
      'color:' + key,
      `<svg aria-hidden="true" width="25" height="14" viewBox="0 0 28 15"><path d="${shapes[key]}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>${name}`,
      undefined,
      v.color === key ? 'chosen' : '',
      continuous
        ? 'Change the lead color to ' + name
        : 'Replace the shared voice with the default ' + name + ' patch',
    )
  function dial(key: keyof typeof v, name: string) {
    const control =
      key === 'rate'
        ? knob('voice.rate', name, v.rate, 1, 12, 1, '×')
        : knob('voice.' + key, name, v[key] as number)
    if (!isInkKey(key)) return control
    const local = !!h.lanes?.[key]
    const link = btn(
      'editLane:' + key,
      name,
      undefined,
      local ? 'drawn' : '',
      (local ? 'Edit the ' : 'Draw a ') + name + ' envelope on beat ' + (ui.i + 1),
    )
    return `<div class="rack-lane">${control}${link}</div>`
  }
  const main = continuous
    ? dial('mass', 'Mass') + dial('tilt', 'Tilt') + dial('grain', 'Grain') + dial('pump', 'Pump')
    : dial('sweep', 'Sweep') + dial('tilt', 'Tilt') + dial('grain', 'Grain') + dial('split', 'Split')
  const character = !continuous && ui.character
  const routes = { dry: 'Dry', upper: 'Upper', band: '460 Hz – 5.6 kHz', joint: 'Joint' }
  const route = Object.entries(routes)
    .map(([key, label]) => btn('set:voice.routing:' + key, label, undefined, key === v.routing ? 'chosen' : ''))
    .join('')
  return `<div class="sound-rack">
    <section class="engine rack-module" aria-label="Shared voice">
      <div class="rack-head">
        <h2>${icon('AudioWaveform', 18)}Voice</h2>
        <span class="eyebrow">${bass ? bass.toFixed(1) + ' HZ · LOW' : ''}</span>
        ${btn('shot', 'Hear hit', 'Play', 'rack-shot', 'Audition the selected hit (H)')}
        ${btn('resetVoice', '', 'Undo2', 'quiet', 'Reset the shared voice and drive')}
      </div>
      <div class="rack-choices">
        ${color('zaag', 'Zaag')}${color('krach', 'Krach')}
        <select id="patch05" title="Apply a shared voice and a gesture on the selected beat" aria-label="Voice patch">
          <option value="">Patches…</option>${opts(patchNames, '')}
        </select>
      </div>
      <div class="rack-dials">
        ${main + dial('flutter', 'Flutter') + dial('rate', 'Rate')}
      </div>
      <div class="rack-params">
        ${
          continuous
            ? param('voice.surge', 'Surge', v.surge!) +
              param('voice.whistle', 'Piep', v.whistle) +
              select(
                'voice.low',
                'Bass source',
                { classic: 'Pulse · 0.11', follow: 'Follow lead', open: 'Open low cut' },
                v.low ?? 'classic',
              ) +
              param('voice.weave', 'Weave', v.weave ?? 0)
            : param('voice.punch', 'Punch', v.punch ?? 0) + param('voice.space', 'Tail space', v.space ?? 0)
        }
      </div>
      <div class="rack-options">
        ${btn('continuous', 'Continuous', 'Activity', continuous ? 'chosen' : '', 'Switch between a continuous lead and a struck voice')}
        ${continuous ? '' : btn('character', 'Character', character ? 'Minus' : 'Plus', character ? 'chosen' : '', character ? 'Hide character dials' : 'Show character dials alongside the main dials')}
        ${btn('details', 'Fine controls', 'Settings2')}
      </div>
      ${
        character
          ? `<div class="rack-dials">
        ${dial('smack', 'Smack')}${dial('mass', 'Mass')}${dial('focus', 'Focus')}
        ${dial('pump', 'Pump')}${dial('impact', 'Impact')}${dial('shove', 'Shove')}
      </div>`
          : ''
      }
    </section>
    <section class="rack-module rack-drive" aria-label="Shared drive">
      <div class="rack-head">
        <h2>${icon('Zap', 18)}Drive</h2>
        ${select('voice.oversample', 'Oversampling', { '1': '1×', '2': '2×', '4': '4×', '8': '8×' }, v.oversample)}
        ${btn('bypass', dry ? 'Enable' : 'Bypass', 'ToggleLeft', dry ? 'chosen' : '', dry ? 'Restore the previous route' : 'Bypass distortion and pressure')}
      </div>
      <div class="rack-choices" role="group" aria-label="Distortion routing">${route}</div>
      <div class="rack-dials">
        ${dial('drive', 'Drive')}${dial('fold', 'Fold')}${dial('bias', 'Bias')}
        ${dial('emphasis', 'Pre tilt')}${dial('air', 'Post air')}${dial('mix', 'Wet')}
      </div>
      <div class="rack-params">
        ${param('voice.pressure', 'Kick pressure', v.pressure)}
        ${continuous || v.routing === 'upper' || v.routing === 'band' ? param('voice.coupling', 'Body coupling', v.coupling) : ''}
      </div>
    </section>
  </div>`
}
