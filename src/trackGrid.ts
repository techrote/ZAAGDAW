import { pageSize } from './arrangement.ts'
import { btn, esc, icon, opts, pad, param, select, t } from './design.ts'
import { activeInk } from './inkEditor.ts'
import type { InkKey } from './lanes.ts'
import { groups, keys, names } from './parameters.ts'
import type { UI } from './panels.ts'
import { actions, maxBars, type Hit, type Score } from './score.ts'
import { automationStrip, dragTools, laneTone, stepTag } from './studio.ts'

const lengths = [1, 2, ...Array.from({ length: maxBars / 4 }, (_, i) => 4 * (i + 1))]
const sizes = Object.fromEntries(lengths.map((n) => [n, n + (n === 1 ? ' bar' : ' bars')]))
const ranges = { scene: 'All', block: '4 bars', bar: 'Bar', hit: 'Hit' }
const sources = { patch: 'Shared', zaag: 'Zaag', krach: 'Krach', sample: 'Sample' }
export const beatLabels = {
  ...actions,
  turn: 'Turn',
  upper: 'Roll',
  front: 'Smack',
  hold: 'Hold',
  cut: 'Cut',
  open: 'Rise',
  close: 'Fall',
  double: '2 hits',
  drag: 'Drag',
}

function beat(h: Hit, i: number, selected: boolean, landing: boolean) {
  const details = [
    'Beat ' + (i + 1),
    actions[h.action],
    sources[h.source],
    h.gesture && 'Gesture',
    h.lanes && 'Drawn ' + Object.keys(h.lanes).join(', '),
    h.pinAttack && 'Pinned attack',
    h.locked && 'Locked',
  ]
    .filter(Boolean)
    .join(' · ')
  const cls = ['step', h.action === 'rest' && 'empty', selected && 'selected', landing && 'landing']
    .filter(Boolean)
    .join(' ')
  const mark = h.locked ? icon('LockKeyhole', 11) : h.source !== 'patch' ? esc(h.source[0].toUpperCase()) : ''
  const caption = h.action === 'hold' && h.chop > 0 ? 'Chop ×' + h.repeats : beatLabels[h.action]
  return `<button class="${cls}" data-do="event:${i}" data-event="${i}" aria-pressed="${selected}" draggable="true" ${t(details)}>
    <span>${pad(i + 1)}${h.pinAttack ? '<strong class="attack-mark">▲</strong>' : stepTag(h)}${mark}</span>
    <canvas id="hit-${i}"></canvas><small>${caption}</small>
  </button>`
}

function row(s: Score, ui: UI, index: number) {
  const offset = index * pageSize
  const hits = s.hits.slice(offset, offset + pageSize)
  const first = offset / 4
  const selected = index === Math.floor(ui.i / pageSize)
  const range = hits.length === 4 ? 'bar 1' : 'bars ' + (first + 1) + '–' + (first + hits.length / 4)
  const many = s.hits.length > pageSize
  const draggable = hits.length === pageSize
  const bars = Array.from({ length: hits.length / 4 }, (_, j) => {
    const bar = first + j
    const symbol = esc(s.harmony.regions[bar].symbol)
    return `<button class="bar" data-do="bar:${bar}" title="Go to bar ${bar + 1}">
      <span>BAR ${pad(bar + 1)}</span><b>${symbol}</b><i></i></button>`
  }).join('')
  const cells = hits
    .map((h, j) => beat(h, offset + j, ui.i === offset + j, s.fill.land === offset + j))
    .join('')
  const active = ui.page === 'voice' || ui.page === 'drive' ? activeInk(ui.page) : undefined
  // Keep pinned lanes in place as the selection changes. A transient lane
  // follows the large editor only when its parameter isn't already pinned.
  const strips = active
    ? [...new Set([...ui.pinned, active])]
        .map((key) => automationStrip(s, ui, hits, index, key, active))
        .join('')
    : ''
  return `<div class="track-row${selected ? ' chosen' : ''}" data-row="${index}" style="--count:${hits.length}">
    <div class="track-head">
      <button class="row-grip" data-do="row:${index}" data-block="${index}" draggable="${draggable}" ${t('Select ' + range + (draggable ? ' or drag onto another row number with chords and beat envelopes' : ''))}>
        <span>ROW</span><b>${pad(index + 1)}</b>
      </button>
      <div class="row-actions">
        ${s.hits.length < maxBars * 4 ? btn('block:duplicate:' + index, '', 'Copy', '', 'Duplicate ' + range + ' below') : ''}
        ${many ? btn('block:remove:' + index, '', 'Trash2', '', 'Delete ' + range) : ''}
      </div>
    </div>
    <div class="track-body">
      <div class="barrow">${bars}</div>
      <div class="steps">${cells}</div>
    </div>
    ${strips}
  </div>`
}

// This is a drop target only. A new row enters the score on a click or a successful drop.
function extension(n: number) {
  if (n < pageSize || n >= maxBars * 4) return ''
  const slots = Array.from({ length: pageSize }, (_, j) => {
    const i = n + j
    return `<button data-next-beat="${i}" data-do="extend:${i}" ${t('Add four empty bars and select beat ' + (i + 1))}>${pad(i + 1)}</button>`
  }).join('')
  return `<div class="append-row" data-next-row="${n}" style="--count:${pageSize}">
    <button data-do="extendRow:${n}" ${t('Add four empty bars or drag a row here')}> ${icon('Plus', 15)} Row</button>
    <div><span>Bars ${pad(n / 4 + 1)}–${pad(n / 4 + 4)}</span> Drop a beat or row here, or click a slot to add four bars.
    <div class="next-slots">${slots}</div></div>
  </div>`
}

function inspector(s: Score, i: number) {
  const h = s.hits[i]
  const k = 'hits.' + i + '.'
  return `<div class="editstrip" role="group" aria-label="Beat ${i + 1}">
    <div class="hitbadge"><small>BEAT</small><b>${pad(i + 1)}</b></div>
    ${select(k + 'action', 'Action', actions, h.action)}
    ${select(k + 'source', 'Source', sources, h.source)}
    ${param(k + 'velocity', 'Level', h.velocity, 0, 1.25)}
    ${param(k + 'length', 'Length', h.length, 0.12, 1.5)}
    ${param(k + 'tail', 'Tail', h.tail)}
    ${
      h.source === 'sample'
        ? '<span class="foot">Whole sample</span><span class="foot">Drive bypassed</span>'
        : param(k + 'body', 'Body', h.body) + param(k + 'bend', 'Pitch', h.bend, -12, 12, 0.1, ' st')
    }
    <div class="beat-tools">
      ${btn('lockHit', '', h.locked ? 'LockKeyhole' : 'LockKeyholeOpen', h.locked ? 'on' : '', h.locked ? 'Unlock beat' : 'Protect beat from variations and drops')}
      ${btn('hitEdit', '', 'Settings2', '', 'Edit all beat controls')}
      ${btn('editBeat', 'Draw', 'Activity', '', 'Jump to this beat in the envelope editor')}
    </div>
  </div>`
}

function laneMenu(ui: UI) {
  if (ui.page !== 'voice' && ui.page !== 'drive') return ''
  const key = activeInk(ui.page)
  const menu = (available: InkKey[], selected?: InkKey) =>
    Object.entries(groups)
      .map(([section, items]) => {
        const list = items.filter((k) => available.includes(k))
        if (!list.length) return ''
        const labels = Object.fromEntries(list.map((k) => [k, names[k]]))
        return `<optgroup label="${section}">${opts(labels, selected)}</optgroup>`
      })
      .join('')
  const unpinned = keys.filter((k) => !ui.pinned.includes(k))
  return `<div class="track-lane" style="--lane-tone:${laneTone(key)}">
    ${icon('Activity', 14)}
    <select id="trackLane" aria-label="Current envelope" title="Choose the envelope to draw across rows">${menu(keys, key)}</select>
    <label class="add-lane">${icon('Plus', 13)}Lane
      <select id="pinLane" ${t('Pin another editable lane under every row')} ${unpinned.length ? '' : 'disabled'}>
        <option value="" selected disabled>Add lane</option>${menu(unpinned)}
      </select>
    </label>
  </div>`
}

function toolbar(s: Score, ui: UI) {
  const controls = Object.entries(ranges)
    .map(([key, label]) => btn('range:' + key, label, undefined, ui.range === key ? 'on' : ''))
    .join('')
  return `<div class="track-tools">
    <div class="row-count">
      <h2>${icon('PanelTop', 17)}Sequence</h2>
      <select id="bars" aria-label="Scene length" title="Repeat or trim to fit">${opts(sizes, s.hits.length / 4)}</select>
      ${s.hits.length < maxBars * 4 ? btn('block:add', '4 bars', 'Plus', '', 'Add an empty row of four bars') : ''}
    </div>
    ${laneMenu(ui)}
    ${dragTools(ui)}
    <div class="row-range"><span>Play</span><div class="segments">${controls}</div></div>
    ${btn('trick:surprise', 'Swerve', 'Shuffle', '', 'Change the variation window')}
  </div>`
}

export function sequencer(s: Score, ui: UI) {
  if (ui.blind)
    return '<section class="card seq"><div id="overview"><i id="playline"></i></div><p class="foot">The score is hidden during playback. Reveal the takes or switch panels to inspect the recipe.</p></section>'
  const rows = Array.from({ length: Math.ceil(s.hits.length / pageSize) }, (_, i) => row(s, ui, i))
  const divisions = s.hits.length <= pageSize ? s.hits.length : s.hits.length / 4
  return `<section class="card seq track-grid" aria-label="Sequence">
    <div class="track-controls">
      ${toolbar(s, ui)}
      <div id="overview" style="--divisions:${divisions}" title="Seek in the sequence"><canvas id="overviewWave"></canvas><i id="playline"></i></div>
      ${inspector(s, ui.i)}
    </div>
    <div class="timeline" style="--bar-count:${Math.min(4, s.hits.length / 4)}">${rows.join('')}${extension(s.hits.length)}</div>
  </section>`
}
