import { mountMatrix } from './matrixPanel.ts'
import { clamp, icon } from './design.ts'
import { mapCyd } from './cyd.ts'
import { dialRange, displayValue, groups, isInkKey, names, type InkKey } from './parameters.ts'
import {
  MotionLogic,
  motionDefaults,
  tiltPoint,
  type MotionAction,
  type MotionSettings,
  type MotionEvent,
} from './motionLogic.ts'
import { connectMotion, type MotionLink, type MotionSample } from './motionSerial.ts'

type Values = Partial<Record<InkKey, number>>
export type MotionHost = {
  meter(): { master: AudioNode | undefined; playing: boolean; phase: number }
  move(values: Values, phase: 'start' | 'move' | 'end'): void
  value(key: InkKey): number
  note(id: number, note: number, down: boolean, velocity: number): void
  override(key: InkKey, value: number | undefined): void
  write(on: boolean): void
  writing(): boolean
  lane(): InkKey
  traceState(key: InkKey): { beat: number; points: number[]; reason?: string }
  traceCommit(key: InkKey, beat: number, points: number[]): void
  traceStart(): void
  blocked(): boolean
  wake(): void
}

const axes = ['X', 'Y'] as const
const sides = ['left', 'right'] as const
type Side = (typeof sides)[number]
type Axis = { key: InkKey | ''; from: number; to: number }
type Mapping = Record<(typeof axes)[number], Axis>
const sets: [string, Axis, Axis][] = [
  ['Rubber Choir', { key: 'split', from: 0.08, to: 0.93 }, { key: 'grain', from: 0.25, to: 0.96 }],
  ['Krach', { key: 'rate', from: 0.09, to: 0.82 }, { key: 'flutter', from: 0, to: 0.91 }],
  ['Hollow', { key: 'fold', from: 0.9, to: 0.12 }, { key: 'mix', from: 0.1, to: 0.9 }],
  ['Lift', { key: 'chorus', from: 0, to: 0.8 }, { key: 'harmoniser', from: 0, to: 0.68 }],
]
const actions: Record<MotionAction, string> = {
  clutch: 'Clutch',
  gate: 'Hold note',
  note: 'Trigger',
  macro: 'Hold effect',
  write: 'Hold Write',
  recenter: 'Recentre',
  off: 'Off',
}
const scales = {
  sensitivity: ['Sensitivity', 0.25, 4, 0.05, '×'],
  deadzone: ['Deadzone', 0, 12, 0.25, '°'],
  curve: ['Response curve', 0.25, 3, 0.05, ''],
  smoothing: ['Smoothing', 0, 500, 1, ' ms'],
} as const
type Scale = keyof typeof scales
const scaleKeys = Object.keys(scales) as Scale[]
const memory = 'zaagdaw:motion:1'
const label = (side: Side) => (side === 'left' ? 'Left' : 'Right')
const unit = (key: InkKey, n: number) => displayValue(key, n) + dialRange(key)[2]
const notes = Array.from({ length: 85 }, (_, i) => {
  const name = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][i % 12]
  return '<option value="' + (12 + i) + '">' + name + Math.floor(i / 12) + '</option>'
}).join('')
const options = Object.entries(groups)
  .map(
    ([group, list]) =>
      '<optgroup label="' +
      group +
      '">' +
      list.map((k) => '<option value="' + k + '">' + names[k] + '</option>').join('') +
      '</optgroup>',
  )
  .join('')

function layout() {
  return `<div class="s3-head">
    <h2 id="motionTitle">${icon('Waypoints', 19)} S3 Motion</h2>
    <span id="motionIdentity">USB · WebRACK v1</span>
    <button id="motionConnect">Connect S3</button>
    <button id="motionArm" aria-pressed="false" disabled>Arm motion</button>
    <button id="motionDone" class="square" aria-label="Close S3 Motion">${icon('X')}</button>
  </div>
  <div class="s3-transport">
    <button data-do="livePlay">Play</button>
    <button data-do="liveWrite">Write</button>
    <button data-do="liveHold">Hold note</button>
    <span data-live-status></span>
    <button data-do="livePanic">Panic</button>
  </div>
  <div class="s3-grid">
    <section class="s3-scope">
      <div class="s3-readings"><span>Roll <b id="motionRoll"></b></span><strong id="motionGrip"></strong><span>Pitch <b id="motionPitch"></b></span></div>
      <div id="motionScope" role="img" aria-label="Motion trace. The ring follows tilt. A solid dot shows the mapped output." title="Ring · Sensor tilt    Dot · Mapped values">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 50H100M50 0V100" vector-effect="non-scaling-stroke"/>
          <polyline id="motionTrail" vector-effect="non-scaling-stroke"/>
        </svg>
        <span id="motionScopeX"></span><span id="motionScopeY"></span>
        <i class="s3-sensor"></i><i class="s3-output"></i>
      </div>
      <div class="s3-pads">
        ${sides
          .map(
            (
              side,
            ) => `<div id="motionPad${label(side)}" title="Peak touch level on this group. The group lights when a touch is confirmed.">
          <b>${label(side)} · ${side === 'left' ? '1–3' : '5–7'}</b>
          <span id="motionTouch${label(side)}"></span>
          <output id="motionLevel${label(side)}"></output>
        </div>`,
          )
          .join('')}
      </div>
      <div class="s3-diagnostics">
        <span id="motionCal"></span><span id="motionAccel"></span><span id="motionGyro"></span>
      </div>
      <div class="s3-tools">
        <button id="motionRecenter" title="Set neutral while holding the board still" disabled>Recentre</button>
        <button id="motionRecover" title="Restart the sensors and recalibrate" disabled>Recover</button>
        <span>Hold BOOT for 1 second, then release.</span>
      </div>
    </section>
    <section class="s3-controls">
      <div class="s3-row">
        <button id="motionPlay" aria-pressed="true">Perform</button>
        <button id="motionDraw" aria-pressed="false">Draw beat</button>
        <select id="motionMode" aria-label="Tilt response">
          <option value="absolute">Absolute</option><option value="rate">Rate</option>
        </select>
        <select id="motionClutch" aria-label="Clutch">
          <option value="left">Hold left</option><option value="right">Hold right</option><option value="always">Always live</option>
        </select>
      </div>
      <div class="s3-maps">
        <div class="s3-presets">${sets.map(([n], i) => `<button data-motion-preset="${i}">${n}</button>`).join('')}</div>
        ${axes
          .map((a) => {
            const name = a === 'X' ? 'Roll' : 'Pitch'
            return `<div class="s3-axis" id="motionAxis${a}">
            <b>${name}</b>
            <select id="motion${a}" aria-label="${name} parameter"><option value="">Off</option>${options}</select>
            <input id="motionFrom${a}" type="number" step="any" aria-label="${name} start">
            <button id="motionFlip${a}" aria-label="Reverse ${name}" title="Reverse ${name}">⇄</button>
            <input id="motionTo${a}" type="number" step="any" aria-label="${name} end">
            <output id="motionValue${a}"></output>
          </div>`
          })
          .join('')}
      </div>
      <div class="s3-sketch" hidden>
        <div class="s3-row"><label for="motionLane">Beat envelope</label>
          <select id="motionLane">${options}</select><output id="motionCursor"></output>
        </div>
        <p>Roll sets time across one beat. Pitch sets its height. Hold the clutch to draw, then lift to save the stroke. Use Undo in the editor.</p>
        <button id="motionPen">Hold to draw</button>
      </div>
      <div class="s3-dials">
        ${scaleKeys
          .map((k) => {
            const [n, min, max, step] = scales[k]
            return `<label>${n}<output id="motionOut-${k}"></output>
            <input type="range" id="motion-${k}" min="${min}" max="${max}" step="${step}" aria-label="${n}">
          </label>`
          })
          .join('')}
      </div>
      <div class="s3-actions">
        ${sides
          .map((side) => {
            const id = label(side)
            return `<div class="s3-action">
            <label for="motion${id}">${id}</label>
            <select id="motion${id}">${Object.entries(actions)
              .map(([k, n]) => '<option value="' + k + '">' + n + '</option>')
              .join('')}</select>
            <select id="motionNote${id}" aria-label="${id} note">${notes}</select>
            <select id="motionMacro${id}" aria-label="${id} effect">${options}</select>
            <span id="motionHint${id}"></span>
          </div>`
          })
          .join('')}
        <div class="s3-action">
          <label for="motionFlick">Flick</label>
          <select id="motionFlick"><option value="off">Off</option><option value="note">Accent note</option></select>
          <select id="motionAccent" aria-label="Flick accent note">${notes}</select>
          <span id="motionFlickHint">Gyro accent</span>
        </div>
      </div>
      <p id="motionHint"></p>
    </section>
    <section id="motionMatrix" aria-label="Matrix lights and WLED"></section>
  </div>
  <p id="motionStatus" role="status"></p>`
}

export function mountMotion(host: MotionHost) {
  const el = document.createElement('dialog')
  el.id = 'motionPanel'
  el.setAttribute('aria-labelledby', 'motionTitle')
  el.innerHTML = layout()
  document.body.append(el)
  const get = <T extends HTMLElement = HTMLElement>(id: string) => el.querySelector<T>('#motion' + id)!
  const select = (id: string) => get<HTMLSelectElement>(id)
  const input = (id: string) => get<HTMLInputElement>(id)
  const button = (id: string) => get<HTMLButtonElement>(id)
  const status = (s: string) => (get('Status').textContent = s)
  const scope = get('Scope'),
    trail = el.querySelector('polyline')!
  // Supporting the bare board can brush both groups. Start with one clutch
  // and make the second action opt-in after checking its meter.
  const config: MotionSettings = { ...motionDefaults, right: 'off' }
  const mapping: Mapping = { X: { ...sets[0][1] }, Y: { ...sets[0][2] } }
  const notesBySide = { left: 29, right: 29, accent: 36 }
  const macros: Record<Side, InkKey> = { left: 'chorus', right: 'harmoniser' }
  const motion = new MotionLogic()
  const noteIds = { left: 9500, right: 9501, accent: 9502 }
  const heldNotes = new Map<number, number>()
  const timers = new Map<number, number>()
  const heldFX = new Map<Side, InkKey>()
  const heldWrites = new Set<Side>()
  const history: string[] = []
  const serial = 'serial' in navigator
  let link: MotionLink | undefined,
    connecting = false,
    generation = 0,
    request = false
  let sample: MotionSample | undefined,
    lastFrame = 0,
    redraw = 0,
    tick = 0
  let moving: Values | undefined,
    ownWrite = false,
    pen = false,
    flashUntil = 0
  let drawing = false,
    trace: ReturnType<MotionHost['traceState']> | undefined
  let traceKey: InkKey = 'contour',
    lastPoint = -1
  let drawGrip: Side = 'left'
  const matrix = mountMatrix(get('Matrix'), el, () => {
    const fresh =
      sample && performance.now() - lastFrame < 175 && sample.ready && motion.state.ready ? sample : undefined
    const point = fresh ? tiltPoint(fresh, config) : { x: 0.5, y: 0.5 }
    return {
      ...point,
      ...host.meter(),
      ready: !!fresh,
      armed: motion.state.armed,
      writing: host.writing(),
      left: !!fresh?.left,
      right: !!fresh?.right,
      spin: Math.min(1, Math.max(-1, (fresh?.gz ?? 0) / 250)),
    }
  })
  const clutch = () => (config.left === 'clutch' ? 'left' : config.right === 'clutch' ? 'right' : 'always')
  const resetText = serial
    ? 'Select Connect S3 and choose the Waveshare serial port. Rest it until neutral is set.'
    : 'Web Serial is unavailable. Open this file in desktop Chrome or Edge.'
  function remember() {
    try {
      localStorage.setItem(memory, JSON.stringify({ mapping, config, notesBySide, macros }))
    } catch {
      /* Local storage may be unavailable on a file URL. */
    }
  }
  function restore() {
    try {
      const data = JSON.parse(localStorage.getItem(memory) ?? 'null')
      if (!data) return
      for (const a of axes) {
        const v = data.mapping?.[a]
        if (v && (v.key === '' || isInkKey(v.key)) && Number.isFinite(v.from) && Number.isFinite(v.to))
          mapping[a] = { key: v.key, from: clamp(v.from), to: clamp(v.to) }
      }
      if (mapping.X.key === mapping.Y.key) mapping.Y.key = ''
      const c = data.config ?? {}
      for (const k of scaleKeys) {
        if (Number.isFinite(c[k])) config[k] = clamp(c[k], scales[k][1], scales[k][2])
      }
      for (const s of sides) {
        if (typeof c[s] === 'string' && Object.hasOwn(actions, c[s])) config[s] = c[s] as MotionAction
        const k = data.macros?.[s]
        if (typeof k === 'string' && isInkKey(k)) macros[s] = k
      }
      for (const s of [...sides, 'accent'] as const) {
        const n = data.notesBySide?.[s]
        if (Number.isInteger(n) && n >= 12 && n <= 96) notesBySide[s] = n
      }
      config.mode = c.mode === 'rate' ? 'rate' : 'absolute'
      config.flick = c.flick === true
      if (config.left === 'clutch' && config.right === 'clutch') config.right = 'off'
    } catch {
      /* Fall back to the built-in setup. */
    }
  }
  function releaseNote(id: number) {
    clearTimeout(timers.get(id))
    timers.delete(id)
    const note = heldNotes.get(id)
    if (note !== undefined) host.note(id, note, false, 0)
    heldNotes.delete(id)
  }
  function playNote(side: Side | 'accent', velocity: number, short: boolean) {
    const id = noteIds[side]
    releaseNote(id)
    heldNotes.set(id, notesBySide[side])
    host.note(id, notesBySide[side], true, velocity)
    if (short)
      timers.set(
        id,
        window.setTimeout(() => releaseNote(id), 110),
      )
  }
  function effect(side: Side, down: boolean) {
    const key = down ? macros[side] : heldFX.get(side)
    if (!key) return
    if (down) heldFX.set(side, key)
    else heldFX.delete(side)
    if (down || ![...heldFX.values()].includes(key)) host.override(key, down ? 1 : undefined)
  }
  function write(side: Side, down: boolean) {
    if (down) {
      if (!heldWrites.size && !host.writing()) {
        ownWrite = true
        host.write(true)
      }
      heldWrites.add(side)
    } else {
      heldWrites.delete(side)
      if (!heldWrites.size && ownWrite) {
        ownWrite = false
        if (host.writing()) host.write(false)
      }
    }
  }
  function lift(keep: boolean) {
    if (moving) host.move(moving, 'end')
    moving = undefined
    if (lastPoint >= 0 && trace) {
      lastPoint = -1
      if (keep && !trace.reason) host.traceCommit(traceKey, trace.beat, trace.points.slice())
      else trace = host.traceState(traceKey)
    }
  }
  function tracePoint(x: number, y: number) {
    if (lastPoint < 0) trace = host.traceState(traceKey)
    if (!trace || trace.reason) return
    const p = trace.points,
      j = Math.round(x * (p.length - 1))
    if (lastPoint >= 0 && lastPoint !== j) {
      const start = p[lastPoint],
        step = Math.sign(j - lastPoint)
      for (let i = lastPoint + step; i !== j; i += step)
        p[i] = clamp(start + ((y - start) * (i - lastPoint)) / (j - lastPoint))
    }
    p[j] = clamp(y)
    lastPoint = j
  }
  function dispatch(events: MotionEvent[], keep = true) {
    // If both touch groups changed in this sample, recentre wins. Suppress
    // the simultaneous attack and any movement from the old reference.
    if (events.some((e) => e.kind === 'touch' && e.action === 'recenter' && e.down)) {
      void calibrate(false)
      return
    }
    for (const e of events) {
      if (e.kind === 'release') {
        lift(keep)
        continue
      }
      if (e.kind === 'move') {
        if (drawing) {
          tracePoint(e.x, e.y)
          continue
        }
        const values = mapCyd(e, mapping.X, mapping.Y)
        if (mapping.X.key || mapping.Y.key) {
          host.move(values, moving ? 'move' : 'start')
          moving = values
        }
        continue
      }
      if (drawing) continue
      if (e.kind === 'flick') {
        flashUntil = performance.now() + 170
        playNote('accent', Math.round(58 + 69 * clamp(e.strength)), true)
      } else {
        const { action, side, down } = e
        if (action === 'note' && down) playNote(side, 110, true)
        if (action === 'gate') down ? playNote(side, 106, false) : releaseNote(noteIds[side])
        if (action === 'write') write(side, down)
        if (action === 'macro') effect(side, down)
      }
    }
  }
  function releaseAll() {
    pen = false
    lift(false)
    for (const id of heldNotes.keys()) releaseNote(id)
    for (const side of heldFX.keys()) effect(side, false)
    for (const side of heldWrites) write(side, false)
    history.length = 0
  }
  function disarm() {
    dispatch(motion.arm(false), false)
    releaseAll()
    document.body.classList.remove('motion-armed')
    repaint()
  }
  function pickup(a: Axis) {
    if (!a.key || a.from === a.to) return 0.5
    const v = host.value(a.key)
    return Number.isFinite(v) ? clamp((v - a.from) / (a.to - a.from)) : 0.5
  }
  function arm() {
    if (!link || request || !motion.state.ready || host.blocked()) return
    host.wake()
    dispatch(motion.arm(true, pickup(mapping.X), pickup(mapping.Y)))
    document.body.classList.add('motion-armed')
    history.length = 0
    repaint()
  }
  function current(): MotionSettings {
    if (!drawing) return { ...config, draw: false }
    return {
      ...config,
      draw: true,
      mode: 'absolute',
      flick: false,
      left: drawGrip === 'left' ? 'clutch' : 'off',
      right: drawGrip === 'right' ? 'clutch' : 'off',
    }
  }
  function controls() {
    const { armed, ready } = motion.state
    const available = !!link && !request
    button('Arm').disabled = !armed && (!available || !ready)
    button('Arm').textContent = armed ? 'Disarm' : 'Arm motion'
    button('Arm').setAttribute('aria-pressed', String(armed))
    button('Recenter').disabled = button('Recover').disabled = !available
    button('Pen').disabled = !armed || !ready || !!trace?.reason
    button('Connect').disabled = connecting || !serial
    button('Connect').textContent = connecting ? 'Connecting…' : link ? 'Disconnect' : 'Connect S3'
    get('Identity').textContent = link ? 'S3 Matrix · USB' : 'USB · WebRACK v1'
  }
  function sync() {
    const mode = current()
    const grip = drawing ? drawGrip : clutch()
    select('Clutch').value = grip
    select('Clutch').querySelector<HTMLOptionElement>('option[value=always]')!.disabled = drawing
    select('Mode').value = mode.mode
    select('Mode').disabled = drawing
    const activePreset = sets.findIndex(([, x, y]) =>
      [x, y].every((a, i) => {
        const b = mapping[axes[i]]
        return a.key === b.key && a.from === b.from && a.to === b.to
      }),
    )
    for (const b of el.querySelectorAll<HTMLElement>('[data-motion-preset]'))
      b.setAttribute('aria-pressed', String(Number(b.dataset.motionPreset) === activePreset))
    for (const a of axes) {
      const { key, from, to } = mapping[a]
      select(a).value = key
      button('Flip' + a).disabled = !key
      const [lo, hi, u] = key ? dialRange(key) : [0, 100, '%']
      for (const [name, value] of [
        ['From', from],
        ['To', to],
      ] as const) {
        const field = input(name + a)
        field.disabled = !key
        field.min = String(lo)
        field.max = String(hi)
        field.value = key ? String(displayValue(key, value)) : ''
        field.title = lo + ' to ' + hi + u
      }
    }
    for (const k of scaleKeys) {
      input('-' + k).value = String(config[k])
      meter(k)
    }
    for (const side of sides) {
      const id = label(side),
        role = config[side]
      select(id).value = role
      select('Note' + id).value = String(notesBySide[side])
      select('Note' + id).hidden = !['note', 'gate'].includes(role)
      select('Macro' + id).hidden = role !== 'macro'
      const hint = get('Hint' + id)
      hint.hidden = !select('Note' + id).hidden || !select('Macro' + id).hidden
      hint.textContent =
        role === 'clutch'
          ? 'Lift to park'
          : role === 'write'
            ? 'Lift to finish'
            : role === 'recenter'
              ? 'Hold still'
              : '—'
      // A held effect must never steal an axis from a live gesture.
      const fx = select('Macro' + id)
      for (const opt of fx.options) opt.disabled = axes.some((a) => mapping[a].key === opt.value)
      if (axes.some((a) => mapping[a].key === macros[side]))
        macros[side] = (['chorus', 'harmoniser', 'mix'] as const).find(
          (key) => key !== mapping.X.key && key !== mapping.Y.key,
        )!
      fx.value = macros[side]
      get('Touch' + id).textContent = drawing ? (side === drawGrip ? 'Draw' : 'Off') : actions[role]
    }
    select('Flick').value = config.flick ? 'note' : 'off'
    select('Accent').hidden = !config.flick
    select('Accent').value = String(notesBySide.accent)
    get('FlickHint').hidden = config.flick
    get('Hint').textContent = drawing
      ? 'The ring previews the pen. Release a touch before arming. Closing the panel disarms the pen.'
      : (mode.mode === 'rate'
          ? 'Lean to slide the values. Return to your starting angle to stop.'
          : 'Tilt from your starting grip. Return to that angle to restore both starting values.') +
        (config.flick ? ' Twist quickly to trigger the accent.' : '')
    get('ScopeX').textContent = drawing
      ? 'Beat ' + ((trace?.beat ?? 0) + 1) + ' →'
      : mapping.X.key
        ? names[mapping.X.key] + ' →'
        : ''
    get('ScopeY').textContent = drawing
      ? names[traceKey] + ' ↑'
      : mapping.Y.key
        ? names[mapping.Y.key] + ' ↑'
        : ''
    button('Draw').setAttribute('aria-pressed', String(drawing))
    button('Play').setAttribute('aria-pressed', String(!drawing))
    el.classList.toggle('s3-drawing', drawing)
    for (const tab of el.querySelectorAll<HTMLElement>(
      '.s3-actions,.s3-maps,[data-do=liveWrite],[data-do=liveHold]',
    ))
      tab.hidden = drawing
    el.querySelector<HTMLElement>('.s3-sketch')!.hidden = !drawing
    repaint()
  }
  function configure(save = true) {
    const armed = motion.state.armed
    dispatch(motion.configure(current()), false)
    releaseAll()
    if (armed) dispatch(motion.arm(true, pickup(mapping.X), pickup(mapping.Y)))
    sync()
    if (save) remember()
  }
  function meter(k: Scale) {
    const el = input('-' + k)
    get('Out-' + k).textContent = el.value + scales[k][4]
    el.style.setProperty(
      '--x',
      ((el.valueAsNumber - Number(el.min)) / (Number(el.max) - Number(el.min))) * 100 + '%',
    )
  }
  for (const k of scaleKeys) {
    const field = input('-' + k)
    field.oninput = () => meter(k)
    field.onchange = () => {
      config[k] = field.valueAsNumber
      configure()
    }
  }
  for (const a of axes) {
    select(a).onchange = () => {
      const key = select(a).value as Axis['key']
      const other = a === 'X' ? 'Y' : 'X'
      if (key && mapping[other].key === key) mapping[other] = { ...mapping[a] }
      mapping[a] = { key, from: 0, to: 1 }
      configure()
    }
    button('Flip' + a).onclick = () => {
      const { from, to } = mapping[a]
      mapping[a].from = to
      mapping[a].to = from
      configure()
    }
    for (const [id, key] of [
      ['From', 'from'],
      ['To', 'to'],
    ] as const) {
      const field = input(id + a)
      field.onchange = () => {
        const axis = mapping[a]
        if (axis.key && Number.isFinite(field.valueAsNumber)) {
          const [lo, hi] = dialRange(axis.key)
          axis[key] = clamp((field.valueAsNumber - lo) / (hi - lo))
        }
        configure()
      }
    }
  }
  for (const preset of el.querySelectorAll<HTMLButtonElement>('[data-motion-preset]'))
    preset.onclick = () => {
      const [, x, y] = sets[Number(preset.dataset.motionPreset)]
      mapping.X = { ...x }
      mapping.Y = { ...y }
      configure()
    }
  select('Mode').onchange = () => {
    config.mode = select('Mode').value === 'absolute' ? 'absolute' : 'rate'
    configure()
  }
  function assignRole(side: Side, next: MotionAction) {
    const other = side === 'left' ? 'right' : 'left'
    if (config[other] === 'clutch' && next === 'clutch') {
      config[other] = config[side]
      ;[notesBySide[side], notesBySide[other]] = [notesBySide[other], notesBySide[side]]
      ;[macros[side], macros[other]] = [macros[other], macros[side]]
    }
    config[side] = next
  }
  select('Clutch').onchange = () => {
    const v = select('Clutch').value
    if (drawing) drawGrip = v === 'left' ? 'left' : 'right'
    else if (v === 'always') {
      for (const s of sides) if (config[s] === 'clutch') config[s] = 'off'
    } else assignRole(v === 'left' ? 'left' : 'right', 'clutch')
    configure()
  }
  for (const s of sides) {
    const id = label(s)
    select(id).onchange = () => {
      const next = select(id).value as MotionAction
      // Reassigning the clutch to a note also removes the movement gate.
      // Require deliberate arming before switching to continuous control.
      if (config[s] === 'clutch' && next !== 'clutch') disarm()
      assignRole(s, next)
      configure()
    }
    select('Note' + id).onchange = () => {
      notesBySide[s] = Number(select('Note' + id).value)
      configure()
    }
    select('Macro' + id).onchange = () => {
      macros[s] = select('Macro' + id).value as InkKey
      configure()
    }
  }
  select('Flick').onchange = () => {
    config.flick = select('Flick').value === 'note'
    configure()
  }
  select('Accent').onchange = () => {
    notesBySide.accent = Number(select('Accent').value)
    configure()
  }
  function setDrawing(on: boolean) {
    if (drawing === on) return
    const armed = motion.state.armed
    disarm()
    drawing = on
    if (on) {
      host.traceStart()
      drawGrip = clutch() === 'right' ? 'right' : 'left'
      select('Lane').value = traceKey = host.lane()
      trace = host.traceState(traceKey)
    } else trace = undefined
    configure(false)
    if (armed && on) arm()
  }
  button('Draw').onclick = () => setDrawing(true)
  button('Play').onclick = () => setDrawing(false)
  select('Lane').onchange = () => {
    lift(false)
    traceKey = select('Lane').value as InkKey
    trace = host.traceState(traceKey)
    configure(false)
  }
  const penButton = button('Pen')
  penButton.onpointerdown = (e) => {
    if (!drawing || !e.isPrimary || e.button !== 0) return
    e.preventDefault()
    pen = true
    penButton.setPointerCapture(e.pointerId)
  }
  penButton.onlostpointercapture = () => {
    pen = false
  }
  penButton.onkeydown = (e) => {
    if (e.key === ' ') pen = true
  }
  penButton.onkeyup = penButton.onblur = () => {
    pen = false
  }
  function draw() {
    redraw = 0
    if (!el.open) return
    const now = performance.now()
    const { active, armed, ready, x, y } = motion.state
    const fresh = sample && now - lastFrame <= 175 ? sample : undefined
    const sensor = fresh && ready ? tiltPoint(fresh, config) : { x: 0.5, y: 0.5 }
    const out = armed ? { x, y } : { x: pickup(mapping.X), y: pickup(mapping.Y) }
    const v = mapCyd(out, mapping.X, mapping.Y)
    scope.style.setProperty('--rx', sensor.x * 100 + '%')
    scope.style.setProperty('--ry', (1 - sensor.y) * 100 + '%')
    scope.style.setProperty('--px', out.x * 100 + '%')
    scope.style.setProperty('--py', (1 - out.y) * 100 + '%')
    scope.classList.toggle('active', active && ready)
    scope.classList.toggle('flick', now < flashUntil)
    scope.classList.toggle('idle', !ready)
    if (!drawing && ready) {
      // During a clutch lift the ring still moves, but the musical trace stays put.
      const point = armed ? out : sensor
      const pos = (point.x * 100).toFixed(2) + ',' + ((1 - point.y) * 100).toFixed(2)
      if (history.at(-1) !== pos) {
        if (history.length >= 55) history.shift()
        history.push(pos)
      }
    }
    trail.setAttribute(
      'points',
      trace
        ? trace.points
            .map((value, i) => (100 * i) / (trace!.points.length - 1) + ',' + 100 * (1 - value))
            .join(' ')
        : history.join(' '),
    )
    for (const a of axes) {
      const k = mapping[a].key
      get('Value' + a).textContent = k ? unit(k, v[k]!) : '—'
    }
    if (trace) {
      const cursor = active ? out : sensor
      get('Cursor').textContent = trace.reason ?? Math.round(cursor.x * 100) + '% · ' + unit(traceKey, cursor.y)
    }
    const grip = drawing ? drawGrip : clutch()
    const waitingForLift = !active && grip !== 'always' && fresh?.[grip]
    get('Grip').textContent = !link
      ? 'Offline'
      : !fresh
        ? 'Waiting'
        : fresh.fault
          ? 'Sensor fault'
          : !ready
            ? 'Calibrating'
            : !armed
              ? 'Preview'
              : active
                ? drawing
                  ? 'Drawing'
                  : grip === 'always'
                    ? 'Always live'
                    : 'Engaged'
                : waitingForLift
                  ? 'Lift ' + grip
                  : 'Hold ' + grip
    get('Roll').textContent = fresh ? fresh.roll.toFixed(1) + '°' : '—'
    get('Pitch').textContent = fresh ? fresh.pitch.toFixed(1) + '°' : '—'
    get('Accel').textContent = fresh ? fresh.accel.toFixed(2) + ' g' : 'Gravity —'
    get('Gyro').textContent = fresh ? 'Twist ' + Math.round(fresh.gz) + '°/s' : 'Twist —'
    get('Cal').textContent = fresh ? 'Neutral ' + Math.min(32, fresh.cal) + '/32' : 'Neutral —'
    const identity = fresh?.addr
      ? 'S3 Matrix · QMI8658C 0x' + fresh.addr.toString(16).toUpperCase()
      : link
        ? 'S3 Matrix · USB'
        : 'USB · WebRACK v1'
    if (get('Identity').textContent !== identity) get('Identity').textContent = identity
    for (const side of sides) {
      const pad = get('Pad' + label(side)),
        n = fresh ? (side === 'left' ? fresh.tl : fresh.tr) : 0
      pad.classList.toggle('down', !!fresh?.[side])
      if (matrix.firmTouch !== pad.classList.contains('firm')) {
        pad.classList.toggle('firm', matrix.firmTouch)
        pad.title = matrix.firmTouch
          ? 'Wi-Fi active · Firm touch at 2.0, release below 1.5'
          : 'Peak touch level on this group. The group lights when a touch is confirmed.'
      }
      pad.style.setProperty('--level', clamp(n / 2) * 100 + '%')
      get('Level' + label(side)).textContent = fresh ? n.toFixed(1) : '—'
    }
    if (link) {
      const fault = fresh?.fault ?? 0
      const warn = fault ? [fault & 1 ? 'IMU' : '', fault & 2 ? 'touch' : ''].filter(Boolean).join(' and ') : ''
      const message = request
        ? 'Hold still while the board finds neutral.'
        : !fresh
          ? 'Waiting for fresh input. Check USB or use Recover if the board stops reporting.'
          : fault
            ? 'Check ' + warn + ' sensing. Release the pads and use Recover.'
            : !ready
              ? 'Set the board down and release both touch groups while it finds neutral.'
              : !armed
                ? 'Neutral set. The ring shows tilt. Release the pads, then arm motion to control the synth.'
                : drawing
                  ? 'Draw mode only. Lift to save a stroke.'
                  : host.writing()
                    ? 'Writing to sounding beats. The motion controls stay active when this panel closes.'
                    : 'Soft pickup · Hold a note or play the scene. Use Write to capture lanes. Closing keeps motion armed.'
      if (get('Status').textContent !== message) status(message)
    }
  }
  function repaint() {
    controls()
    if (el.open && !redraw) redraw = requestAnimationFrame(draw)
  }
  function frame(next: MotionSample) {
    const now = performance.now()
    const before = motion.state
    if (before.armed && (document.hidden || host.blocked())) disarm()
    const gap =
      now - lastFrame >= 150 ||
      next.epoch !== sample?.epoch ||
      (sample !== undefined && (next.ms - sample.ms) >>> 0 >= 150)
    // On the S3, Wi-Fi activity can briefly lift several electrodes past
    // the dual weak-contact threshold. Use the donor's single firm-contact
    // threshold with hysteresis, and retain raw levels for the meters.
    if (matrix.firmTouch) {
      const hold = !gap && sample?.ready
      next = {
        ...next,
        left: next.left && next.tl >= (hold && sample?.left ? 1.5 : 2),
        right: next.right && next.tr >= (hold && sample?.right ? 1.5 : 2),
      }
    }
    lastFrame = now
    sample = next
    const data = drawing && pen ? { ...next, [drawGrip]: true } : next
    dispatch(motion.feed(data, now), !gap && next.ready)
    if (!motion.state.ready && before.ready) releaseAll()
    if (before.ready !== motion.state.ready) controls()
    if (el.open && !redraw) redraw = requestAnimationFrame(draw)
  }
  function check() {
    const now = performance.now(),
      before = motion.state
    dispatch(motion.tick(now), false)
    if (before.ready && !motion.state.ready) {
      releaseAll()
      repaint()
    }
    if (before.armed && (document.hidden || host.blocked())) disarm()
    if (now - lastFrame > 175 && el.open && !redraw) redraw = requestAnimationFrame(draw)
  }
  async function calibrate(recover: boolean) {
    if (!link || request) return
    const l = link
    request = true
    disarm()
    try {
      if (recover) await l.recover()
      else await l.recenter()
    } catch (e) {
      if (link === l) void disconnect(e instanceof Error ? e.message : 'Calibration failed. Try reconnecting.')
    } finally {
      if (link === l) {
        request = false
        repaint()
      }
    }
  }
  async function disconnect(message = resetText) {
    generation++
    const l = link
    link = sample = undefined
    request = connecting = false
    clearInterval(tick)
    disarm()
    motion.reset()
    document.body.classList.remove('motion-active')
    status(message)
    repaint()
    await matrix.detach()
    await l?.close().catch(() => {})
  }
  async function connect() {
    if (link) return disconnect()
    if (connecting || !serial) return
    const task = ++generation
    connecting = true
    controls()
    status('Choose the S3 Matrix port. Checking the motion controller and its inputs…')
    try {
      const session = await connectMotion(
        (f: MotionSample) => {
          if (generation === task) frame(f)
        },
        (reason: string) => {
          if (generation === task) void disconnect(reason)
        },
      )
      if (generation !== task) {
        await session.close()
        return
      }
      link = session
      matrix.attach(session)
      connecting = false
      document.body.classList.add('motion-active')
      tick = window.setInterval(check, 50)
      repaint()
    } catch (e) {
      if (generation !== task) return
      await disconnect(
        e instanceof DOMException && e.name === 'NotFoundError'
          ? resetText
          : e instanceof Error
            ? e.message
            : 'Connection failed. Confirm the selected board and firmware.',
      )
    }
  }
  button('Connect').onclick = () => void connect()
  button('Arm').onclick = () => (motion.state.armed ? disarm() : arm())
  button('Recenter').onclick = () => void calibrate(false)
  button('Recover').onclick = () => void calibrate(true)
  button('Done').onclick = () => el.close()
  el.onclose = () => {
    if (drawing) setDrawing(false)
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && motion.state.armed) disarm()
  })
  window.addEventListener('pagehide', () => void disconnect())
  restore()
  configure(false)
  status(resetText)
  return {
    el,
    open: () => {
      el.showModal()
      matrix.preview()
      repaint()
    },
    disconnect,
    disarm,
  }
}
