import { isInkKey } from './parameters.ts'
import {
  AudioWaveform,
  Activity,
  Blend,
  Waves,
  Piano,
  Waypoints,
  Repeat2,
  Play,
  Pause,
  Square,
  SkipBack,
  Volume2,
  Undo2,
  Redo2,
  SlidersHorizontal,
  Download,
  Upload,
  Save,
  Heart,
  X,
  Headphones,
  Dices,
  Shuffle,
  Settings2,
  CircleHelp,
  PanelTop,
  Plus,
  Minus,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  LockKeyhole,
  LockKeyholeOpen,
  Pin,
  Trash2,
  MousePointer2,
  Check,
  ScanLine,
  Copy,
  FolderOpen,
  Ear,
  Zap,
  ToggleLeft,
  Menu,
  Disc3,
  type IconNode,
} from 'lucide'
export const icons = {
  AudioWaveform,
  Activity,
  Blend,
  Waves,
  Piano,
  Waypoints,
  Repeat2,
  Play,
  Pause,
  Square,
  SkipBack,
  Volume2,
  Undo2,
  Redo2,
  SlidersHorizontal,
  Download,
  Upload,
  Save,
  Heart,
  X,
  Headphones,
  Dices,
  Shuffle,
  Settings2,
  CircleHelp,
  PanelTop,
  Plus,
  Minus,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  LockKeyhole,
  LockKeyholeOpen,
  Pin,
  Trash2,
  MousePointer2,
  Check,
  ScanLine,
  Copy,
  FolderOpen,
  Ear,
  Zap,
  ToggleLeft,
  Menu,
  Disc3,
}
export type Icon = keyof typeof icons
export const esc = (v: unknown) =>
  String(v).replace(
    /[&<>"']/g,
    (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x]!,
  )
export function icon(name: Icon, n = 16) {
  const path = (icons[name] as IconNode)
    .map(
      ([tag, props]) =>
        '<' +
        tag +
        ' ' +
        Object.entries(props)
          .filter(([k]) => k !== 'key')
          .map(([k, v]) => k + '="' + v + '"')
          .join(' ') +
        '/>',
    )
    .join('')
  return (
    '<svg class="icon" aria-hidden="true" width="' +
    n +
    '" height="' +
    n +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
    path +
    '</svg>'
  )
}
export const t = (label: string) => 'title="' + esc(label) + '" aria-label="' + esc(label) + '"'
export function btn(cmd: string, text: string, ic?: Icon, cls = '', title = '') {
  return (
    '<button data-do="' +
    cmd +
    '" class="' +
    cls +
    '" ' +
    (title ? t(title) : '') +
    '>' +
    (ic ? icon(ic) : '') +
    text +
    '</button>'
  )
}
export const by = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export function opts(labels: string[] | Record<string, string>, selected: unknown) {
  return (Array.isArray(labels) ? labels.map((x) => [x, x]) : Object.entries(labels))
    .map(
      ([k, v]) =>
        '<option value="' +
        esc(k) +
        '"' +
        (k === String(selected) ? ' selected' : '') +
        '>' +
        esc(v) +
        '</option>',
    )
    .join('')
}
export const pad = (n: number) => String(n).padStart(2, '0')
export function note(m: number) {
  return 'C Db D Eb E F Gb G Ab A Bb B'.split(' ')[m % 12] + (Math.floor(m / 12) - 1)
}
export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
export function wave(
  canvas: HTMLCanvasElement,
  src: Float32Array | undefined,
  color: string,
  mini = false,
  amp = 1,
) {
  const rect = canvas.getBoundingClientRect(),
    dpr = window.devicePixelRatio || 1
  const w = (canvas.width = Math.floor(rect.width * dpr)),
    h = (canvas.height = Math.floor(rect.height * dpr))
  if (!src || !src.length || !w) return
  const ctx = canvas.getContext('2d')!
  const center = h / 2
  const gradient = ctx.createLinearGradient(0, 0, 0, h)
  gradient.addColorStop(0, color)
  gradient.addColorStop(0.5, color + 'b0')
  gradient.addColorStop(1, color)
  ctx.fillStyle = mini ? color : gradient
  const dx = Math.max(1, Math.round((mini ? 1.7 : 1.35) * dpr))
  for (let i = 0; i < w; i += dx) {
    let top = 0,
      bottom = 0
    const end = Math.min(src.length, Math.ceil(((i + dx) / w) * src.length))
    for (let k = Math.floor((i / w) * src.length); k < end; k++) {
      const p = src[k] * amp
      if (p > top) top = p
      if (p < bottom) bottom = p
    }
    if (mini) {
      top = Math.max(top, -bottom)
      bottom = -top
    }
    ctx.fillRect(i, center * (1 - top), Math.max(dx - 0.45 * dpr, 1), Math.max(0.7, center * (top - bottom)))
  }
}
export function arc(value: number) {
  const point = (t: number) => [
    30 + 24 * Math.sin(((-135 + 270 * t) * Math.PI) / 180),
    30 - 24 * Math.cos(((-135 + 270 * t) * Math.PI) / 180),
  ]
  const end = point(value)
  return 'M ' + point(0).join(' ') + ' A 24 24 0 ' + (value > 2 / 3 ? 1 : 0) + ' 1 ' + end.join(' ')
}
export function showValue(x: number, unit: string) {
  if (unit === '%') return Math.round(x * 100) + '<small>%</small>'
  if (unit === 'note') return note(x)
  return +x.toFixed(2) + (unit ? '<small>' + unit + '</small>' : '')
}
export function knob(path: string, name: string, val: number, lo = 0, hi = 1, step = 0.01, unit = '%') {
  const x = (val - lo) / (hi - lo)
  return (
    '<div class="knob"><label>' +
    name +
    '</label><div class="dial" style="--rot:' +
    (-135 + 270 * x) +
    'deg"><svg viewBox="0 0 60 60"><path d="' +
    arc(1) +
    '"/><path class="lit" d="' +
    arc(x) +
    '"/></svg><i></i><input type="range" data-unit="' +
    unit +
    '" data-key="' +
    path +
    '" aria-label="' +
    name +
    '" min="' +
    lo +
    '" max="' +
    hi +
    '" step="' +
    step +
    '" value="' +
    val +
    '"></div><output title="Click to type a value">' +
    showValue(val, unit) +
    '</output></div>'
  )
}
export function param(path: string, label: string, value: number, min = 0, max = 1, step = 0.01, unit = '%') {
  const key = path.startsWith('voice.')
    ? path.slice(6)
    : path === 'node'
      ? 'bind'
      : path === 'aux.chorus'
        ? 'chorus'
        : path === 'aux.harmony'
          ? 'harmoniser'
          : path === 'aux.rate'
            ? 'chorusRate'
            : ''
  const field = isInkKey(key)
    ? '<div class="param">' +
      btn('editLane:' + key, label, undefined, 'param-link', 'Draw ' + label + ' on this beat')
    : '<label class="param"><span>' + label + '</span>'
  return (
    field +
    '<output title="Click to type a value">' +
    showValue(value, unit) +
    '</output><input type="range" aria-label="' +
    label +
    '" data-key="' +
    path +
    '" data-unit="' +
    unit +
    '" value="' +
    value +
    '" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" style="--x:' +
    (100 * (value - min)) / (max - min) +
    '%">' +
    (isInkKey(key) ? '</div>' : '</label>')
  )
}
export function select(path: string, label: string, labels: Record<string, string> | string[], value: unknown) {
  if (path === 'voice.pulseRatio')
    return (
      '<div class="field">' +
      btn('editLane:pulseRatio', label, undefined, 'param-link', 'Draw the upper pulse ratio on this beat') +
      '<select data-key="voice.pulseRatio" aria-label="' +
      label +
      '">' +
      opts(labels, value) +
      '</select></div>'
    )
  return (
    '<label class="field"><span>' +
    label +
    '</span><select data-key="' +
    path +
    '" aria-label="' +
    label +
    '">' +
    opts(labels, value) +
    '</select></label>'
  )
}
