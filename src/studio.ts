import { btn, esc, opts, pad } from './design.ts'
import { maxBars, type Score, type Hit } from './score.ts'
import { activeInk } from './inkEditor.ts'
import { inkPoints, inkBase, inkPrevious, inkValue, inkDuration, type InkKey } from './lanes.ts'
import type { UI } from './panels.ts'

const names: Record<InkKey, string> = {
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
}
export const inkPage = (key: InkKey) => (['drive', 'mix', 'fold', 'bias'].includes(key) ? 'drive' : 'voice')
export function sourceLabel(h: Hit) {
  if (h.action === 'rest') return 'Rest'
  if (h.action === 'hold') return 'Held voice'
  if (h.source === 'sample') return 'Sample'
  return h.source === 'patch' ? 'Shared synth' : h.source === 'zaag' ? 'Zaag preset' : 'Krach preset'
}
export function contourLabel(h: Hit) {
  if (h.action === 'rest' || h.source === 'sample' || h.action === 'hold') return ''
  if (h.lanes?.contour) return 'Drawn contour'
  if (h.curve) return 'Local contour'
  if (['open', 'close', 'plain', 'cut', 'double', 'front'].includes(h.action)) return 'Action contour'
  return h.source === 'patch' ? 'Shared contour' : 'Preset contour'
}

export function studioBar(s: Score, ui: UI) {
  const h = s.hits[ui.i]
  const labels = [sourceLabel(h), contourLabel(h), h.gesture ? 'Gesture' : ''].filter(Boolean)
  const keys = Object.keys(h.lanes ?? {}) as InkKey[]
  return (
    '<div class="studio-bar"><div class="segments mode-switch">' +
    btn('studio:controls', 'Controls', 'SlidersHorizontal', !ui.drawing ? 'on' : '') +
    btn('studio:draw', 'Draw envelopes', 'Activity', ui.drawing ? 'on' : '') +
    '</div><div class="beat-ledger"><b>BEAT ' +
    pad(ui.i + 1) +
    '</b><span>' +
    labels.join(' · ') +
    '</span>' +
    (keys.length
      ? '<div class="lane-tags">' +
        keys
          .map((k) =>
            btn('editLane:' + k, names[k], undefined, 'lane-tag', 'Edit drawn ' + names[k] + ' on this beat'),
          )
          .join('') +
        '</div>'
      : '') +
    '</div>' +
    btn('palette', 'Palette', 'PanelTop', ui.palette ? 'on' : '', 'Show or hide the stamp palette') +
    '</div>'
  )
}

export function stepTag(h: Hit) {
  const keys = Object.keys(h.lanes ?? {}) as InkKey[]
  if (keys.length) return '<strong class="ink-count">' + keys.length + '∿</strong>'
  if (h.gesture) return '<strong class="gesture-mark">∿</strong>'
  if (h.curve) return '<strong class="gesture-mark">◆</strong>'
  return ''
}

export function lanePath(values: number[]) {
  return values
    .map(
      (y, i) => (i ? 'L' : 'M') + ((i * 100) / (values.length - 1)).toFixed(2) + ' ' + (21 - 18 * y).toFixed(2),
    )
    .join('')
}

export function automationStrip(s: Score, ui: UI, block: Hit[]) {
  if (!ui.drawing || (ui.page !== 'drive' && ui.page !== 'voice')) return ''
  const key = activeInk(ui.page)
  const page = ui.i >> 4
  return (
    '<div class="motion-row" data-motion="' +
    key +
    '" style="--count:' +
    block.length +
    '">' +
    block
      .map((h, j) => {
        const at = page * 16 + j
        const lane = h.lanes?.[key]
        const base =
          key === 'pitch' || key === 'resonance' || key === 'grit' || key === 'articulation'
            ? h.gesture?.[key]
            : undefined
        const fadeFrom = inkPrevious(s, at, key)
        const duration = inkDuration(s, at)
        const pts = lane
          ? Array.from({ length: 48 }, (_, i) => inkValue(lane, i / 47, duration, fadeFrom))
          : inkPoints(inkBase(s, at, key), false)
        const mode = lane ? 'Drawn' : base ? 'Gesture' : 'Inherited'
        const title =
          names[key] + ' · Beat ' + (at + 1) + ' · ' + mode + (lane?.fade ? ' · ' + lane.fade + ' ms in' : '')
        return (
          '<button data-motion-at="' +
          at +
          '" data-do="event:' +
          at +
          '" class="mini-lane ' +
          (lane ? 'drawn' : base ? 'local' : '') +
          (at === ui.i ? ' current' : '') +
          '" aria-label="' +
          esc(title) +
          '" title="' +
          esc(title) +
          ' · Drag across beats to draw, Shift for a straight line">' +
          (h.action === 'rest'
            ? ''
            : '<svg viewBox="0 0 100 24" preserveAspectRatio="none">' +
              (lane?.fade
                ? '<rect x="0" y="0" width="' +
                  Math.min(100, (lane.fade * 100) / duration) +
                  '" height="24"></rect>'
                : '') +
              '<path vector-effect="non-scaling-stroke" d="' +
              lanePath(pts) +
              '"/></svg>') +
          '</button>'
        )
      })
      .join('') +
    '</div>'
  )
}

export function blockRail(s: Score, ui: UI) {
  const count = s.hits.length / 4,
    page = ui.i >> 4
  const blockButtons = Array.from({ length: Math.ceil(count / 4) }, (_, j) => {
    const beats = s.hits.slice(j * 16, j * 16 + 16)
    const summary = beats
      .map(
        (h) =>
          '<i class="' +
          (h.action === 'rest'
            ? 'silent'
            : h.lanes || h.gesture || h.curve
              ? 'custom'
              : h.action === 'hold'
                ? 'tied'
                : '') +
          '"></i>',
      )
      .join('')
    return (
      '<button class="phrase-block ' +
      (page === j ? 'chosen' : '') +
      '" data-do="page:' +
      j +
      '" data-block="' +
      j +
      '" draggable="' +
      (count >= 8) +
      '" title="Select bars or drag a block with its chords and beat envelopes"><b>' +
      pad(4 * j + 1) +
      (count === 1 ? '' : '–' + pad(Math.min(count, 4 * j + 4))) +
      '</b><span>' +
      summary +
      '</span></button>'
    )
  }).join('')
  const sizes = [1, 2, ...Array.from({ length: maxBars / 4 }, (_, i) => 4 * (i + 1))]
  const options = Object.fromEntries(sizes.map((i) => [String(i), i + (i === 1 ? ' bar' : ' bars')]))
  return (
    '<div class="arranger"><select id="bars" aria-label="Scene length" title="Resize the sequence by repeating or trimming the current pattern">' +
    opts(options, count) +
    '</select>' +
    '<div class="block-strip">' +
    blockButtons +
    '</div><div class="inline block-tools">' +
    btn('block:add', '4 bars', 'Plus', '', 'Append four empty bars') +
    btn('block:duplicate', 'Duplicate', 'Copy', '', 'Insert a copy after this four-bar section') +
    (count > 4 ? btn('block:remove', '', 'Trash2', 'square', 'Delete this four-bar section') : '') +
    '</div></div>'
  )
}

export function dragTools(ui: UI) {
  const info = {
    copy: 'Keep the source and replace the destination',
    overwrite: 'Move to the destination and leave rests behind',
    swap: 'Exchange the two positions',
  }
  return (
    '<div class="drag-modes"><span>Drag</span><div class="segments">' +
    Object.entries(info)
      .map(([key, desc]) =>
        btn(
          'moveMode:' + key,
          key[0].toUpperCase() + key.slice(1),
          undefined,
          ui.dragMode === key ? 'on' : '',
          desc,
        ),
      )
      .join('') +
    '</div><small>' +
    info[ui.dragMode] +
    '</small></div>'
  )
}

export function actionBanner(s: Score, ui: UI) {
  const h = s.hits[ui.i]
  const key: InkKey = ui.scope !== 'patch' && ui.scope !== 'hit' ? ui.scope : 'contour'
  if (key && h.lanes?.[key])
    return (
      '<div class="local-warning">' +
      btn('editLane:' + key, 'Edit envelope', 'Activity') +
      '<span>Drawn ' +
      names[key] +
      ' takes priority on this beat. These four points set the underlying gesture.</span></div>'
    )
  if (ui.scope === 'hit' && h.curve && h.source === 'patch' && !['rest', 'hold'].includes(h.action))
    return (
      '<div class="shape-link">' +
      btn('linkContour', 'Remove local contour', 'Repeat2', '', 'Restore the contour from this action') +
      '</div>'
    )
  return ''
}
