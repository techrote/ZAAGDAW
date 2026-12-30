import { installLaneSizing } from './laneSize.ts'
import { mountMotion } from './motionPanel.ts'
import { mountCyd } from './cyd.ts'
import { controlKey, mountPerformance } from './liveDesk.ts'
import { drawSpan } from './sweep.ts'
import { editBlock, transfer, transferLane, pasteHit, type DragMode } from './arrangement.ts'
import { inkPage, isInkKey } from './parameters.ts'
import { midiFile } from './midiFile.ts'
import { mountMidi } from './midi.ts'
import { installInk, selectInk, inkPlayhead, activeInk } from './inkEditor.ts'
import { installPalette } from './palette.ts'
import { inkPoints, inkBase, type InkKey } from './lanes.ts'
import { drawBind, putPoint, removePoint } from './bindEditor.ts'
import { neutralGesture } from './gesture.ts'
import { applyPatch } from './stress.ts'
import { create, curves, nextAttack, resize, swerve, validate, type Score, type Trick } from './score.ts'
import { demo } from './catalog.ts'
import { applyBacking } from './backing.ts'
import { reworkPair } from './rework.ts'
import { backwash } from './backwash.ts'
import { riptide } from './riptide.ts'
import { frontPair } from './landfall.ts'
import { breakwater } from './breakwater.ts'
import { crosscurrent } from './crosscurrent.ts'
import { undertongue } from './undertongue.ts'
import { mountChain } from './chainEditor.ts'
import type { Takebook } from './takebook.ts'
import type { Chain } from './chain.ts'
import { defaultVoice } from './voice.ts'
import { propose, solve } from './harmony.ts'
import { defaultRoutes, type Lane } from './mixer.ts'
import { encode, printRange, db, frame, ticks, type Render } from './engine.ts'
import { encodeWav } from './wav.ts'
import { experiment, trials, trims, type Trial, type Meter } from './trials.ts'
import { Player, type BufferView } from './player.ts'
import { arc, clamp, pad, wave, by, icon, showValue } from './design.ts'
import { chartValues, type Page, type UI, titles } from './panels.ts'
import { shell, dialog, type Favorite } from './views.ts'
declare const WORKER_SOURCE: string
const root = by('studio'),
  modal = document.createElement('dialog'),
  toast = document.createElement('div')
toast.id = 'toast'
document.body.append(modal, toast)
const ui: UI = {
  page: 'voice',
  scope: 'patch',
  i: 0,
  monitor: 'mix',
  range: 'scene',
  part: 0,
  blind: false,
  trial: '',
  compare: true,
  alt: false,
  character: false,
  pinned: ['contour', 'drive', 'grit'],
  dragMode: 'copy',
}
// Separate caches keep experiments in one launcher out of other takes.
const launchers = new Map<string, [string, () => Chain | Takebook]>([
  ['#riptide-121', ['zaagdaw-riptide-121:', () => reworkPair('Riptide', true)]],
  ['#backwash-121', ['zaagdaw-backwash-121:', () => reworkPair('Backwash', true)]],
  ['#riptide-12', ['zaagdaw-riptide-12:', () => reworkPair('Riptide')]],
  ['#backwash-12', ['zaagdaw-backwash-12:', () => reworkPair('Backwash')]],
  ['#backwash', ['zaagdaw-backwash-1:', backwash]],
  ['#riptide', ['zaagdaw-riptide-1:', riptide]],
  ['#breakwater-10', ['zaagdaw-breakwater-10:', frontPair]],
  ['#breakwater', ['zaagdaw-breakwater-1:', breakwater]],
  ['#crosscurrent', ['zaagdaw-crosscurrent-1:', crosscurrent]],
  ['#undertongue', ['zaagdaw-undertongue-2:', undertongue]],
])
const spotlight = launchers.get(location.hash)
const bundled = document.getElementById('localScore')?.textContent
const initial = bundled ? validate(JSON.parse(bundled)) : undefined
const store =
  spotlight?.[0] ?? (initial ? 'zaagdaw-local-' + initial.name + '-' + initial.revision + ':' : 'zaagdaw-1:')
let saveTimer = 0
function recover<T>(k: string, def: T): T {
  try {
    return JSON.parse(localStorage.getItem(store + k) || 'null') ?? def
  } catch {
    return def
  }
}
function cache(k: string, v: unknown) {
  try {
    localStorage.setItem(store + k, JSON.stringify(v))
    return true
  } catch {
    return false
  }
}
const pins = recover<unknown>('pinned', null)
if (Array.isArray(pins))
  ui.pinned = [...new Set(pins.filter((x): x is InkKey => typeof x === 'string' && isInkKey(x)))]
let noticeTimer = 0
function tell(msg: unknown) {
  ;(modal.open ? modal : document.body).append(toast)
  toast.textContent = msg instanceof Error ? msg.message : String(msg)
  toast.classList.add('visible')
  clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => toast.classList.remove('visible'), 3800)
}
let s = structuredClone(initial ?? create())
try {
  s = validate(recover('last', s))
} catch {
  tell('Started a fresh score because the cached project is incompatible')
}
let library: Favorite[] = recover('favorites', [])
const history: Score[] = [],
  future: Score[] = []
const player = new Player()
const workerUrl = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }))
const fresh = () => new Worker(workerUrl)
let worker = fresh(),
  pending = 0,
  serial = 0,
  renderTimer = 0,
  active = '',
  exportBusy = false
let r: Render | undefined,
  metrics: Meter | undefined,
  elapsed = 0,
  committed: Score | undefined
let a: { score: Score; r: Render; metrics: Meter } | undefined
let matchOrder: number[] = [],
  waitPlay = false,
  waitShot = false,
  oldRoute = 'upper'
let muted: Partial<Record<Lane, number>> = {}
function ready() {
  return !!(r && metrics && committed && !pending)
}
function clear(dialogOnly = false) {
  if (modal.open) modal.close()
  active = ''
  if (!dialogOnly) {
    waitPlay = waitShot = false
    player.pause(true)
  }
}
function paint() {
  if (s.voice.surge !== undefined && (ui.scope === 'patch' || ui.scope === 'hit')) ui.scope = 'resonance'
  ui.i = clamp(ui.i, 0, s.hits.length - 1)
  const scroll = document.querySelector('.timeline')?.scrollLeft || 0
  const bankScroll = document.querySelector('.stamp-list')?.scrollTop || 0
  const priorLanes = document.querySelector<HTMLElement>('.lane-browser')
  const laneScroll = priorLanes?.scrollTop ?? 0
  const previousKey = priorLanes?.querySelector('[aria-pressed="true"]')?.getAttribute('data-ink-lane')
  root.innerHTML = shell(s, ui, r, !!a, history.length, future.length)
  const list = document.querySelector<HTMLElement>('.lane-browser')
  if (list) {
    const active = list.querySelector<HTMLElement>('[aria-pressed="true"]')
    list.scrollTop = laneScroll
    if (active && previousKey !== active.dataset.inkLane) {
      const box = list.getBoundingClientRect(),
        cell = active.getBoundingClientRect()
      if (cell.top < box.top || cell.bottom > box.bottom)
        list.scrollTop += cell.top - box.top - (box.height - cell.height) / 2
    }
  }
  const paletteList = document.querySelector('.stamp-list')
  if (paletteList) paletteList.scrollTop = bankScroll
  if (initial)
    by<HTMLSelectElement>('preset').add(
      new Option(initial.name + ' · R' + initial.revision + ' original', 'restore-local'),
      1,
    )
  const timeline = document.querySelector('.timeline')
  if (timeline) timeline.scrollLeft = scroll
  by<HTMLInputElement>('volume').value = String(player.volume)
  document.querySelector('[data-do="loop"]')!.classList.toggle('on', player.loop)
  if (active) show(active)
  live.renderUI()
  visual()
  refresh()
}
function show(id: string) {
  active = id
  if (modal.contains(toast)) document.body.append(toast)
  modal.innerHTML = dialog(s, ui, id, library, metrics)
  if (!modal.open) modal.showModal()
}
modal.addEventListener('cancel', () => (active = ''))
modal.addEventListener('click', (e) => {
  if (e.target === modal) clear(true)
})
function refresh() {
  const status = by('status')
  if (!status) return
  status.textContent = live.writing
    ? 'Recording live automation'
    : live.dirty
      ? 'Live · finish to print'
      : exportBusy
        ? 'Printing stems…'
        : pending
          ? 'Rendering…'
          : player.queued
            ? 'Next bar'
            : elapsed + ' ms · Ready'
  const solo = by('solo')
  solo.hidden = ui.monitor === 'mix'
  solo.textContent = 'Solo · ' + (titles[ui.monitor] || ui.monitor) + ' ×'
  const meter = ui.alt && a ? a.metrics : metrics
  by('loud').textContent = live.enabled && !ui.alt ? 'LIVE' : meter ? meter.lufs.toFixed(1) + ' LUFS' : '— LUFS'
  const p = document.querySelector('[data-do="play"]')!
  p.innerHTML = icon(player.running ? 'Pause' : 'Play', 19)
  p.classList.toggle('playing', player.running)
  const text = ui.alt ? 'A' : 'B'
  for (const label of ['A', 'B'])
    document.querySelector('[data-do="' + label.toLowerCase() + '"]')?.classList.toggle('on', text === label)
  const gain = monitorTrim()
  by('astatus').textContent = a ? (ui.compare ? 'MATCHED' : 'COMMON') : 'CAPTURE A'
  by('astatus').title = a
    ? 'Mix playback trim ' + gain.toFixed(2) + ' dB. Exports use B at its original level.'
    : 'Store B in A for comparison'
}
player.onEnd = () => {
  if (live.dirty) live.finish(true, live.lastBeat)
  live.renderUI()
  refresh()
}
function renderNow(id: number) {
  if (id !== pending) return
  const submitted = structuredClone(s)
  const fail = (e: unknown) => {
    if (id !== pending) return
    pending = 0
    waitPlay = waitShot = false
    if (committed) {
      s = structuredClone(committed)
      paint()
    } else refresh()
    tell(e)
  }
  worker.onmessage = ({ data }) => {
    if (data.id !== pending) return
    if (data.error) return fail(data.error)
    pending = 0
    r = data.r
    metrics = data.metrics
    elapsed = data.elapsed
    committed = submitted
    if (!live.writing) monitor(!live.enabled)
    if (waitPlay) {
      waitPlay = false
      start()
    }
    if (waitShot) {
      waitShot = false
      shot()
    }
    visual()
    refresh()
    const label = document.querySelector('.engine .eyebrow')
    if (label && r) label.textContent = r.chords[ui.i >> 2].bassHz.toFixed(1) + ' HZ · LOW'
    clearTimeout(saveTimer)
    saveTimer = window.setTimeout(() => {
      if (!cache('last', committed)) tell('Browser storage is full. Save a JSON copy.')
    }, 260)
  }
  worker.onerror = (e) => fail(e.message || 'Render failed')
  worker.postMessage({ score: submitted, id })
}
function queue() {
  clearTimeout(renderTimer)
  if (pending) {
    worker.terminate()
    worker = fresh()
  }
  pending = ++serial
  renderTimer = window.setTimeout(() => renderNow(serial), 45)
  refresh()
}
function remember(prev: Score) {
  history.push(prev)
  if (history.length > 36) history.shift()
  future.length = 0
}
function apply(next: Score, prev: Score = s, reset = false) {
  if (live.dirty) live.finish(false)
  validate(next)
  remember(prev)
  if (reset) {
    motion.disarm()
    clear()
    ui.i = 0
    ui.range = 'scene'
    ui.monitor = 'mix'
    ui.scope = 'patch'
  }
  ui.alt = false
  s = next
  live.patch()
  paint()
  queue()
}
function edit(fn: (q: Score) => void) {
  if (live.dirty) live.finish(false)
  const x = structuredClone(s)
  fn(x)
  x.revision++
  apply(x)
}
function undo(forward = false) {
  if (live.dirty) live.finish(false)
  const from = forward ? future : history,
    to = forward ? history : future,
    next = from.pop()
  if (!next) return
  to.push(s)
  s = next
  live.patch()
  ui.alt = false
  ui.monitor = 'mix'
  clear(true)
  paint()
  queue()
}
function choose(i: number) {
  ui.i = clamp(i, 0, s.hits.length - 1)
  paint()
  if (ui.range !== 'scene') monitor()
}
// Selecting beats edits in place. Only explicit navigation and row operations move the viewport.
function locateBeat(showSequence = false) {
  const el = document.querySelector<HTMLElement>('.step.selected')
  if (!el) return
  const row = el.closest('.track-row') || el
  if (showSequence) el.closest('.track-grid')?.scrollIntoView({ block: 'start' })
  if (!showSequence || row.getBoundingClientRect().bottom > innerHeight) {
    row.scrollIntoView({ block: showSequence ? 'center' : 'nearest', inline: 'nearest' })
  }
  const timeline = el.closest('.timeline')
  if (timeline) {
    const box = timeline.getBoundingClientRect(),
      cell = el.getBoundingClientRect()
    if (
      cell.left < box.left + (row.querySelector('.track-head')?.getBoundingClientRect().width ?? 0) ||
      cell.right > box.right
    )
      timeline.scrollLeft += cell.left - box.left - box.width / 2
  }
}
function pointCurve() {
  const line = by('trace')
  if (!line) return
  const val = chartValues(s, ui),
    ym = val.map((x) => 150 * (1 - x))
  let d = 'M0 ' + ym[0]
  for (let i = 1; i < 4; i++)
    d +=
      ' C' +
      (200 * i - 133) +
      ' ' +
      ym[i - 1] +
      ' ' +
      (200 * i - 67) +
      ' ' +
      ym[i] +
      ' ' +
      200 * i +
      ' ' +
      ym[i]
  line.setAttribute('d', d)
  if (ui.scope === 'pitch') {
    const readout = by('pitchReadout')
    if (readout)
      readout.textContent =
        val
          .map((y) => {
            const st = Math.round(y * 14) - 7
            return (st > 0 ? '+' : '') + st
          })
          .join('  /  ') + ' st'
  }
  document.querySelectorAll<HTMLButtonElement>('[data-point]').forEach((p, i) => {
    p.style.top = 100 * (1 - val[i]) + '%'
    if (ui.scope === 'pitch') {
      const st = Math.round(val[i] * 14) - 7
      p.title = 'Point ' + (i + 1) + ' · ' + st + ' semitones · drag or use arrow keys'
      p.setAttribute('aria-label', 'Pitch point ' + (i + 1) + ', ' + st + ' semitones')
    } else p.setAttribute('aria-valuenow', String(Math.round(val[i] * 100)))
  })
}
function interval(i: number, score: Score) {
  return [frame(i * ticks, score.sr, score.bpm), frame((i + 1) * ticks, score.sr, score.bpm)]
}
function displayed() {
  return ui.alt && a ? a.r : r
}
function visual() {
  pointCurve()
  const data = displayed(),
    sc = ui.alt && a ? a.score : committed
  if (!sc || !data) return
  const w = (id: string, x: Float32Array, col: string, mini = true, gain = 1) => {
    const can = by<HTMLCanvasElement>(id)
    if (can) wave(can, x, col, mini, gain)
  }
  w('overviewWave', data.out, '#8b9fb8', true, 1.05)
  document.querySelectorAll<HTMLElement>('[data-event]').forEach((el) => {
    const i = Number(el.dataset.event)
    const [lo, hi] = interval(i, sc)
    const alt = ['rest', 'reply', 'hollow', 'upper', 'front', 'drag'].includes(s.hits[i].action)
    w('hit-' + i, data.out.subarray(lo, hi), i === ui.i ? '#102132' : alt ? '#8eaefc' : '#65edca', true, 1.17)
  })
  for (const [name, x] of Object.entries(data.stems)) w('stem-' + name, x, '#75d4b8', true, 1.65)
  const [lo, hi] = interval(ui.i % sc.hits.length, sc)
  w('wave', data.stems.upper.subarray(lo, hi), '#65edca', false, 1.39)
  // Match the envelope clock including a shifted strike, a shortened hit or a held beat.
  const playhead = by('inkPlayhead')
  if (playhead && ui.i < sc.hits.length) {
    const samples = (sc.sr * 60) / sc.bpm
    const first = Math.round(Number(playhead.dataset.start) * samples)
    const count = Math.max(1, Math.round(Number(playhead.dataset.span) * samples))
    const mix = data.out
    const origin = (first + mix.length) % mix.length
    const part = mix.subarray(origin, origin + count)
    if (part.length === count) w('beatWave', part, '#82b7dc', false, 0.92)
    else {
      const wrapped = new Float32Array(count)
      wrapped.set(part)
      wrapped.set(mix.subarray(0, count - part.length), part.length)
      w('beatWave', wrapped, '#82b7dc', false, 0.92)
    }
  }
  if (by('ms'))
    by('ms').textContent =
      (ui.scope === 'hit' || ui.scope === 'patch') && s.voice.curveMs
        ? 'CURVE ' + s.voice.curveMs + ' MS'
        : Math.round(((hi - lo) * 1000) / sc.sr) + ' MS'
}
function tap(render: Render) {
  const m = ui.monitor
  if (m === 'pre') return render.pre
  if (m.startsWith('diff')) return render.removed[+m.slice(4)] || render.out
  if (m.startsWith('key')) return render.detectors[+m.slice(3)] || render.out
  return render.stems[m as Lane] || render.out
}
function monitorTrim() {
  return a && metrics && ui.monitor === 'mix' ? trims([a.metrics, metrics], ui.compare)[ui.alt ? 0 : 1] : 0
}
function view(): BufferView | undefined {
  const data = displayed(),
    sc = ui.alt && a ? a.score : committed
  if (!data || !sc) return
  const instrument = live.enabled && !ui.alt && ui.monitor === 'mix' && !ui.blind
  const x = instrument ? live.backing(sc, data) : tap(data),
    i = ui.i % sc.hits.length
  const size = ui.range === 'scene' ? sc.hits.length : ui.range === 'block' ? 16 : ui.range === 'bar' ? 4 : 1
  const startBeat = i - (i % size)
  const stop = Math.min(sc.hits.length, startBeat + size)
  const adjust = monitorTrim()
  return {
    x,
    instrument,
    sr: data.sr,
    bpm: sc.bpm,
    gain: db(adjust),
    start: frame(startBeat * ticks, sc.sr, sc.bpm),
    end: frame(stop * ticks, sc.sr, sc.bpm),
  }
}
function start() {
  waitPlay = waitShot = false
  const v = view()
  if (!v) {
    player.unlock()
    waitPlay = true
    return
  }
  player.play(v)
  live.renderUI()
  refresh()
}
function monitor(bar = false) {
  const v = view()
  if (v) player.change(v, bar)
  refresh()
}
function shot() {
  waitPlay = waitShot = false
  player.unlock()
  if (!ui.alt && pending) {
    waitShot = true
    return
  }
  const v = view(),
    sc = ui.alt && a ? a.score : committed
  if (v && sc) {
    const [start, end] = interval(ui.i % sc.hits.length, sc)
    // Cue the selected beat in context without stopping loop playback.
    if (player.running) player.play(v, start)
    else player.one((v.instrument ? displayed()!.out : v.x).slice(start, end), v.sr, v.gain)
    refresh()
  }
}
function capture() {
  if (!r || !metrics || !committed || pending) {
    tell('Wait for this render to finish')
    return
  }
  a = { score: structuredClone(committed), r, metrics }
  ui.alt = false
  monitor()
  paint()
  tell('A stored · edit B to compare')
}
function setAB(alt: boolean) {
  if (alt && !a) {
    capture()
    if (!a) return
  }
  ui.alt = alt
  monitor()
  visual()
  refresh()
}
function download(data: Uint8Array | string, name: string, type: string) {
  // Large chain archives arrive in a transferred worker buffer.
  const href = URL.createObjectURL(
    new Blob([typeof data === 'string' ? data : (data as Uint8Array<ArrayBuffer>)], { type }),
  )
  const l = document.createElement('a')
  l.href = href
  l.download = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
  l.click()
  setTimeout(() => URL.revokeObjectURL(href), 30000)
}
function printAudio(which: string) {
  if (!ready() || !r) throw Error('Wait for rendering to finish')
  const extra = by<HTMLInputElement>('extra').checked
  const name = s.name + ' - R' + s.revision
  if (which === 'zip') {
    if (exportBusy) return
    const w = fresh()
    exportBusy = true
    refresh()
    const close = () => {
      exportBusy = false
      w.terminate()
      refresh()
    }
    w.onmessage = ({ data }) => {
      close()
      if (data.error) return tell(data.error)
      download(data.bytes, name + ' - Stems.zip', 'application/zip')
    }
    w.onerror = (e) => {
      close()
      tell(e.message)
    }
    w.postMessage({ id: serial, zip: true, score: s, extra })
  } else {
    const [from, to] = interval(ui.i, s)
    const data = which === 'hitWav' ? r.out.slice(from, to) : printRange(r.out, s, extra)
    const title = name + (which === 'hitWav' ? ' - Hit ' + pad(ui.i + 1) : extra ? ' - With return' : ' - Mix')
    download(
      encodeWav(data, s.sr, {
        title,
        artist: 'ZAAGDAW',
        album: s.name,
        track: 1,
        preset: s.version + '/' + s.voice.color,
      }),
      title + '.wav',
      'audio/wav',
    )
  }
  clear(true)
}
const openFile = (sample = false) => {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = sample ? 'audio/*' : '.json'
  input.onchange = async () => {
    const f = input.files?.[0]
    if (!f) return
    try {
      if (!sample) {
        if (f.size > 64e6) throw Error('Expected a project under 64 MB')
        const file = JSON.parse(await f.text())
        if (file?.version === 'zaagdaw/chain-1' || file?.version === 'zaagdaw/takes-1')
          return arrange.open(file)
        const project = validate(file)
        ui.trial = ''
        ui.blind = false
        apply(project, s, true)
        tell('Opened ' + project.name)
      } else {
        if (f.size > 15e6) throw Error('Choose an audio file under 15 MB')
        const ctx = new OfflineAudioContext(1, 1, s.sr)
        const audio = await ctx.decodeAudioData(await f.arrayBuffer())
        if (audio.duration > 5) throw Error('Select a one-shot up to five seconds long')
        const pcm = new Float32Array(audio.length)
        for (let c = 0; c < audio.numberOfChannels; c++) {
          const lane = audio.getChannelData(c)
          for (let i = 0; i < pcm.length; i++) pcm[i] += lane[i] / audio.numberOfChannels
        }
        const clip = encode(pcm, s.sr, f.name)
        clear(true)
        edit((q) => {
          q.clip = clip
          q.hits[ui.i].source = 'sample'
          q.hits[ui.i].action = 'plain'
        })
      }
    } catch (e) {
      tell(e)
    }
  }
  input.click()
}
let runningLanes: HTMLElement[] = []
let cydPhase = 0,
  cydLevel = 0
let frameCounter = 0,
  last = -1
function tick() {
  requestAnimationFrame(tick)
  if (!by('position')) return
  const pos = player.position
  const v = ui.alt && a ? a.score : committed
  if (!v) return
  const place = Math.min(v.hits.length - 1e-7, (((pos + 0.5) / v.sr) * v.bpm) / 60)
  live.tick()
  midi.tick(live.enabled && !ui.alt ? s : v, place, player.running, player.queued)
  const beat = Math.floor(place)
  cydPhase = Math.floor((place - beat) * 256)
  if (last !== beat || frameCounter % 16 === 0) {
    document
      .querySelectorAll<HTMLElement>('[data-event]')
      .forEach((b) => b.classList.toggle('playing', Number(b.dataset.event) === beat && player.running))
    last = beat
    refresh()
  }
  by('position').textContent =
    pad(1 + Math.floor(place / 4)) + '.' + (1 + (beat % 4)) + '.' + pad(Math.floor((place - beat) * 96))
  by('playline').style.left = clamp(place / v.hits.length) * 100 + '%'
  inkPlayhead(player.running ? place : -1)
  // Update only the visible beat's lane cursors. Re-query after a panel repaint.
  if (!player.running || !runningLanes[0]?.isConnected || Number(runningLanes[0].dataset.motionAt) !== beat) {
    for (const lane of runningLanes) lane.classList.remove('tracing')
    runningLanes = player.running
      ? Array.from(document.querySelectorAll<HTMLElement>('[data-motion-at="' + beat + '"]'))
      : []
    for (const lane of runningLanes) lane.classList.add('tracing')
  }
  for (const lane of runningLanes) lane.style.setProperty('--at', (100 * (place - beat)).toFixed(2) + '%')
  const playingBlock = player.running ? Math.floor(beat / 16) : -1
  if (frameCounter % 6 === 0)
    document
      .querySelectorAll<HTMLElement>('[data-block]')
      .forEach((el) => el.classList.toggle('is-playing', Number(el.dataset.block) === playingBlock))
  const binding = by('bindPlayhead')
  if (binding) {
    binding.hidden = !player.running
    binding.style.left = clamp(place / v.hits.length) * 100 + '%'
  }
  const needle = by('needle')
  if (needle) {
    needle.hidden = beat !== ui.i || !player.running
    needle.style.left = (place - beat) * 100 + '%'
  }
  if (frameCounter++ % 2) return
  const buffer = displayed(),
    el = by<HTMLCanvasElement>('meter'),
    c = el.getContext('2d')!
  const x = buffer && tap(buffer)
  let max = live.peak
  if (x && player.running && !live.enabled)
    for (let k = Math.floor(pos); k < Math.min(pos + 1600, x.length); k += 2)
      max = Math.max(max, Math.abs(x[k]))
  cydLevel = Math.round(255 * clamp(max))
  el.width = 232
  el.height = 12
  for (let j = 0; j < 29; j++) {
    c.fillStyle = j < (1 + Math.log10(max) / 2.4) * 29 ? (j > 25 ? '#ff793f' : '#83d8b8') : '#353a3a'
    c.fillRect(j * 8, 0, 6, 12)
  }
}
function randomSeed() {
  return Math.floor(Math.random() * 4294967295)
}
function setPath(q: Score, path: string, val: string | number) {
  const keys = path.split('.'),
    key = keys.pop()!
  // Only static controls emitted by this UI can address the typed project.
  let record: Record<string, unknown> = q as unknown as Record<string, unknown>
  for (const part of keys) {
    if (!Object.hasOwn(record, part)) throw Error('Unsupported control')
    record = record[part] as Record<string, unknown>
  }
  if (path === 'voice.low') {
    record[key] = String(val)
    return
  }
  if (path === 'support.air') {
    record[key] = val === 'air' || val === 'beat'
    if (val === 'beat') q.support.onBeat = true
    else delete q.support.onBeat
    return
  }
  if (path === 'voice.punch' || path === 'voice.space' || path === 'voice.weave') {
    record[key] = Number(val)
    return
  }
  if (!Object.hasOwn(record, key)) throw Error('Unsupported control')
  record[key] = typeof record[key] === 'number' ? Number(val) : val
  if (key === 'action') q.hits[ui.i].curve = null
}
function shuffle(n: number) {
  const a = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
function command(cmd: string) {
  const [op, arg, b] = cmd.split(':'),
    i = ui.i,
    idx = Number(arg),
    bar = i >> 2
  const local = (fn: (q: Score['hits'][number]) => void) => edit((q) => fn(q.hits[i]))
  const refreshMonitor = () => {
    paint()
    monitor()
  }
  if (
    ['livePanic', 'stop', 'a', 'capture', 'chain', 'open', 'cyd', 'save', 'export', 'undo', 'redo'].includes(
      op,
    ) ||
    (op === 'live' && live.active)
  )
    motion.disarm()
  if (op.startsWith('live') || op === 'octave') return live.command(op, idx)
  if (
    live.dirty &&
    [
      'save',
      'writeScore',
      'export',
      'favorite',
      'library',
      'open',
      'capture',
      'a',
      'b',
      'solo',
      'chain',
      'sample',
      'range',
      'bar',
      'restart',
      'shot',
    ].includes(op)
  )
    live.finish()
  if (live.active && ['a', 'capture', 'chain', 'open'].includes(op)) live.disable()
  switch (op) {
    case 'motion':
      motion.open()
      live.renderUI()
      break
    case 'cyd':
      cyd.open()
      live.renderUI()
      break
    case 'play':
      if (player.running) {
        if (live.dirty) live.finish()
        player.pause()
        live.renderUI()
        refresh()
      } else start()
      break
    case 'restart':
      player.seek(view()?.start || 0)
      break
    case 'stop':
      if (live.dirty) live.finish()
      midi.resetKeys()
      live.mute()
      waitPlay = waitShot = false
      player.pause(true)
      live.renderUI()
      refresh()
      break
    case 'loop':
      player.loop = !player.loop
      document.querySelector('[data-do="loop"]')!.classList.toggle('on', player.loop)
      monitor()
      break
    case 'stepBy':
      choose(i + idx)
      break
    case 'locate':
    case 'locateSelection':
      locateBeat(true)
      break
    case 'jump':
    case 'editBeat': {
      if (arg !== 'stamp-palette' && ui.page !== 'drive' && ui.page !== 'voice') {
        ui.page = 'voice'
        paint()
      }
      document.querySelector(op === 'editBeat' ? '.draw-desk' : '.' + arg)?.scrollIntoView({ block: 'start' })
      break
    }
    case 'midi':
      midi.open()
      break
    case 'pinDrawn':
      ui.pinned = [...new Set([...ui.pinned, ...Object.keys(s.hits[ui.i].lanes ?? {}).filter(isInkKey)])]
      cache('pinned', ui.pinned)
      paint()
      break
    case 'keepLane':
    case 'pinLane': {
      if (!isInkKey(arg)) return
      const unpin = ui.pinned.includes(arg)
      ui.pinned = unpin ? ui.pinned.filter((key) => key !== arg) : [...ui.pinned, arg]
      cache('pinned', ui.pinned)
      if (
        !unpin ||
        (op === 'pinLane' &&
          ui.pinned.length &&
          (ui.page === 'drive' || ui.page === 'voice') &&
          activeInk(ui.page) === arg)
      ) {
        const next = unpin ? ui.pinned[0] : arg
        ui.page = inkPage(next)
        selectInk(next)
      }
      paint()
      break
    }
    case 'showLane':
    case 'editLane':
      if (modal.open) clear(true)
      ui.page = inkPage(arg as InkKey)
      selectInk(arg as InkKey)
      paint()
      if (op === 'editLane') document.querySelector('.ink-editor')?.scrollIntoView({ block: 'nearest' })
      break
    case 'linkContour':
      local((h) => {
        h.curve = null
      })
      break
    case 'moveMode':
      ui.dragMode = arg as DragMode
      paint()
      break
    case 'extend':
    case 'extendRow':
      edit((q) => {
        editBlock(q, ui.i, 'add')
        ui.i = idx
      })
      locateBeat()
      break
    case 'block':
      edit((q) => {
        ui.i = editBlock(q, b == null ? ui.i : Number(b) * 16, arg as 'add' | 'duplicate' | 'remove')
      })
      locateBeat()
      break
    case 'tab':
      if (ui.blind && arg !== 'lab') {
        ui.blind = false
        ui.part = matchOrder[ui.part] ?? 0
      }
      ui.page = arg as Page
      paint()
      if (window.innerWidth <= 740 && arg === 'drive')
        document.querySelector('.rack-drive')?.scrollIntoView({ block: 'start' })
      else window.scrollTo(0, 0)
      break
    case 'motionBeat':
      if (b && isInkKey(b)) {
        ui.page = inkPage(b)
        selectInk(b)
      }
      choose(idx)
      break
    case 'event':
      choose(idx)
      break
    case 'bar': {
      choose(idx * 4)
      const score = ui.alt && a ? a.score : committed
      if (score) player.seek(frame(((idx * 4) % score.hits.length) * ticks, score.sr, score.bpm))
      break
    }
    case 'row':
      choose(idx * 16)
      break
    case 'range':
      ui.range = arg as UI['range']
      refreshMonitor()
      break
    case 'shot':
      shot()
      break
    case 'capture':
      capture()
      break
    case 'a':
    case 'b':
      setAB(op === 'a')
      break
    case 'match':
      ui.compare = !ui.compare
      refreshMonitor()
      break
    case 'chain':
      arrange.open()
      break
    case 'open':
      openFile()
      break
    case 'sample':
      openFile(true)
      break
    case 'removeSample':
      edit((q) => {
        q.clip = null
        for (const h of q.hits) if (h.source === 'sample') h.source = 'patch'
      })
      break
    case 'undo':
    case 'redo':
      undo(op === 'redo')
      break
    case 'close':
      clear(true)
      break
    case 'details':
    case 'export':
    case 'favorite':
    case 'library':
    case 'hitEdit':
    case 'save':
    case 'help':
    case 'tune':
      show(op)
      break
    case 'writeScore':
    case 'keep': {
      const x = structuredClone(s)
      x.name = by<HTMLInputElement>('name').value.trim() || s.name
      if (x.name !== s.name) x.revision++
      validate(x)
      if (op === 'keep') {
        const fav = {
          score: x,
          note: by<HTMLTextAreaElement>('feedback').value.trim(),
          when: new Date().toLocaleString(),
        }
        if (!cache('favorites', [fav, ...library]))
          throw Error('No room for this favourite. Save the JSON instead.')
        library.unshift(fav)
        tell('Version saved in this browser')
      } else download(JSON.stringify(x, null, 2), x.name + '.zaag.json', 'application/json')
      clear(true)
      if (x.name !== s.name) apply(x)
      break
    }
    case 'recall':
      ui.blind = false
      ui.trial = ''
      apply(structuredClone(library[idx].score), s, true)
      break
    case 'forget':
      library.splice(idx, 1)
      cache('favorites', library)
      show('library')
      break
    case 'midiFile':
      download(midiFile(s), s.name + ' - R' + s.revision + '.mid', 'audio/midi')
      clear(true)
      break
    case 'stemWav': {
      if (!ready() || !r) throw Error('Wait for rendering to finish')
      const lane = arg as Lane
      const title = s.name + ' - R' + s.revision + ' - ' + titles[lane]
      download(
        encodeWav(r.stems[lane], s.sr, {
          title,
          artist: 'ZAAGDAW',
          album: s.name,
          track: Object.keys(titles).indexOf(lane) + 1,
          preset: s.voice.color,
        }),
        title + '.wav',
        'audio/wav',
      )
      break
    }
    case 'wav':
    case 'hitWav':
    case 'zip':
      printAudio(op)
      break
    case 'flatBind':
      edit((q) => {
        delete q.bind
      })
      break
    case 'dropNode':
      edit((q) => removePoint(q, i))
      break
    case 'addNode':
      edit((q) => putPoint(q, i, q.voice.bind))
      break
    case 'flatPitch':
      edit((q) => {
        const g = q.hits[ui.i].gesture
        if (g) delete g.pitch
      })
      break
    case 'clearGesture':
      edit((q) => (q.hits[ui.i].gesture = null))
      break
    case 'pinNext':
      edit((q) => {
        const h = q.hits[nextAttack(q, ui.i)]
        if (h) h.pinAttack = !h.pinAttack
      })
      break
    case 'scope':
      ui.scope = arg === 'gesture' ? 'resonance' : (arg as UI['scope'])
      paint()
      break
    case 'curve':
      edit((q) => assignCurve(q, curves[arg].slice()))
      break
    case 'continuous':
      edit((q) => {
        if (q.voice.surge === undefined) q.voice.surge = 0.8
        else delete q.voice.surge
      })
      break
    case 'character':
      ui.character = !ui.character
      paint()
      break
    case 'color':
      if (s.voice.surge !== undefined) {
        edit((q) => (q.voice.color = arg as Score['voice']['color']))
        break
      }
    // A conventional colour switch loads the complete kick patch.
    case 'resetVoice':
      edit((q) => (q.voice = defaultVoice(op === 'color' ? (arg as Score['voice']['color']) : s.voice.color)))
      break
    case 'set':
      edit((q) => setPath(q, arg, b))
      break
    case 'bypass':
      if (s.voice.routing !== 'dry') oldRoute = s.voice.routing
      edit(
        (q) => (q.voice.routing = q.voice.routing === 'dry' ? (oldRoute as Score['voice']['routing']) : 'dry'),
      )
      break
    case 'chordLock':
      edit((q) => {
        const r = q.harmony.regions[bar]
        r.locked = !r.locked
      })
      break
    case 'pin':
      edit((q) => {
        const r = q.harmony.regions[bar]
        r.pin = r.pin ? null : solve(q.harmony)[bar].midi.slice()
      })
      break
    case 'propose':
      edit((q) => {
        q.harmony = propose(q.harmony, randomSeed())
      })
      break
    case 'markReply':
      local((h) => {
        h.action = 'reply'
      })
      break
    case 'degree':
      edit((q) => (q.support.motif[idx] = +b))
      break
    case 'solo':
      ui.monitor = ui.monitor === arg ? 'mix' : arg
      refreshMonitor()
      break
    case 'mute': {
      const k = arg as Lane
      if (s.levels[k]) muted[k] = s.levels[k]
      edit((q) => (q.levels[k] = s.levels[k] ? 0 : muted[k] || 1))
      break
    }
    case 'resetMix':
      edit((q) => {
        for (const k in q.levels) q.levels[k as Lane] = 1
      })
      break
    case 'safety':
      edit((q) => (q.safety = !q.safety))
      break
    case 'allRoutes':
      edit((q) => {
        const enable = !q.routes.some((r) => r.enabled)
        q.routes.forEach((x) => (x.enabled = enable))
      })
      break
    case 'enable':
      edit((q) => (q.routes[idx].enabled = !q.routes[idx].enabled))
      break
    case 'addRoute':
      if (s.routes.length >= 8) throw Error('Up to eight routes')
      edit((q) => q.routes.push({ ...defaultRoutes()[0], enabled: false }))
      break
    case 'removeRoute':
      if (s.routes.length <= 1) throw Error('Disable the last row to bypass the matrix')
      ui.monitor = 'mix'
      edit((q) => q.routes.splice(idx, 1))
      break
    case 'window':
      edit((q) => Object.assign(q.fill, { from: bar * 4, to: bar * 4 + 3, land: bar * 4 + 4 }))
      break
    case 'trick':
    case 'reroll':
      edit((q) => {
        if (arg === 'position' || arg === 'surprise') q.fill.positionSeed = randomSeed()
        if (arg === 'content' || arg === 'surprise') q.fill.contentSeed = randomSeed()
        swerve(q, op === 'trick' ? (arg as Trick) : 'surprise')
      })
      break
    case 'lockHit':
      local((h) => (h.locked = !h.locked))
      break
    case 'attack':
      local((h) => (h.attack = !h.attack))
      break
    case 'unlink':
      local((h) => (h.curve = null))
      break
    case 'duplicate': {
      const next = (i + 1) % s.hits.length
      if (s.hits[next].locked) throw Error('Next hit is pinned')
      edit((q) => {
        q.hits[next] = { ...structuredClone(q.hits[i]), id: 'h' + next, locked: false }
      })
      break
    }
    case 'blind':
      if (!ui.trial) throw Error('Choose a comparison first')
      ui.blind = !ui.blind
      if (ui.blind) {
        ui.range = 'scene'
        ui.monitor = 'mix'
        a = undefined
        matchOrder = shuffle(trials[ui.trial as Trial].length)
        command('stimulus:0')
      } else {
        ui.part = matchOrder[ui.part] ?? 0
        paint()
        tell('Take order · ' + matchOrder.map((n) => trials[ui.trial as Trial][n]).join(' / '))
      }
      break
    case 'trial':
      ui.trial = arg
      ui.blind = false
      ui.compare = ['vowel', 'drive', 'pace', 'harmony', 'revision'].includes(arg)
      ui.monitor = 'mix'
      ui.i = 0
      ui.range = 'scene'
      a = undefined
      command('stimulus:0:' + b)
      break
    case 'stimulus': {
      if (ui.part === 0 && idx !== 0 && !a) {
        if (!ready()) throw Error('Wait for the starting take to finish rendering')
        capture()
      }
      const color = b === 'zaag' || b === 'krach' ? b : s.voice.color
      const test = experiment(ui.trial as Trial, ui.blind ? matchOrder[idx] : idx, color)
      ui.part = idx
      apply(test)
      break
    }
  }
}
function assignCurve(q: Score, line: number[]) {
  if (ui.scope === 'patch') {
    q.voice.curve = line
  } else if (ui.scope !== 'hit') {
    const h = q.hits[ui.i]
    h.gesture ??= neutralGesture()
    h.gesture[ui.scope] = ui.scope === 'pitch' ? line.map((y) => Math.round(y * 14) - 7) : line
  } else {
    const h = q.hits[ui.i]
    if (['rest', 'hold', 'plain', 'open', 'close'].includes(h.action)) h.action = 'turn'
    if (h.source === 'sample') h.source = 'patch'
    h.curve = line
  }
}
function run(fn: () => void) {
  try {
    fn()
  } catch (e) {
    paint()
    tell(e)
  }
}
function precision(output: HTMLOutputElement) {
  const slider = output.closest('.param,.knob')?.querySelector<HTMLInputElement>('input[type=range][data-key]')
  if (!slider) return
  const input = document.createElement('input')
  const mult = slider.dataset.unit === '%' ? 100 : 1
  input.type = 'number'
  input.className = 'precise'
  input.setAttribute('aria-label', 'Exact ' + slider.getAttribute('aria-label'))
  input.min = String(+slider.min * mult)
  input.max = String(+slider.max * mult)
  input.step = 'any'
  input.value = String(+(+slider.value * mult).toFixed(5))
  input.title = input.min + ' – ' + input.max + (mult === 100 ? ' %' : '') + ' · Enter to apply, Esc to cancel'
  const original = output.innerHTML
  output.replaceChildren(input)
  let done = false
  function finish(save: boolean) {
    if (done) return
    done = true
    const v = input.valueAsNumber / mult
    output.innerHTML = original
    if (!save || !Number.isFinite(v) || v === +slider!.value) return
    slider!.value = String(clamp(v, +slider!.min, +slider!.max))
    slider!.dispatchEvent(new Event('change', { bubbles: true }))
  }
  input.onclick = (e) => {
    e.stopPropagation()
    e.preventDefault()
  }
  input.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault()
      finish(e.key === 'Enter')
    }
  }
  input.onblur = () => finish(true)
  input.focus()
  input.select()
}
// Selection repaints the grid. Browsers cannot dispatch a native double
// click to a removed button, so track successive clicks by stable beat.
let lastClick = { i: -1, time: 0 }
document.addEventListener('click', (e) => {
  const output = (e.target as Element).closest<HTMLOutputElement>('.param output,.knob output')
  if (output) {
    e.preventDefault()
    precision(output)
    return
  }
  const el = (e.target as Element).closest<HTMLElement>('[data-do]')
  const step = el?.dataset.event
  const again = step !== undefined && +step === lastClick.i && e.timeStamp - lastClick.time <= 430
  lastClick = { i: step !== undefined && !again ? +step : -1, time: e.timeStamp }
  if (el) run(() => command(el.dataset.do!))
  if (again) shot()
  if ((e.target as HTMLElement).closest('#overview')) {
    const el = by('overview'),
      rect = el.getBoundingClientRect(),
      fraction = clamp((e.clientX - rect.left) / rect.width, 0, 0.99999)
    choose(Math.floor(fraction * s.hits.length))
    player.seek(Math.floor(fraction * (displayed()?.out.length || 0)))
  }
})
document.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement
  run(() => {
    if (el.id === 'liveStyle') return
    if (el.id === 'pinLane') return command('pinLane:' + el.value)
    if (el.id === 'inkPick' || el.id === 'trackLane') return command('showLane:' + el.value)
    if (el.id === 'bars') edit((q) => resize(q, +el.value))
    if (el.id === 'patch05' && el.value) {
      const name = el.value
      ui.scope = 'resonance'
      edit((q) => applyPatch(q, name, ui.i))
      tell(name + ' · Shared voice and gesture on beat ' + pad(ui.i + 1))
      return
    }
    if (el.id === 'preset' && el.value) {
      ui.blind = false
      ui.trial = ''
      ui.page = 'voice'
      apply(el.value === 'restore-local' && initial ? structuredClone(initial) : demo(el.value), s, true)
    }
    if (el.id === 'backing' && el.value) {
      const name = el.value
      ui.monitor = 'mix'
      edit((q) => applyBacking(q, name))
      tell(name + ' · Backing levels and sidechains updated')
    }
    const path = el.dataset.key
    const key = path && controlKey(path, live.writing)
    if (key === 'pulseRatio' && live.active && el.type === 'select-one') {
      live.control(key, (+el.value - 0.5) / 2.5, 'mouse')
      live.release(key)
      return
    }
    if (key && live.active && el.type === 'range') {
      if (!sliding.delete(el)) live.control(key, (+el.value - +el.min) / (+el.max - +el.min), 'mouse')
      live.release(key)
      return
    }
    if (path === 'node') return edit((q) => putPoint(q, ui.i, +el.value))
    if (path) {
      if (path.endsWith('.source') && el.value === 'sample' && !s.clip) {
        paint()
        openFile(true)
        return
      }
      edit((q) => setPath(q, path, el.value))
    }
  })
})
function liveInput(el: HTMLInputElement) {
  const x = Number(el.value),
    fraction = (x - +el.min) / (+el.max - +el.min)
  const parent = el.closest('.param,.knob')
  if (el.id === 'volume') player.level(x)
  if (!parent) return
  parent.querySelector('output')!.innerHTML = showValue(x, el.dataset.unit!)
  el.style.setProperty('--x', 100 * fraction + '%')
  const dial = parent.querySelector<HTMLElement>('.dial')
  if (dial) {
    dial.style.setProperty('--rot', -135 + 270 * fraction + 'deg')
    dial.querySelector('.lit')!.setAttribute('d', arc(fraction))
  }
}
const sliding = new WeakSet<HTMLInputElement>()
document.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement
  if (el.type === 'range') {
    liveInput(el)
    const key = controlKey(el.dataset.key ?? '', live.writing)
    if (key && live.active) {
      sliding.add(el)
      live.control(key, (+el.value - +el.min) / (+el.max - +el.min), 'mouse')
    }
  }
})
let clipboard: { hit: Score['hits'][number]; clip: Score['clip'] } | undefined
let drag: { from: number; block: boolean; key?: InkKey } | undefined
let over: HTMLElement | null = null
function clearDrag() {
  if (over) delete over.dataset.drop
  over = null
  drag = undefined
}
function dragTarget(e: DragEvent) {
  if (!drag) return
  const el = (e.target as HTMLElement).closest<HTMLElement>(
    drag.block ? '[data-block],[data-next-row]' : drag.key ? '[data-event]' : '[data-event],[data-next-beat]',
  )
  if (over && over !== el) delete over.dataset.drop
  over = el
  if (!el) return
  const to = drag.block
    ? el.dataset.block == null
      ? Number(el.dataset.nextRow)
      : Number(el.dataset.block) * 16
    : Number(el.dataset.event ?? el.dataset.nextBeat)
  const mode =
    (drag.key && !s.hits[drag.from].lanes?.[drag.key]) || e.altKey || e.ctrlKey
      ? 'copy'
      : e.shiftKey
        ? 'overwrite'
        : ui.dragMode
  el.dataset.drop = s.hits.slice(to, to + (drag.block ? 16 : 1)).some((h) => h.locked) ? 'locked' : mode
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = mode === 'copy' ? 'copy' : 'move'
  return { to, mode }
}
root.ondragstart = (e) => {
  clearDrag()
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-event],[data-block],[data-ink-lane]')
  if (!b || !e.dataTransfer) return
  const block = b.dataset.block !== undefined
  const key = b.dataset.inkLane as InkKey | undefined
  drag = { from: key ? ui.i : block ? 16 * Number(b.dataset.block) : Number(b.dataset.event), block, key }
  e.dataTransfer.effectAllowed = 'copyMove'
  e.dataTransfer.setData('application/x-zaag-step', String(drag.from))
}
root.ondragover = (e) => {
  dragTarget(e)
}
document.addEventListener('dragend', clearDrag)
root.ondrop = (e) => {
  const dest = dragTarget(e)
  const src = drag
  clearDrag()
  if (!dest || !src || dest.to === src.from) return
  run(() =>
    edit((q) => {
      if (dest.to >= q.hits.length) editBlock(q, ui.i, 'add')
      if (src.key) {
        transferLane(q, src.from, dest.to, src.key, dest.mode)
        ui.page = inkPage(src.key)
        selectInk(src.key)
      } else transfer(q, src.from, dest.to, dest.mode, src.block)
      ui.i = dest.to
    }),
  )
}
document.addEventListener('contextmenu', (e) => {
  const cell = (e.target as Element).closest<HTMLElement>('[data-motion-at]')
  const key = cell?.closest<HTMLElement>('[data-motion]')?.dataset.motion
  if (cell && key && isInkKey(key)) {
    e.preventDefault()
    const i = Number(cell.dataset.motionAt)
    if (s.hits[i].locked) return tell('Unlock this beat first')
    if (!s.hits[i].lanes?.[key]) return
    edit((q) => {
      const h = q.hits[i]
      delete h.lanes![key]
      if (!Object.keys(h.lanes!).length) delete h.lanes
    })
    return
  }
  const lane = (e.target as Element).closest('#bindLane')
  if (!lane) return
  e.preventDefault()
  const box = lane.getBoundingClientRect()
  const beat = Math.round(clamp((e.clientX - box.left) / box.width) * s.hits.length)
  if (s.bind?.some((p) => p.beat === beat)) edit((q) => removePoint(q, beat))
})
document.addEventListener('pointerdown', (e) => {
  const target = e.target as HTMLElement
  const strip = target.closest<HTMLElement>('[data-motion]')
  if (strip && target.closest('[data-motion-at]'))
    return drawSpan(e, strip, s, (q) => run(() => apply(q)), paint)
  if (target.closest('#bindLane')) return drawBind(e, s, (next) => run(() => apply(next)))
  const dial = target.closest<HTMLInputElement>('.dial input')
  const point = target.closest<HTMLElement>('.handle')
  if (!dial && !point) return
  const performanceKey = dial && live.active ? controlKey(dial.dataset.key!, live.writing) : undefined
  if (!performanceKey && live.dirty) live.finish(false)
  e.preventDefault()
  const prev = structuredClone(s)
  const y = e.clientY,
    x = Number(dial?.value)
  const pointer = e.pointerId
  target.setPointerCapture(pointer)
  const move = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return
    if (point) {
      const box = by('tracebox').getBoundingClientRect(),
        arr = chartValues(s, ui).slice()
      arr[Number(point.dataset.point)] =
        Math.round(100 * clamp((box.bottom - event.clientY) / box.height)) / 100
      assignCurve(s, arr)
      pointCurve()
    } else if (dial) {
      const amount = (y - event.clientY) / (event.shiftKey ? 640 : 150)
      dial.value = String(x + amount * (+dial.max - +dial.min))
      liveInput(dial)
      if (performanceKey)
        live.control(performanceKey, (+dial.value - +dial.min) / (+dial.max - +dial.min), 'mouse')
      else setPath(s, dial.dataset.key!, dial.value)
    }
  }
  const up = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return
    target.removeEventListener('pointermove', move)
    target.removeEventListener('lostpointercapture', up)
    if (performanceKey) return live.release(performanceKey)
    if (event.type === 'pointercancel') s = prev
    else if (JSON.stringify(s) !== JSON.stringify(prev)) {
      const next = structuredClone(s)
      next.revision++
      s = prev
      run(() => apply(next, prev))
    }
  }
  target.addEventListener('pointermove', move)
  target.addEventListener('lostpointercapture', up)
})
document.addEventListener('keydown', (e) => {
  const el = e.target as HTMLElement
  if (
    el.matches('input,select,textarea') ||
    modal.open ||
    arrange.el.open ||
    midi.el.open ||
    cyd.el.open ||
    motion.el.open
  )
    return
  const key = e.key.toLowerCase()
  if (el.dataset.point && ['arrowup', 'arrowdown'].includes(key)) {
    e.preventDefault()
    const idx = +el.dataset.point
    edit((q) => {
      const line = chartValues(s, ui).slice()
      line[idx] = clamp(line[idx] + (key === 'arrowup' ? 1 : -1) * (ui.scope === 'pitch' ? 1 / 14 : 0.04))
      assignCurve(q, line)
    })
    document.querySelector<HTMLElement>('[data-point="' + idx + '"]')?.focus()
    return
  }
  if (e.ctrlKey || e.metaKey) {
    if (key === 'c' && !window.getSelection()?.toString()) {
      e.preventDefault()
      clipboard = { hit: structuredClone(s.hits[ui.i]), clip: s.clip }
      tell('Copied beat ' + pad(ui.i + 1) + ' with its local envelopes')
      return
    }
    if (key === 'v' && clipboard) {
      e.preventDefault()
      const saved = clipboard
      if (saved.hit.source === 'sample' && saved.clip?.data !== s.clip?.data)
        return tell('This beat uses another sample')
      run(() => edit((q) => pasteHit(q, ui.i, saved.hit)))
      return
    }
    if (['z', 'y', 's'].includes(key)) {
      e.preventDefault()
      command(key === 's' ? 'save' : key === 'y' || e.shiftKey ? 'redo' : 'undo')
    }
    return
  }
  const op: Record<string, string> = {
    ' ': 'play',
    l: 'loop',
    escape: 'stop',
    h: 'shot',
    a: 'a',
    b: 'b',
    arrowup: 'event:' + (ui.i - 16),
    arrowdown: 'event:' + (ui.i + 16),
    arrowleft: 'event:' + (ui.i - 1),
    arrowright: 'event:' + (ui.i + 1),
  }
  if (op[key]) {
    e.preventDefault()
    if (!e.repeat || key.startsWith('arrow')) {
      const fromGrid =
        el.closest('.timeline') ||
        (document.querySelector('.track-grid')?.getBoundingClientRect().top ?? Infinity) <= innerHeight * 0.5
      run(() => command(op[key]))
      if (key.startsWith('arrow') && fromGrid) locateBeat()
    }
  }
})
window.addEventListener('resize', visual)
window.addEventListener('pagehide', () => {
  if (live.dirty || pending) cache('last', s)
  else if (committed) cache('last', committed)
})
const tools = {
  score: () => s,
  index: () => ui.i,
  edit,
  refresh: paint,
  tell,
  choose,
  hear: shot,
  openLane: (key: InkKey) => command('showLane:' + key),
}
installLaneSizing(root, recover('heights', null), (h) => cache('heights', h))
installPalette(tools)
installInk({
  ...tools,
  page: (page: 'voice' | 'drive') => {
    ui.page = page
  },
})
const arrange = mountChain({
  current: () => s,
  edit: (next, i) => {
    ui.blind = false
    ui.trial = ''
    ui.page = 'voice'
    apply(next, s, true)
    tell('Editing scene ' + (i + 1) + ' · Return to Chain to update it')
  },
  stop: () => clear(),
  volume: () => player.volume,
  worker: fresh,
  download,
  recover: () => recover<Chain | Takebook | null>('chain', spotlight?.[1]() ?? null),
  save: (c) => cache('chain', c),
})
const busy = () => modal.open || arrange.el.open || ui.blind
const live = mountPerformance({
  ui,
  player,
  score: () => s,
  start,
  monitor,
  paint,
  tell,
  update: liveInput,
  savePins: () => cache('pinned', ui.pinned),
  stop: () => command('stop'),
  blocked: () => busy() || cyd.el.open || midi.el.open || motion.el.open,
  commit: (previous, render) => {
    validate(s)
    remember(previous)
    s.revision++
    cache('last', s)
    if (render) {
      paint()
      queue()
    }
  },
})
const midi = mountMidi({
  ...tools,
  ready,
  blocked: busy,
  liveKeys: live.key,
  livePanic: live.mute,
  liveWake: () => void live.wake(),
  liveCC: (k, v) => live.control(k, v, 'cc'),
})
const padControls: Parameters<typeof mountCyd>[0] = {
  blocked: busy,
  lane: () => activeInk(ui.page === 'drive' ? 'drive' : 'voice'),
  traceStart: () => {
    if (live.dirty) live.finish()
  },
  traceState: (key) => {
    const h = s.hits[ui.i]
    const lane = h.lanes?.[key]
    let head = ui.i
    while (head > 0 && s.hits[head].action === 'hold') head--
    const origin = s.hits[head]
    const reason = h.locked
      ? 'Locked beat'
      : origin.source === 'sample'
        ? 'Sample'
        : !origin.velocity || ['rest', 'hold'].includes(origin.action)
          ? 'Silent beat'
          : undefined
    return { beat: ui.i, points: inkPoints(lane?.points ?? inkBase(s, ui.i, key), !!lane), reason }
  },
  traceCommit: (key, beat, points) => {
    if (ui.i !== beat || s.hits[beat].locked) return
    ui.page = inkPage(key)
    selectInk(key)
    edit((q) => {
      const target = q.hits[beat],
        fade = target.lanes?.[key]?.fade ?? 0
      ;(target.lanes ??= {})[key] = { points, fade }
    })
  },
  wake: () => void live.wake(),
  move: (values, phase) => {
    if (!live.active && phase !== 'end') void live.wake()
    for (const [k, v] of Object.entries(values))
      if (isInkKey(k) && typeof v === 'number') {
        if (phase === 'end') live.release(k)
        else live.control(k, v, 'xy')
      }
  },
}
const cyd = mountCyd({
  ...padControls,
  blocked: () => busy() || motion.el.open,
  feedback: (draw, fx) => ({
    phase: player.running ? cydPhase : 0,
    level: cydLevel,
    flags: (player.running ? 1 : 0) | (live.writing ? 2 : 0) | (draw ? 4 : 0) | (live.enabled ? 8 : 0),
    fx,
  }),
})
const motion = mountMotion({
  ...padControls,
  meter: () => ({
    master: player.monitor,
    playing: player.running,
    phase: player.running ? cydPhase / 256 : 0,
  }),
  blocked: () => busy() || cyd.el.open || midi.el.open,
  wake: () => void live.wake(),
  value: (key) => live.value(key),
  writing: () => live.writing,
  write: (on) => {
    if (live.writing !== on) live.command('liveWrite', 0)
  },
  move(values, phase) {
    if (phase !== 'end') return padControls.move(values, phase)
    for (const key of Object.keys(values)) if (isInkKey(key)) live.release(key, true)
  },
  override(key, value) {
    if (value === undefined) live.release(key, true)
    else live.control(key, value, 'momentary')
  },
  note(id, note, down, velocity) {
    live.key(down ? { kind: 'on', id, note, velocity } : { kind: 'off', id })
  },
})
paint()
queue()
tick()
if (spotlight) arrange.open()
