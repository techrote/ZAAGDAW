import {
  isAuxKey,
  groups,
  names as labels,
  keys as allKeys,
  inkPage as pageOf,
  displayValue as numeric,
  dialRange,
} from './parameters.ts'
import { laneTone } from './studio.ts'
import { clamp, icon, pad, t } from './design.ts'
import { actions, type Score } from './score.ts'
import { defaultVoice } from './voice.ts'
import { inkPoints, inkBase, inkDuration, inkPrevious, inkValue, type InkKey, type InkLane } from './lanes.ts'

type Page = 'voice' | 'drive'
type Host = {
  score: () => Score
  index: () => number
  edit: (fn: (s: Score) => void) => void
  page?: (page: Page) => void
  refresh: () => void
  hear: () => void
  tell: (msg: string) => void
}

const current: Record<Page, InkKey> = { voice: 'contour', drive: 'drive' }
export function selectInk(key: InkKey) {
  current[pageOf(key)] = key
}
export function activeInk(page: Page) {
  return current[page]
}

const hints = {
  draw: 'Drag to draw. Shift-drag for a straight line.',
  line: 'Drag between two points to replace that stretch.',
  points: 'Click to add a point. Drag to move it or right-click to remove it.',
}
type Tool = keyof typeof hints
let tool: Tool = 'draw'
let clipboard: InkLane | undefined
let cursor = 0
const value = (k: InkKey, v: number) => numeric(k, v) + dialRange(k)[2]
const ms = (v: number) => Math.round(v) + ' ms'
const percent = (x: number) => (100 * x).toFixed(3)
const dot = (x: number, y: number) => percent(x) + ',' + percent(1 - y)
const path = (p: number[]) => p.map((v, i) => dot(i / (p.length - 1), v)).join(' ')
const line = (p: number[], cls: string) =>
  `<polyline class="${cls}" vector-effect="non-scaling-stroke" points="${path(p)}"/>`

// Simplify just the handles. The saved curve keeps its full resolution until
// the user moves a point, and only the adjacent segments are redrawn.
function handles(values: number[]) {
  const nodes = [0]
  function split(a: number, b: number) {
    // Measure perpendicular distance, so quantising a steep freehand
    // stroke to the time grid doesn't leave a stack of tiny handles.
    const slope = ((values[b] - values[a]) * (values.length - 1)) / ((b - a) * 3)
    let gap = 0.022 * Math.hypot(1, slope),
      next = -1
    for (let j = a + 1; j < b; j++) {
      const error = Math.abs(values[j] - values[a] - ((values[b] - values[a]) * (j - a)) / (b - a))
      if (error > gap) {
        gap = error
        next = j
      }
    }
    if (next < 0) return
    split(a, next)
    nodes.push(next)
    split(next, b)
  }
  split(0, values.length - 1)
  return nodes.concat(values.length - 1)
}

function state(s: Score, i: number, key: InkKey) {
  const h = s.hits[i]
  let head = i
  while (head > 0 && s.hits[head].action === 'hold') head--
  const origin = s.hits[head]
  const voice = origin.source === 'zaag' || origin.source === 'krach' ? defaultVoice(origin.source) : s.voice
  const base = inkBase(s, i, key)
  const previous = inkPrevious(s, i, key)
  let prior = i - 1
  while (prior >= 0 && s.hits[prior].action === 'hold') prior--
  const inheritsPrevious =
    prior >= 0 &&
    s.hits[prior].action !== 'rest' &&
    s.hits[prior].source !== 'sample' &&
    s.hits[prior].velocity > 0
  const lane = h.lanes?.[key]
  const duration = inkDuration(s, i)
  function sourceTag() {
    if (key === 'contour') {
      if (origin.curve) return 'Hit contour'
      if (['plain', 'cut', 'double', 'front', 'open', 'close'].includes(origin.action)) return 'Action contour'
      return origin.source === 'patch' ? 'Shared contour' : 'Hit preset'
    }
    if (isAuxKey(key)) return 'Upper FX'
    if (key === 'bind' && s.bind && origin.source === 'patch') return 'Sequence Bind'
    if (!['resonance', 'grit', 'articulation', 'pitch', 'upper', 'body'].includes(key))
      return origin.source === 'patch' ? 'Shared knob' : 'Hit preset'
    if (key === 'upper' || key === 'body') return 'Full level'
    return base.length === 4 ? '4-point gesture' : 'Neutral'
  }
  let warning = ''
  if (origin.action === 'rest' || origin.action === 'hold' || !origin.velocity)
    warning = 'Silent beat. Stored curves play with a synth hit.'
  else if (origin.source === 'sample') warning = 'Sample playback bypasses the envelope.'
  else if (voice.surge === undefined && (key === 'surge' || key === 'weave'))
    warning = 'This lane plays on a Continuous voice.'
  else if (
    voice.surge !== undefined &&
    [
      'sweep',
      'smack',
      'shove',
      'punch',
      'strike',
      'impact',
      'click',
      'clickMs',
      'bloom',
      'formant',
      'throat',
      'duty',
      'curveMs',
    ].includes(key)
  )
    warning = 'This lane plays on a struck voice.'
  else if (key === 'whistle' && voice.surge !== undefined && !h.diction)
    warning = 'Raise Piep send on this beat to hear the accent.'
  else if (key === 'throat' && !origin.diction) warning = 'Raise Throat depth on the starting hit.'
  else if (key === 'punch' && !origin.attack) warning = 'This beat has its attack switched off.'
  else if (key === 'contour' && !voice.motion && !h.lanes?.motion)
    warning = 'Raise Depth in Voice to hear the opening.'
  else if (
    key === 'coupling' &&
    voice.surge === undefined &&
    voice.routing !== 'upper' &&
    voice.routing !== 'band'
  )
    warning = 'Choose Upper or Band to couple the body.'
  else if (isAuxKey(key)) {
    if (!s.levels.aux) warning = 'Raise the Upper FX return in Mixer.'
    else if (key === 'chorusRate' && !s.aux.chorus && !h.lanes?.chorus)
      warning = 'Raise Chorus to hear its rate.'
  } else if (pageOf(key) === 'drive' && !(key === 'coupling' && voice.surge !== undefined)) {
    if (voice.routing === 'dry') warning = 'Drive bypassed. Enable a wet route to hear this.'
    else if (key !== 'mix' && !voice.mix && !h.lanes?.mix) warning = 'Raise Wet mix to hear this curve.'
  } else if (
    key === 'body' &&
    (origin.action === 'reply' ||
      origin.action === 'hollow' ||
      !origin.body ||
      (voice.surge !== undefined && voice.low === 'open'))
  ) {
    warning = 'No separate body on this hit.'
  }
  return {
    key,
    i,
    previous,
    inheritsPrevious,
    duration,
    base,
    tag: sourceTag(),
    warning,
    lane: lane ?? { points: base, fade: 0 },
    drawn: !!lane,
  }
}
type View = ReturnType<typeof state>

// A four-point gesture uses eased segments. Capture its actual shape before
// editing just part of a beat. Longer imported envelopes retain all samples.
function editable(v: View) {
  const { points: p, fade } = v.lane
  const points = inkPoints(p, v.drawn)
  return { points, fade }
}

function chart(v: View, lane: InkLane, fixed?: number[]) {
  const p = lane.points
  const effective = lane.fade
    ? Array.from({ length: 253 }, (_, i) => inkValue(lane, i / 252, v.duration, v.previous))
    : p
  const width = percent(Math.min(1, lane.fade / Math.max(1, v.duration)))
  const shade = lane.fade
    ? `<rect width="${width}" height="100" class="ink-fade-zone"/><path d="M${width},0v100" class="ink-fade-line" vector-effect="non-scaling-stroke"/>`
    : ''
  const nodes = tool === 'points' ? (fixed ?? handles(p)) : [0, p.length - 1]
  return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="ink-wash" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".21"/><stop offset="1" stop-color="currentColor" stop-opacity=".015"/></linearGradient></defs>
    <polygon fill="url(#ink-wash)" points="0,100 ${path(effective)} 100,100"/>
    ${shade}
    ${v.drawn ? line(editable({ ...v, drawn: false, lane: { points: v.base, fade: 0 } }).points, 'ink-base') : ''}
    ${lane.fade ? line(p, 'ink-target') : ''}
    ${line(effective, 'ink-effective')}
  </svg>
  ${lane.fade ? `<i class="ink-incoming" style="top:${percent(1 - v.previous)}%"></i>` : ''}
  ${nodes.map((j) => `<i class="ink-node" style="top:${percent(1 - p[j])}%;left:${percent(j / (p.length - 1))}%"></i>`).join('')}`
}

function laneButtons(s: Score, i: number, selected: InkKey, pinned: InkKey[]) {
  const used = new Set<InkKey>()
  const picker = Object.entries(groups)
    .map(
      ([name, keys]) =>
        `<optgroup label="${name}">${keys.map((key) => `<option value="${key}" ${key === selected ? 'selected' : ''}>${labels[key]}</option>`).join('')}</optgroup>`,
    )
    .join('')
  function section(label: string, group: readonly InkKey[]) {
    const keys = group.filter((key) => !used.has(key))
    if (!keys.length) return ''
    return `<div class="ink-list">
    <small>${label}</small>
    ${keys
      .map((key) => {
        used.add(key)
        const v = state(s, i, key),
          lane = editable(v)
        const plot = Array.from({ length: 30 }, (_, j) => inkValue(lane, j / 29, v.duration, v.previous))
        return `<button draggable="true" style="--tint:${laneTone(key)}" data-ink-lane="${key}" aria-pressed="${key === selected}" class="${v.drawn ? 'ink-local' : ''}"
        ${t(labels[key] + ' · ' + (v.drawn ? 'Drag this lane onto a step' : v.tag + ' · Drag to copy as an envelope'))}>
        <i></i>${labels[key]}
        <svg width="37" height="14" viewBox="0 -8 100 116" preserveAspectRatio="none" aria-hidden="true">${line(plot, 'ink-spark')}</svg>
      </button>`
      })
      .join('')}
  </div>`
  }
  return `<div class="pick-pair"><select id="inkPick" aria-label="Draw automation">${picker}</select>
    <button data-do="keepLane:${selected}" aria-pressed="${pinned.includes(selected)}" aria-label="Pin lane under each row" title="${pinned.includes(selected) ? 'Unpin lane' : 'Keep under every row'}">${icon('Pin', 15)}</button></div>
    <div class="lane-browser">${section('Pinned', pinned)}${section(
      'Drawn here',
      allKeys.filter((key) => s.hits[i].lanes?.[key]),
    )}${Object.entries(groups)
      .map(([name, keys]) => section(name, keys))
      .join('')}</div>`
}

const shapes = {
  rip: 'Zaag rip',
  skip: 'Krach skip',
  pocket: 'Hollow turn',
  flick: 'Piep flick',
  rise: 'Rise',
  fall: 'Fall',
  arch: 'Arch',
  dip: 'Dip',
  zig: 'Two peaks',
  flat: 'Flat at start',
  reverse: 'Reverse',
  flip: 'Invert',
}
function shape(name: string, p: number[]) {
  const phase = (j: number) => j / (p.length - 1)
  // Normalized positions keep these accents in time at any tempo or lane resolution.
  function curve(steps: number[][]) {
    return p.map((_, j) => {
      const x = phase(j)
      const b = steps.findIndex(([t], i) => i > 0 && x <= t)
      const [t, a] = steps[b - 1],
        [stop, z] = steps[b]
      const u = (x - t) / (stop - t)
      return a + (z - a) * u * u * (3 - 2 * u)
    })
  }
  switch (name) {
    case 'rip':
      return curve([
        [0, 0.4],
        [0.07, 0.94],
        [0.22, 0.58],
        [0.68, 0.96],
        [0.86, 0.68],
        [1, 0.19],
      ])
    case 'skip':
      return curve([
        [0, 0.88],
        [0.33, 0.18],
        [0.43, 0.81],
        [0.53, 0.32],
        [0.6, 0.88],
        [0.7, 0.29],
        [0.76, 0.94],
        [1, 0.23],
      ])
    case 'pocket':
      return curve([
        [0, 0.53],
        [0.29, 0.84],
        [0.38, 0.12],
        [0.64, 0.08],
        [0.78, 0.93],
        [1, 0.51],
      ])
    case 'flick':
      return curve([
        [0, 0],
        [0.04, 0.018],
        [0.1, 0.33],
        [0.21, 0.16],
        [0.37, 0],
        [1, 0],
      ])
    case 'rise':
      return p.map((_, j) => phase(j))
    case 'fall':
      return p.map((_, j) => 1 - phase(j))
    case 'arch':
      return p.map((_, j) => Math.sin(Math.PI * phase(j)))
    case 'dip':
      return p.map((_, j) => 1 - Math.sin(Math.PI * phase(j)))
    case 'zig':
      return p.map((_, j) => Math.abs(Math.sin(2 * Math.PI * phase(j))))
    case 'flat':
      return p.map(() => p[0])
    case 'reverse':
      return p.reverse()
    case 'flip':
      return p.map((x) => 1 - x)
    case 'smooth':
      return p.map((x, j) => (j && j < p.length - 1 ? (p[j - 1] + 2 * x + p[j + 1]) / 4 : x))
    default:
      return p
  }
}

const tools = {
  draw: ['Draw', 'M2 15l4-1L16 4l-3-3L3 11Z M10 4l3 3'],
  line: ['Line', 'M3 14L14 3 M2 13h2v2H2Z M13 2h2v2h-2Z'],
  points: ['Points', 'M2 13L7 4L15 11 M1 12h2v2H1Z M6 3h2v2H6Z M14 10h2v2h-2Z'],
}
function toolbar() {
  return `<div class="ink-tools">
    <div class="ink-switch">${(Object.keys(tools) as Tool[]).map((k) => `<button data-ink-tool="${k}" aria-pressed="${tool === k}" title="${hints[k]}"><svg width="15" height="15" viewBox="0 0 17 17" stroke="currentColor" fill="none" stroke-width="1.45" stroke-linejoin="round" aria-hidden="true"><path d="${tools[k][1]}"/></svg>${tools[k][0]}</button>`).join('')}</div>
    <select data-ink-shape aria-label="Envelope shape"><option value="">Shapes…</option>${Object.entries(shapes)
      .map(([k, title]) => `<option value="${k}">${title}</option>`)
      .join('')}</select>
    <button data-ink-action="smooth" title="Smooth between points while keeping both ends">Smooth</button>
  </div>`
}

export function inkEditor(s: Score, i: number, page: Page, pinned: InkKey[] = []): string {
  const key = activeInk(page),
    v = state(s, i, key),
    lane = editable(v),
    p = lane.points
  const [lo, hi, unit] = dialRange(key)
  const hit = s.hits[i]
  const start = i + (hit.action === 'hold' ? 0 : hit.offset / 96)
  const field = (end: boolean) =>
    `<label>${end ? 'End' : 'Start'}<span><input type="number" aria-label="${end ? 'End' : 'Start'} value" data-ink-end="${end ? 1 : 0}" value="${numeric(key, end ? p.at(-1)! : p[0])}" min="${lo}" max="${hi}" step="0.01">${unit.trim()}</span></label>`
  const desc = v.drawn ? 'Drawn here' : v.tag
  return `<section class="ink-editor" style="--tint:${laneTone(key)}" data-ink-key="${key}" data-ink-index="${i}" aria-label="Beat automation">
    <div class="ink-layout">
      <div class="ink-lanes">${laneButtons(s, i, key, pinned)}</div>
      <div class="ink-work">
        <div class="ink-title"><h2>${icon('Activity', 17)} ${labels[key]}</h2>
          <span class="ink-chip ${v.drawn ? 'ink-local' : ''}">${desc}</span>
          <small>Beat ${pad(i + 1)} · ${actions[s.hits[i].action]}</small>
          <button data-ink-action="hear" title="Audition selected beat (H)">${icon('Play', 13)}Hear beat</button>
        </div>
        ${toolbar()}
        <div class="ink-frame" title="The waveform shows the rendered mix beneath this envelope.">
          <div class="ink-y">${[1, 0.5, 0].map((x) => `<span>${numeric(key, x)}${unit}</span>`).join('')}</div>
          <div class="ink-plot" data-ink-plot data-tool="${tool}" tabindex="0" role="slider" aria-label="${labels[key]} envelope, beat ${i + 1}. Left and right move in time. Up and down edit." aria-valuemin="${lo}" aria-valuemax="${hi}" aria-valuenow="${numeric(key, p[0])}">
            <canvas id="beatWave" aria-hidden="true"></canvas><div data-ink-curve>${chart(v, lane)}</div>
            <div class="ink-cursor" hidden><i></i></div>
            <b id="inkPlayhead" hidden data-start="${start}" data-span="${(v.duration * s.bpm) / 60000}"></b>
          </div>
          <div class="ink-x"><span>0</span><span>¼</span><span>½</span><span>¾</span><span>${ms(v.duration)}</span></div>
        </div>
        <div class="ink-tip"><span>${hints[tool]}</span><output data-ink-readout>${ms(0)} · ${value(key, inkValue(lane, 0, v.duration, v.previous))}</output></div>
      </div>
      <div class="ink-inspector"><small class="ink-heading">Beat envelope</small>
        <div class="ink-targets">${field(false)}${field(true)}</div>
        <div class="ink-join">
          <label>Handover <output data-ink-fade-value>${ms(lane.fade)}</output>
            <input type="range" min="0" max="100" value="${lane.fade}" data-ink-fade title="Fade from the preceding value into the drawn line" aria-label="Handover in milliseconds" style="--x:${lane.fade}%">
          </label>
          <div class="ink-prev">${v.inheritsPrevious ? 'Previous end' : 'Initial value'}<span>${value(key, v.previous)}</span></div>
        </div>
        <p class="ink-note ${v.warning ? 'ink-warn' : ''}">${v.warning || (lane.fade ? 'The solid curve fades into your drawing. The dashed line shows the target.' : v.drawn ? 'This beat uses your drawing. Clear the lane to restore the dotted curve.' : 'Draw to override this value on the selected beat only.')}</p>
        <div class="ink-actions">
          <button data-ink-action="copy" title="Copy the current envelope and handover">${icon('Copy', 13)} Copy</button>
          <button data-ink-action="paste" ${clipboard ? '' : 'disabled'} title="Paste into this lane">Paste</button>
          <button data-ink-action="clear" ${v.drawn ? '' : 'disabled'} title="Remove this lane from the selected beat">${icon('Trash2', 13)} Clear lane</button>
        </div>
      </div>
    </div>
  </section>`
}

// Update only the curve and readouts during a pass. Replacing the rack
// here would lose pointer capture on a dial that's still being played.
export function showWrittenCurve(s: Score, i: number, key: InkKey) {
  const el = document.querySelector<HTMLElement>(
    '.ink-editor[data-ink-index="' + i + '"][data-ink-key="' + key + '"]',
  )
  if (!el) return
  const v = state(s, i, key)
  if (!v.drawn) return
  el.querySelector<HTMLElement>('[data-ink-curve]')!.innerHTML = chart(v, v.lane)
  for (const input of el.querySelectorAll<HTMLInputElement>('[data-ink-end]')) {
    if (input !== document.activeElement)
      input.value = String(
        numeric(key, input.dataset.inkEnd === '0' ? v.lane.points[0] : v.lane.points.at(-1)!),
      )
  }
  const chip = el.querySelector<HTMLElement>('.ink-chip')!
  chip.classList.add('ink-local')
  chip.textContent = 'Recording'
}

export function inkPlayhead(beat: number) {
  const el = document.getElementById('inkPlayhead')
  if (!el) return
  const phase = (beat - Number(el.dataset.start)) / Number(el.dataset.span)
  el.hidden = phase < 0 || phase >= 1
  if (!el.hidden) el.style.left = percent(phase) + '%'
}

function segment(p: number[], a: number, va: number, b: number, vb: number) {
  if (a !== b)
    for (let j = Math.min(a, b); j <= Math.max(a, b); j++) p[j] = clamp(va + ((vb - va) * (j - a)) / (b - a))
  p[b] = vb
}

function update(host: Host, v: View, lane?: InkLane) {
  if (host.index() !== v.i) return
  try {
    host.edit((s) => {
      const h = s.hits[v.i]
      if (lane) (h.lanes ??= {})[v.key] = lane
      else if (h.lanes) {
        delete h.lanes[v.key]
        if (!Object.keys(h.lanes).length) delete h.lanes
      }
    })
  } catch (e) {
    host.refresh()
    host.tell(String(e))
  }
}

function readout(section: HTMLElement, v: View, lane: InkLane, j: number, highlight = true) {
  const phase = j / (lane.points.length - 1)
  const level = inkValue(lane, phase, v.duration, v.previous)
  const text = ms(phase * v.duration) + ' · ' + value(v.key, level)
  section.querySelector<HTMLElement>('[data-ink-readout]')!.textContent = text
  const marker = section.querySelector<HTMLElement>('.ink-cursor')!
  marker.hidden = !highlight
  marker.style.left = percent(phase) + '%'
  marker.style.setProperty('--cursor-y', percent(1 - level) + '%')
  const graph = section.querySelector<HTMLElement>('[data-ink-plot]')!
  graph.setAttribute('aria-valuenow', String(numeric(v.key, lane.points[j])))
  graph.setAttribute('aria-valuetext', text)
}

function stroke(host: Host, v: View, section: HTMLElement, plot: HTMLElement, e: PointerEvent) {
  if (!e.isPrimary || (e.button !== 0 && !(tool === 'points' && e.button === 2))) return
  e.preventDefault()
  plot.focus({ preventScroll: true })
  const box = plot.getBoundingClientRect()
  const lane = editable(v),
    original = lane.points.slice(),
    last = original.length - 1
  const at = (x: number) => Math.round(clamp((x - box.left) / box.width) * last)
  const height = (y: number) => Math.round(1000 * clamp((box.bottom - y) / box.height)) / 1000
  const start = at(e.clientX),
    level = height(e.clientY)
  const mode = e.shiftKey ? 'line' : tool
  const nodes = handles(original)
  const near = nodes.findIndex(
    (j) =>
      Math.hypot(
        box.left + (j / last) * box.width - e.clientX,
        box.bottom - original[j] * box.height - e.clientY,
      ) < 12,
  )
  const existing = near >= 0 ? near : nodes.indexOf(start)
  if (e.button === 2) {
    if (near > 0 && near < nodes.length - 1) {
      const a = nodes[near - 1],
        b = nodes[near + 1]
      segment(lane.points, a, original[a], b, original[b])
      update(host, v, lane)
    }
    return
  }
  let moving = existing
  if (moving < 0) {
    moving = nodes.findIndex((x) => x > start)
    nodes.splice(moving, 0, start)
  }
  const a = nodes[moving - 1],
    b = nodes[moving + 1]
  let from = start,
    y = level
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return
    let j = at(ev.clientX)
    const next = height(ev.clientY)
    if (mode === 'draw') {
      segment(lane.points, from, y, j, next)
      from = j
      y = next
    } else if (mode === 'line') {
      lane.points = original.slice()
      segment(lane.points, start, level, j, next)
    } else {
      lane.points = original.slice()
      j = a === undefined ? 0 : b === undefined ? last : clamp(j, a + 1, b - 1)
      nodes[moving] = j
      if (a !== undefined) segment(lane.points, a, original[a], j, next)
      if (b !== undefined) segment(lane.points, b, original[b], j, next)
    }
    cursor = j
    section.querySelector<HTMLElement>('[data-ink-curve]')!.innerHTML = chart(
      v,
      lane,
      mode === 'points' ? nodes : undefined,
    )
    for (const input of section.querySelectorAll<HTMLInputElement>('[data-ink-end]'))
      input.value = String(numeric(v.key, lane.points[input.dataset.inkEnd === '0' ? 0 : last]))
    readout(section, v, lane, j)
  }
  const finish = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return
    plot.onpointermove = plot.onpointerup = plot.onpointercancel = plot.onlostpointercapture = null
    if (!plot.isConnected) return
    if (ev.type !== 'pointerup') return host.refresh()
    move(ev)
    update(host, v, lane)
  }
  plot.setPointerCapture(e.pointerId)
  plot.onpointermove = move
  plot.onpointerup = plot.onpointercancel = plot.onlostpointercapture = finish
  move(e)
}

export function installInk(host: Host) {
  // The main UI is rebuilt after each undoable edit. All handlers below
  // resolve the live beat and lane, never a stale score captured on mount.
  function on<K extends keyof DocumentEventMap>(
    type: K,
    selector: string,
    fn: (v: View, el: HTMLElement, root: HTMLElement, event: DocumentEventMap[K]) => void,
    capture = false,
  ) {
    document.addEventListener(
      type,
      (e) => {
        const el = (e.target as Element)?.closest?.<HTMLElement>(selector)
        const root = el?.closest<HTMLElement>('[data-ink-key]')
        if (!el || !root) return
        fn(state(host.score(), host.index(), root.dataset.inkKey as InkKey), el, root, e)
      },
      capture,
    )
  }
  on('click', '[data-ink-lane],[data-ink-action],[data-ink-tool]', (v, el) => {
    const key = el.dataset.inkLane as InkKey
    if (key) {
      selectInk(key)
      host.page?.(pageOf(key))
      cursor = 0
      host.refresh()
      return
    }
    if (el.dataset.inkTool) {
      tool = el.dataset.inkTool as Tool
      host.refresh()
      return
    }
    switch (el.dataset.inkAction) {
      case 'hear':
        return host.hear()
      case 'copy':
        clipboard = v.drawn ? structuredClone(v.lane) : editable(v)
        host.refresh()
        host.tell(labels[v.key] + ' copied · Select a lane and paste')
        break
      case 'paste':
        if (clipboard) update(host, v, structuredClone(clipboard))
        break
      case 'clear':
        if (v.drawn) update(host, v)
        break
      case 'smooth': {
        const lane = editable(v)
        lane.points = shape('smooth', lane.points)
        update(host, v, lane)
      }
    }
  })
  on('input', '[data-ink-fade]', (v, el, root) => {
    const lane = editable(v)
    lane.fade = Number((el as HTMLInputElement).value)
    el.style.setProperty('--x', lane.fade + '%')
    root.querySelector('[data-ink-fade-value]')!.textContent = ms(lane.fade)
    root.querySelector('[data-ink-curve]')!.innerHTML = chart(v, lane)
    readout(root, v, lane, 0, false)
  })
  on('change', '[data-ink-shape],[data-ink-fade],[data-ink-end]', (v, el) => {
    const input = el as HTMLInputElement
    const lane = editable(v)
    if (el.hasAttribute('data-ink-shape')) {
      if (!input.value) return
      lane.points = shape(input.value, lane.points)
    } else if (el.hasAttribute('data-ink-fade')) {
      lane.fade = Number(input.value)
    } else {
      if (!Number.isFinite(input.valueAsNumber)) return host.refresh()
      const [lo, hi] = dialRange(v.key)
      const next = clamp((input.valueAsNumber - lo) / (hi - lo))
      const j = el.dataset.inkEnd === '0' ? 0 : lane.points.length - 1
      const k = handles(lane.points).at(j === 0 ? 1 : -2)!
      segment(lane.points, k, lane.points[k], j, next)
    }
    update(host, v, lane)
  })
  on('pointerdown', '[data-ink-plot]', (v, el, root, e) => stroke(host, v, root, el, e))
  on('contextmenu', '[data-ink-plot]', (_v, _el, _root, e) => e.preventDefault())
  on('pointermove', '[data-ink-plot]', (v, el, root, e) => {
    if (e.buttons || el.hasPointerCapture(e.pointerId)) return
    const box = el.getBoundingClientRect(),
      lane = editable(v)
    cursor = Math.round(clamp((e.clientX - box.left) / box.width) * (lane.points.length - 1))
    readout(root, v, lane, cursor)
  })
  on('pointerout', '[data-ink-plot]', (_v, el, root, e) => {
    if (!el.contains(e.relatedTarget as Node)) root.querySelector<HTMLElement>('.ink-cursor')!.hidden = true
  })
  on(
    'keydown',
    '[data-ink-plot]',
    (v, el, root, e) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return
      e.preventDefault()
      e.stopImmediatePropagation()
      const lane = editable(v),
        last = lane.points.length - 1
      cursor = clamp(cursor, 0, last)
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const [lo, hi] = dialRange(v.key)
        const step =
          (v.key === 'chorusRate' ? 0.01 : v.key === 'pulseRatio' ? 0.05 : v.key === 'rate' ? 0.1 : 1) /
          (hi - lo)
        lane.points[cursor] = clamp(
          lane.points[cursor] + step * (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 5 : 1),
        )
        update(host, v, lane)
        const next = document.querySelector<HTMLElement>('[data-ink-key]')
        next?.querySelector<HTMLElement>('[data-ink-plot]')?.focus({ preventScroll: true })
        if (next) readout(next, v, lane, cursor)
        return
      }
      cursor =
        e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? last
            : clamp(cursor + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 8 : 1), 0, last)
      readout(root, v, lane, cursor)
    },
    true,
  )
}
