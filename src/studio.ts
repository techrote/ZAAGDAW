import { btn, esc, icon, pad, t } from './design.ts'
import { type Score, type Hit } from './score.ts'
import { names, inkPage } from './parameters.ts'
import { inkPoints, inkBase, inkPrevious, inkValue, inkDuration, type InkKey } from './lanes.ts'
import type { UI } from './panels.ts'

export { names, inkPage }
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

// Keep the selected source and its local overrides visible next to the drawing.
export function studioBar(s: Score, ui: UI) {
  const h = s.hits[ui.i]
  const labels = [sourceLabel(h), contourLabel(h), h.gesture ? 'Gesture' : ''].filter(Boolean)
  const keys = Object.keys(h.lanes ?? {}) as InkKey[]
  const go = (step: number) =>
    btn(
      'stepBy:' + step,
      '',
      step < 0 ? 'ChevronLeft' : 'ChevronRight',
      'square',
      step < 0 ? 'Previous beat' : 'Next beat',
    )
  return (
    '<div class="beat-ledger"><div class="beat-move">' +
    go(-1) +
    btn(
      'locateSelection',
      'Bar ' + pad(1 + (ui.i >> 2)) + ' · ' + (1 + (ui.i % 4)),
      undefined,
      'locator',
      'Show the selected beat in the sequence',
    ) +
    go(1) +
    '</div><span>' +
    labels.join(' · ') +
    '</span><div class="lane-tags">' +
    (keys.length
      ? keys
          .map(
            (k) =>
              '<button class="lane-tag" data-do="showLane:' +
              k +
              '" style="--tag:' +
              laneTone(k) +
              '" ' +
              t('Edit drawn ' + names[k] + ' on this beat') +
              '>' +
              names[k] +
              '</button>',
          )
          .join('')
      : '<small>No drawn lanes</small>') +
    (keys.some((k) => !ui.pinned.includes(k))
      ? btn('pinDrawn', 'Pin drawn', 'Pin', 'lane-tag', 'Keep this beat’s drawn parameters under every row')
      : '') +
    '</div></div>'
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
  if (values.every((v) => v === values[0])) return 'M0 ' + (21 - 18 * values[0]).toFixed(2) + 'H100'
  return values
    .map(
      (y, i) => (i ? 'L' : 'M') + ((i * 100) / (values.length - 1)).toFixed(2) + ' ' + (21 - 18 * y).toFixed(2),
    )
    .join('')
}

// A short flat lane needs only its endpoints. Only a drawn transition reads
// the preceding beat, so large arrangements can show many inherited lanes.
export function motionPath(s: Score, i: number, key: InkKey) {
  const lane = s.hits[i].lanes?.[key]
  if (lane?.fade) {
    const from = inkPrevious(s, i, key)
    const duration = inkDuration(s, i)
    return lanePath(Array.from({ length: 64 }, (_, j) => inkValue(lane, j / 63, duration, from)))
  }
  if (lane) return lanePath(lane.points)
  const base = inkBase(s, i, key)
  return lanePath(base.length === 4 ? inkPoints(base, false) : base)
}

// Keep each parameter's colour when the user changes focus or pin order.
const colours: Partial<Record<InkKey, string>> = {
  contour: '#65edca',
  resonance: '#85c8ff',
  grit: '#c5a7ff',
  articulation: '#d4e887',
  pitch: '#ff9dbd',
  body: '#81afff',
  upper: '#68d7ff',
  drive: '#ffb369',
  bias: '#ed98db',
  fold: '#ff9188',
  mix: '#ffda83',
}
export function laneTone(key: InkKey) {
  const voice = ['#7ee3f8', '#85e6b6', '#f0a8dc', '#aaaaff', '#b5e688']
  const drive = ['#ff998c', '#ffc66f', '#fcaace']
  const family = inkPage(key) === 'drive' ? drive : voice
  return colours[key] ?? family[Object.keys(names).indexOf(key) % family.length]
}

export function automationStrip(s: Score, ui: UI, block: Hit[], row: number, key: InkKey, active: InkKey) {
  const selected = key === active
  const pinned = ui.pinned.includes(key)
  const tint = '--lane-tone:' + laneTone(key)
  const label = names[key]
  const hint =
    (pinned ? 'Unpin ' : 'Keep ') +
    label +
    (pinned ? ' from all rows. Drawings stay saved.' : ' visible on every row.')
  return (
    `<div class="motion-head" style="${tint}">
      <button class="motion-name" aria-pressed="${selected}" data-do="showLane:${key}" ${t('Edit ' + label + ' · Drag across beats or Shift-drag between rows for a ramp')}>${esc(label)}</button>
      <button class="motion-pin" aria-pressed="${pinned}" data-do="pinLane:${key}" ${t(hint)}>${icon('Pin', 13)}</button>
      <button class="lane-size" data-size-lane="${key}" ${t('Resize ' + label + ' · Drag vertically or click to toggle height. Use ↑ ↓ for fine adjustment.')}></button>
    </div>` +
    '<div class="motion-row" data-motion="' +
    key +
    '" data-active="' +
    selected +
    '" style="' +
    tint +
    ';min-height:var(--height-' +
    key +
    ',27px);--count:' +
    block.length +
    '">' +
    block
      .map((h, j) => {
        const at = row * 16 + j
        const lane = h.lanes?.[key]
        const base =
          key === 'pitch' || key === 'resonance' || key === 'grit' || key === 'articulation'
            ? h.gesture?.[key]
            : undefined
        const mode =
          h.action === 'rest'
            ? 'Rest'
            : h.source === 'sample'
              ? 'Sample'
              : lane
                ? 'Drawn'
                : base
                  ? 'Gesture'
                  : 'Inherited'
        const title =
          names[key] + ' · Beat ' + (at + 1) + ' · ' + mode + (lane?.fade ? ' · ' + lane.fade + ' ms in' : '')
        return (
          '<button data-motion-at="' +
          at +
          '" data-do="motionBeat:' +
          at +
          ':' +
          key +
          '" class="mini-lane ' +
          (lane ? 'drawn' : base ? 'local' : '') +
          (at === ui.i ? ' current' : '') +
          (h.locked || h.action === 'rest' || h.source === 'sample' ? ' protected' : '') +
          '" aria-label="' +
          esc(title) +
          '" title="' +
          esc(title) +
          (h.locked
            ? ' · Locked'
            : h.action === 'rest' || h.source === 'sample'
              ? ''
              : ' · Drag across beats to draw. Shift-drag between rows for a ramp. Right-click to clear this drawing.') +
          '">' +
          (h.action === 'rest' || h.source === 'sample'
            ? ''
            : '<svg viewBox="0 0 100 24" preserveAspectRatio="none">' +
              (lane?.fade
                ? '<rect x="0" y="0" width="' +
                  Math.min(100, (lane.fade * 100) / inkDuration(s, at)) +
                  '" height="24"></rect>'
                : '') +
              '<path vector-effect="non-scaling-stroke" d="' +
              motionPath(s, at, key) +
              '"/></svg>') +
          '</button>'
        )
      })
      .join('') +
    '</div>'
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
