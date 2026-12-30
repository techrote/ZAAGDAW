import { readCydV1, type CydAppearance, type CydFeedback } from './cydV1.ts'
import { mountCydLibrary } from './cydLibrary.ts'
import type { CydDeck } from './cydScenes.ts'
import { mountCydPalette } from './cydPalette.ts'
import { clamp, icon } from './design.ts'
import { dialRange, displayValue, groups, keys, names, type InkKey } from './parameters.ts'

type Move = Partial<Record<InkKey, number>>
type Host = {
  move(values: Move, phase: 'start' | 'move' | 'end'): void
  lane(): InkKey
  traceState(key: InkKey): { beat: number; points: number[]; reason?: string }
  traceCommit(key: InkKey, beat: number, points: number[]): void
  traceStart(): void
  blocked?(): boolean
  wake?(): void
  feedback?(draw: boolean, fx: number): CydFeedback
  keys?: readonly InkKey[]
}
export type Port = {
  open(options: { baudRate: number; bufferSize: number; flowControl: 'none' }): Promise<void>
  readonly writable: WritableStream<Uint8Array> | null
  close(): Promise<void>
  readonly readable: ReadableStream<Uint8Array> | null
}
type Serial = { requestPort(): Promise<Port> }
export type Point = { x: number; y: number; down: boolean }

// A USB connection can begin in the middle of an ESP boot message. Never
// interpret arbitrary CSV, grow a buffer without bound, or execute commands.
export function cydParser(accept: (point: Point) => void) {
  let line = '',
    skip = false
  return (chunk: Uint8Array) => {
    for (const byte of chunk) {
      if (byte === 10) {
        const m = !skip && /^ZXY (\d{1,4}) (\d{1,4}) ([01])\r?$/.exec(line)
        line = ''
        skip = false
        if (m && +m[1] <= 4095 && +m[2] <= 4095)
          accept({ x: +m[1] / 4095, y: +m[2] / 4095, down: m[3] === '1' })
      } else if (!skip) {
        if (line.length >= 24) skip = true
        else line += String.fromCharCode(byte)
      }
    }
  }
}

// Bound Web Serial operations as in WebRACK. An open call may resolve
// after its local deadline, so close that port without claiming streams.
async function bound<T>(task: Promise<T>) {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      task,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error('Serial port timed out')), 3000)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

type V1 = {
  ready: (hasFeedback: boolean, hasAppearance: boolean) => void
  labels: () => [string, string]
  feedback?: () => CydFeedback
  appearance?: () => CydAppearance
  bank?: CydDeck
}
export async function readCyd(port: Port, signal: AbortSignal, accept: (point: Point) => void, v1?: V1) {
  if (signal.aborted) return
  const opening = port.open({ baudRate: 115200, bufferSize: 32768, flowControl: 'none' })
  try {
    await bound(opening)
  } catch (e) {
    void opening.then(() => port.close()).catch(() => {})
    throw e
  }
  try {
    if (signal.aborted) return
    if (v1)
      return await readCydV1(port, signal, accept, v1.ready, v1.labels, v1.feedback, v1.appearance, v1.bank)
    if (!port.readable) throw Error('No readable serial stream')
    const reader = port.readable.getReader()
    const cancel = () => void reader.cancel().catch(() => {})
    signal.addEventListener('abort', cancel, { once: true })
    const feed = cydParser((point) => {
      if (!signal.aborted) accept(point)
    })
    try {
      while (!signal.aborted) {
        const { value, done } = await reader.read()
        if (done) break
        feed(value)
      }
    } finally {
      signal.removeEventListener('abort', cancel)
      reader.releaseLock()
    }
  } finally {
    await bound(port.close())
  }
}

type Axis = { key: InkKey | ''; from: number; to: number }
export function mapCyd(point: Pick<Point, 'x' | 'y'>, x: Axis, y: Axis): Move {
  const values: Move = {}
  function mapAxis(a: Axis, value: number) {
    if (a.key) values[a.key] = clamp(a.from + (a.to - a.from) * clamp(value))
  }
  mapAxis(x, point.x)
  mapAxis(y, point.y)
  return values
}
const presets: [string, InkKey, InkKey][] = [
  ['Saw', 'tilt', 'grain'],
  ['Zaag bend', 'pitch', 'split'],
  ['Krach roll', 'rate', 'flutter'],
  ['Drive', 'fold', 'drive'],
]
const memory = 'zaagdaw:xy:1'

export function mountCyd(host: Host) {
  const available = host.keys ?? keys
  const serial = (navigator as Navigator & { serial?: Serial }).serial
  const el = document.createElement('dialog')
  el.id = 'cydPanel'
  el.setAttribute('aria-labelledby', 'cydTitle')
  const options = Object.entries(groups)
    .map(([group, all]) => {
      const list = all.filter((k) => available.includes(k))
      return list.length
        ? '<optgroup label="' +
            group +
            '">' +
            list.map((k) => '<option value="' + k + '">' + names[k] + '</option>').join('') +
            '</optgroup>'
        : ''
    })
    .join('')
  function axisMarkup(a: string) {
    const axis = a === 'X' ? 'Left to right' : 'Bottom to top'
    return `<div class="cyd-axis" id="cydAxis${a}">
      <div><b>${a}</b><select id="cyd${a}" aria-label="${a} parameter"><option value="">Off</option>${options}</select><output id="cydValue${a}"></output></div>
      <div class="cyd-range"><span>${axis}</span>
        <input type="number" aria-label="${a} start" id="cydFrom${a}" step="any">
        <button id="cydFlip${a}" aria-label="Reverse ${a}" title="Reverse ${a} range">⇄</button>
        <input type="number" aria-label="${a} end" id="cydTo${a}" step="any">
      </div>
    </div>`
  }
  el.innerHTML = `<div class="cyd-head">
        <h2 id="cydTitle">${icon('ScanLine', 19)} XY pad</h2>
        <button id="cydConnect">Connect CYD</button>
        <button id="cydDone" class="square" aria-label="Close XY pad">${icon('X')}</button>
      </div>
      <div class="cyd-layout"><div class="cyd-main">
      <div class="cyd-transport">
        <button data-do="livePlay">Play</button>
        <button data-do="liveWrite">Write</button>
        <button data-do="liveHold">Hold note</button>
        <span data-live-status></span>
      </div>
      <div class="cyd-use"><button id="cydPlayMode" aria-pressed="true">XY control</button>
        <button id="cydDrawMode" aria-pressed="false">Draw beat</button>
        <select id="cydLane" aria-label="Curve to draw">${options}</select>
        <output id="cydCursor"></output>
      </div>
      <div class="cyd-presets">${presets.map(([name, x, y], i) => (available.includes(x) && available.includes(y) ? '<button data-cyd-preset="' + i + '">' + name + '</button>' : '')).join('')}</div>
      <div class="cyd-mapping">${axisMarkup('X')}${axisMarkup('Y')}</div>
      <div id="cydPad" tabindex="0" role="group" aria-label="XY performance pad. Drag or use arrow keys.">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline id="cydTrail" vector-effect="non-scaling-stroke"/></svg>
        <span class="cyd-y"></span><span class="cyd-x"></span><i></i>
      </div>
      <p id="cydDrawHint">Left to right is one beat. Height sets the value. Lift to keep the stroke. Undo in the editor.</p>
      <p id="cydXYHint">Hold a note or play a phrase. Arm Write and drag to record both lanes. Set either axis to Off for one lane.</p>
      <div class="cyd-serial">
        <label for="cydMode">USB mode</label>
        <select id="cydMode"><option value="zxy">ZXY · Input only</option><option value="v1">WebRACK v1 · Two-way</option></select>
        <label id="cydPermission" hidden><input id="cydAllow" type="checkbox"> Allow messages to ZAAGDAW firmware</label>
      </div>
      <p id="cydStatus" role="status"></p>
      </div><aside id="cydLibrary" aria-label="Live USB effects" hidden></aside><aside id="cydVisual" aria-label="CYD display settings" hidden></aside></div>`
  document.body.append(el)
  const get = <T extends HTMLElement = HTMLElement>(suffix: string) => el.querySelector<T>('#cyd' + suffix)!
  const pad = get('Pad'),
    connect = get<HTMLButtonElement>('Connect'),
    status = get('Status')
  const message = (s: string) => (status.textContent = s)
  const resting = serial
    ? 'Optional USB pad · ESP32-CYD with ZAAGDAW firmware.'
    : 'Web Serial unavailable. Use the on-screen pad or try desktop Chrome or Edge.'
  message(resting)
  connect.disabled = !serial

  function axis(a: string): Axis {
    const key = available.includes(a === 'X' ? 'tilt' : 'grain')
      ? a === 'X'
        ? 'tilt'
        : 'grain'
      : (available[a === 'X' ? 0 : 1] ?? '')
    return { key, from: 0, to: 1 }
  }
  const axes = { X: axis('X'), Y: axis('Y') }
  const labels = ['X', 'Y'] as const
  try {
    const saved = JSON.parse(localStorage.getItem(memory) ?? 'null')
    for (const a of labels) {
      const v = saved?.[a]
      if (v && (v.key === '' || available.includes(v.key)) && Number.isFinite(v.from) && Number.isFinite(v.to))
        axes[a] = { key: v.key, from: clamp(v.from), to: clamp(v.to) }
    }
  } catch {
    /* Storage is optional for a local file. */
  }
  if (axes.X.key === axes.Y.key) axes.Y.key = ''
  const lane = get<HTMLSelectElement>('Lane')
  let drawing = false
  let trace: ReturnType<Host['traceState']> | undefined
  let traceKey: InkKey = 'contour',
    lastX = -1
  const trail = el.querySelector('polyline')!
  function loadTrace() {
    trace = host.traceState(traceKey)
    lastX = -1
    el.querySelector('.cyd-x')!.textContent = 'Beat ' + (trace.beat + 1) + ' →'
    el.querySelector('.cyd-y')!.textContent = names[traceKey] + ' ↑'
    get('Cursor').textContent = trace.reason ?? 'Beat ' + (trace.beat + 1)
    pad.classList.toggle('protected', !!trace.reason)
  }
  function drawTrace(start: boolean) {
    if (start) loadTrace()
    if (!trace || trace.reason) return
    const p = trace.points,
      j = Math.round(point.x * (p.length - 1))
    if (lastX >= 0 && lastX !== j) {
      const from = p[lastX]
      for (let k = Math.min(j, lastX); k <= Math.max(j, lastX); k++) {
        const t = (k - lastX) / (j - lastX)
        p[k] = clamp(from + (point.y - from) * t)
      }
    }
    lastX = j
    p[j] = point.y
    get('Cursor').textContent =
      Math.round(point.x * 100) + '% · ' + displayValue(traceKey, point.y) + dialRange(traceKey)[2]
  }
  function modeDraw(on: boolean) {
    stop()
    drawing = on
    el.classList.toggle('cyd-draw', on)
    get('PlayMode').setAttribute('aria-pressed', String(!on))
    get('DrawMode').setAttribute('aria-pressed', String(on))
    history.length = 0
    if (on) {
      host.traceStart()
      lane.value = traceKey = host.lane()
      loadTrace()
      repaint()
    } else {
      trace = undefined
      pad.classList.remove('protected')
      configure(false)
    }
  }
  get('DrawMode').onclick = () => modeDraw(true)
  get('PlayMode').onclick = () => modeDraw(false)
  lane.onchange = () => {
    stop()
    traceKey = lane.value as InkKey
    loadTrace()
    repaint()
  }
  const history: string[] = []
  let point = { x: 0.5, y: 0.5 },
    values: Move = {},
    source: '' | 'screen' | 'usb' | 'keyboard' = '',
    pointer = -1
  let timeout = 0
  function repaint() {
    pad.style.setProperty('--px', point.x * 100 + '%')
    pad.style.setProperty('--py', (1 - point.y) * 100 + '%')
    for (const a of labels) {
      const key = axes[a].key
      get('Value' + a).textContent = key ? displayValue(key, values[key]!) + dialRange(key)[2] : '—'
    }
    trail.setAttribute(
      'points',
      trace
        ? trace.points.map((v, j) => (100 * j) / (trace!.points.length - 1) + ',' + 100 * (1 - v)).join(' ')
        : history.join(' '),
    )
    pad.classList.toggle('active', !!source)
  }
  function stop() {
    if (!source) return
    source = ''
    pointer = -1
    window.clearTimeout(timeout)
    pad.classList.remove('active')
    if (drawing) {
      if (trace && !trace.reason && lastX >= 0) {
        host.traceCommit(traceKey, trace.beat, trace.points.slice())
        lastX = -1
      }
    } else host.move(values, 'end')
  }
  function touch(next: typeof point, mode: Exclude<typeof source, ''>) {
    if (document.hidden || host.blocked?.()) {
      stop()
      return
    }
    if (source && source !== mode) return
    if (!drawing && !axes.X.key && !axes.Y.key) return
    const start = !source
    if (start) history.length = 0
    source = mode
    point = next
    values = mapCyd(point, axes.X, axes.Y)
    const pos = (point.x * 100).toFixed(2) + ',' + ((1 - point.y) * 100).toFixed(2)
    if (pos !== history.at(-1)) {
      history.push(pos)
      if (history.length > 52) history.shift()
    }
    if (drawing) drawTrace(start)
    if (el.open) repaint()
    if (!drawing) host.move(values, start ? 'start' : 'move')
    if (mode === 'usb') {
      // A healthy device sends held-touch heartbeats. End a lost gesture
      // even if the MCU resets and no longer sends the release.
      window.clearTimeout(timeout)
      timeout = window.setTimeout(stop, 300)
    }
  }
  function configure(save = true) {
    stop()
    for (const a of labels) {
      const { key, from, to } = axes[a]
      get<HTMLSelectElement>(a).value = key
      get('Axis' + a).classList.toggle('off', !key)
      get<HTMLButtonElement>('Flip' + a).disabled = !key
      const [lo, hi, unit] = key ? dialRange(key) : [0, 100, '%']
      for (const [name, value] of [
        ['From', from],
        ['To', to],
      ] as const) {
        const input = get<HTMLInputElement>(name + a)
        input.disabled = !key
        input.min = String(lo)
        input.max = String(hi)
        input.value = key ? String(displayValue(key, value)) : ''
        input.title = (name === 'From' ? 'Start' : 'End') + ' · ' + lo + ' to ' + hi + unit
      }
      el.querySelector('.cyd-' + a.toLowerCase())!.textContent = key
        ? names[key] + (a === 'X' ? ' →' : ' ↑')
        : ''
    }
    values = mapCyd(point, axes.X, axes.Y)
    history.length = 0
    repaint()
    if (save)
      try {
        localStorage.setItem(memory, JSON.stringify(axes))
      } catch {
        /* Mapping still works for this page. */
      }
  }
  for (const a of labels) {
    const select = get<HTMLSelectElement>(a)
    select.onchange = () => {
      const key = select.value as Axis['key']
      const other = a === 'X' ? 'Y' : 'X'
      if (key && axes[other].key === key) axes[other] = { ...axes[a] }
      axes[a] = { key, from: 0, to: 1 }
      configure()
    }
    get('Flip' + a).onclick = () => {
      const ax = axes[a]
      ;[ax.from, ax.to] = [ax.to, ax.from]
      configure()
    }
    for (const endpoint of ['From', 'To'] as const) {
      const input = get<HTMLInputElement>(endpoint + a)
      input.onchange = () => {
        const ax = axes[a]
        if (ax.key && Number.isFinite(input.valueAsNumber)) {
          const [lo, hi] = dialRange(ax.key)
          ax[endpoint === 'From' ? 'from' : 'to'] = clamp((input.valueAsNumber - lo) / (hi - lo))
        }
        configure()
      }
    }
  }
  for (const button of el.querySelectorAll<HTMLButtonElement>('[data-cyd-preset]')) {
    button.onclick = () => {
      const [, x, y] = presets[Number(button.dataset.cydPreset)]
      axes.X = { key: x, from: 0, to: 1 }
      axes.Y = { key: y, from: 0, to: 1 }
      configure()
    }
  }
  configure(false)
  function at(e: PointerEvent) {
    const r = pad.getBoundingClientRect()
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((r.bottom - e.clientY) / r.height) }
  }
  pad.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || source) return
    e.preventDefault()
    if (!drawing) host.wake?.()
    pad.focus({ preventScroll: true })
    pad.setPointerCapture(e.pointerId)
    pointer = e.pointerId
    touch(at(e), 'screen')
  }
  pad.onpointermove = (e) => {
    if (pointer === e.pointerId && source === 'screen') touch(at(e), 'screen')
  }
  pad.onpointerup = (e) => {
    if (pointer === e.pointerId && source === 'screen') {
      touch(at(e), 'screen')
      stop()
    }
  }
  pad.onpointercancel = pad.onlostpointercapture = (e) => {
    if (e.pointerId === pointer) stop()
  }
  pad.onkeydown = (e) => {
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return
    e.preventDefault()
    e.stopPropagation()
    if (!e.repeat && !drawing) host.wake?.()
    const d = e.shiftKey ? 0.01 : 0.04
    touch(
      {
        x: clamp(point.x + (e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0)),
        y: clamp(point.y + (e.key === 'ArrowDown' ? -d : e.key === 'ArrowUp' ? d : 0)),
      },
      'keyboard',
    )
  }
  pad.onkeyup = (e) => {
    if (source === 'keyboard' && e.key.startsWith('Arrow')) stop()
  }
  pad.onblur = () => {
    if (source === 'keyboard') stop()
  }

  const mode = get<HTMLSelectElement>('Mode'),
    display = mountCydPalette(get('Visual')),
    bank = mountCydLibrary(get('Library'), display),
    feedback = host.feedback,
    allow = get<HTMLInputElement>('Allow'),
    permission = get('Permission')
  mode.disabled = !serial
  mode.onchange = () => {
    allow.checked = false
    permission.hidden = mode.value !== 'v1'
    get('Library').hidden = get('Visual').hidden = permission.hidden || !feedback
    el.classList.toggle('cyd-wired', !get('Visual').hidden)
    connect.disabled = !serial || !permission.hidden
    message(
      permission.hidden
        ? resting
        : 'WebRACK sends axis labels, beat, level and display settings. R3 also loads the FX bank into RAM.',
    )
  }
  allow.onchange = () => {
    connect.disabled = !serial || !allow.checked
  }
  let pending: AbortController | undefined
  function disconnect() {
    pending?.abort()
    document.body.classList.remove('cyd-active')
    if (source === 'usb') stop()
  }
  connect.onclick = async () => {
    if (!serial) return
    if (pending) {
      disconnect()
      return
    }
    const twoWay = mode.value === 'v1'
    if (twoWay && !allow.checked) return
    allow.disabled = mode.disabled = true
    const task = (pending = new AbortController())
    connect.disabled = true
    let final = resting
    try {
      const port = await serial.requestPort()
      if (task.signal.aborted) return
      host.wake?.()
      message('Opening serial port…')
      let first = true
      const read = readCyd(
        port,
        task.signal,
        (p) => {
          if (first) {
            first = false
            message('Receiving CYD · Close this panel to use the pad beside the editor.')
          }
          if (p.down) touch(p, 'usb')
          else if (source === 'usb') stop()
        },
        twoWay
          ? {
              labels: () =>
                drawing
                  ? ['Beat time', names[traceKey]]
                  : [axes.X.key ? names[axes.X.key] : 'Off', axes.Y.key ? names[axes.Y.key] : 'Off'],
              ready: (hasFeedback, hasAppearance) => {
                if (task.signal.aborted) return
                display.capabilities(hasFeedback, hasAppearance)
                message('WebRACK v1 · Axis names linked. Touch the CYD to play.')
              },
              feedback: feedback && (() => feedback(drawing, display.effect())),
              appearance: display.read,
              bank,
            }
          : undefined,
      )
      connect.textContent = 'Disconnect'
      connect.disabled = false
      document.body.classList.add('cyd-active')
      message(twoWay ? 'Checking WebRACK v1 identity…' : 'Waiting for pad data · Touch the CYD to test.')
      await read
      if (!task.signal.aborted) final = 'CYD disconnected. Reconnect when ready.'
    } catch (e) {
      if (!task.signal.aborted && !(e instanceof DOMException && e.name === 'NotFoundError'))
        final = twoWay
          ? 'WebRACK session ended. Check the firmware, finish calibration and reconnect.'
          : 'Cannot read the port. Close any serial monitor, check permission and reconnect.'
    } finally {
      disconnect()
      pending = undefined
      allow.disabled = mode.disabled = false
      display.capabilities()
      if (twoWay) allow.checked = false
      connect.disabled = twoWay
      connect.textContent = 'Connect CYD'
      message(final)
    }
  }
  get('Done').onclick = () => el.close()
  el.onclose = () => {
    if (drawing) modeDraw(false)
    if (source !== 'usb') stop()
  }
  window.addEventListener('pagehide', () => {
    stop()
    disconnect()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop()
  })
  return {
    el,
    open: () => {
      el.showModal()
      repaint()
    },
    disconnect,
  }
}
