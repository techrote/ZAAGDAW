import { depthAt } from './automation.ts'
import { solve } from './harmony.ts'
import { keyAt } from './liveBar.ts'
import { livePlan, liveBacking, liveCurve, type LiveMessage } from './livePlan.ts'
import { LiveWrite } from './liveWrite.ts'
import { automationStrip, motionPath } from './studio.ts'
import { activeInk, showWrittenCurve } from './inkEditor.ts'
import {
  groups,
  isInkKey,
  names,
  physical,
  normalized,
  displayValue,
  dialRange,
  type InkKey,
} from './parameters.ts'
import type { Render } from './engine.ts'
import type { MidiKeyEvent } from './midi.ts'
import type { Player } from './player.ts'
import type { UI } from './panels.ts'
import type { Score } from './score.ts'

declare const LIVE_WORKLET: string
type Host = {
  ui: UI
  player: Player
  score(): Score
  start(): void
  monitor(): void
  commit(previous: Score, render: boolean): void
  savePins(): void
  paint(): void
  tell(msg: unknown): void
  update(input: HTMLInputElement): void
  blocked(): boolean
  stop(): void
}
const auxPaths = { chorus: 'chorus', chorusRate: 'rate', harmoniser: 'harmony' } as const
export function controlKey(path: string, writing = false) {
  // The point editor belongs to the whole-scene Bind curve. Only Write
  // redirects it into per-beat automation. Leave the shared Bind knob alone.
  if (path === 'node') return writing ? 'bind' : undefined
  if (path.startsWith('voice.') && isInkKey(path.slice(6))) return path.slice(6) as InkKey
  for (const key of Object.keys(auxPaths) as (keyof typeof auxPaths)[])
    if (path === 'aux.' + auxPaths[key]) return key
}
function pathFor(key: InkKey) {
  if (key === 'bind') return 'node'
  return key in auxPaths ? 'aux.' + auxPaths[key as keyof typeof auxPaths] : 'voice.' + key
}
function sharedValue(key: InkKey, u: number) {
  const v = physical(key, u)
  if (key === 'pulseRatio')
    return [0.5, 1, 1.5, 2, 3].reduce((a, b) => (Math.abs(a - v) < Math.abs(b - v) ? a : b))
  if (['rate', 'clickMs', 'curveMs'].includes(key)) return Math.round(v)
  return Math.round(v * 1000) / 1000
}
const padId = 4096,
  droneId = 8192
const label = (note: number) =>
  ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'][Math.round(note) % 12] +
  (Math.floor(Math.round(note) / 12) - 1)

export function mountPerformance(host: Host) {
  const { player, ui } = host
  let node: AudioWorkletNode | undefined,
    loading: Promise<void> | undefined,
    requested = false,
    enabled = false
  let base = 24,
    latch = false,
    writing = false,
    hold = false
  let prev: Score | undefined, recorder: LiveWrite | undefined
  let clockStart = 0,
    clockEnd = 0,
    lastBeat = -1,
    meterAt = 0,
    peak = 0
  let detail = '',
    pass = 0,
    redraw = 0
  const notes = new Map<number, number>()
  const timers = new Map<InkKey, number>()
  const touches = new Set<InkKey>()
  const dirty = new Map<number, Set<InkKey>>()
  const backing = new WeakMap<Render, Float32Array>()
  const waiting: LiveMessage[] = []
  const shared = (key: InkKey) => !(groups.Lead as readonly string[]).includes(key)
  const post = (m: LiveMessage) => {
    if (node) node.port.postMessage(m)
    else if (requested && waiting.length < 512) waiting.push(m)
  }
  const mark = (selector: string, on: boolean) => {
    for (const el of document.querySelectorAll(selector)) {
      el.classList.toggle('on', on)
      el.setAttribute('aria-pressed', String(on))
    }
  }
  function renderUI() {
    mark('[data-do="live"]', requested)
    mark('[data-do="liveWrite"]', writing)
    mark('[data-do="liveHold"]', hold)
    document.body.classList.toggle('writing', writing)
    const mode = document.querySelector<HTMLSelectElement>('#liveStyle')
    if (mode) mode.value = latch ? 'latch' : 'touch'
    const text = document.querySelector('#liveBase')
    if (text) text.textContent = label(base)
    const last = [...notes.values()].at(-1)
    const desc = !requested
      ? 'Enable Live for A–K or connect MIDI'
      : !enabled
        ? 'Opening audio…'
        : writing
          ? 'Writing · ' + (detail || 'move a control')
          : (last !== undefined ? label(last) + ' · ' : '') + (detail || 'Live preview · offline FX on export')
    for (const el of document.querySelectorAll('[data-live-status]')) el.textContent = desc
    for (const el of document.querySelectorAll<HTMLElement>('[data-live-pad]')) {
      const note = base + Number(el.dataset.livePad)
      el.classList.toggle(
        'held',
        [...notes.values()].some((n) => Math.round(n) === note),
      )
    }
    for (const play of document.querySelectorAll('[data-do="livePlay"]'))
      play.textContent = player.running ? 'Pause' : 'Play'
    redraw = 0
  }
  function patch() {
    if (!node) return
    const s = host.score()
    post({ kind: 'patch', voice: s.voice, bpm: s.bpm, aux: s.aux })
  }
  const error = (why: unknown) => {
    requested = enabled = false
    waiting.length = 0
    node?.disconnect()
    node = undefined
    notes.clear()
    hold = false
    finish()
    host.monitor()
    host.tell('Live audio unavailable · ' + String(why))
    renderUI()
  }
  function wake() {
    const ctx = player.unlock()
    if (requested) return loading ?? Promise.resolve()
    requested = true
    ui.alt = false
    ui.monitor = 'mix'
    renderUI()
    if (!loading)
      loading = (async () => {
        if (!ctx.audioWorklet) throw Error('Open this file in a browser with AudioWorklet support')
        if (!node) {
          // An offline file has an opaque origin in Chrome. A self-contained
          // data module works without fetching a blob:null URL across origins.
          await ctx.audioWorklet.addModule(
            'data:text/javascript;charset=utf-8,' + encodeURIComponent(LIVE_WORKLET),
          )
          node = new AudioWorkletNode(ctx, 'zaagdaw-live', {
            numberOfInputs: 0,
            numberOfOutputs: 1,
            outputChannelCount: [1],
          })
          node.onprocessorerror = () => error('Synth processor stopped')
          node.port.onmessage = ({ data }) => {
            peak = data.peak
            meterAt = performance.now()
          }
          node.connect(player.output)
        }
        if (!requested) return
        enabled = true
        patch()
        for (const m of waiting) post(m)
        waiting.length = 0
        host.monitor()
        renderUI()
      })()
        .catch(error)
        .finally(() => {
          loading = undefined
        })
    return loading
  }
  function key(event: MidiKeyEvent) {
    if (event.kind === 'on') {
      void wake()
      notes.set(event.id, event.note)
    }
    if (event.kind === 'off') notes.delete(event.id)
    if (requested) post(event)
    renderUI()
  }
  function mute() {
    notes.clear()
    hold = false
    post({ kind: 'muteKeys' })
    renderUI()
  }
  function pin(key: InkKey) {
    if (ui.pinned.includes(key)) return
    ui.pinned.push(key)
    host.savePins()
    const s = host.score()
    const active = activeInk(ui.page === 'drive' ? 'drive' : 'voice')
    for (const row of document.querySelectorAll<HTMLElement>('.timeline [data-row]')) {
      if (row.querySelector('[data-motion="' + key + '"]')) continue
      const i = Number(row.dataset.row)
      row.insertAdjacentHTML(
        'beforeend',
        automationStrip(s, ui, s.hits.slice(i * 16, i * 16 + 16), i, key, active),
      )
    }
    document.querySelector('#pinLane option[value="' + key + '"]')?.remove()
  }
  function changed(i: number, k: InkKey) {
    if (!dirty.has(i)) dirty.set(i, new Set())
    dirty.get(i)!.add(k)
  }
  function flush() {
    if (!dirty.size) return
    const s = host.score()
    for (const [i, keys] of dirty)
      for (const key of keys) {
        post({ kind: 'curve', key, i, curve: liveCurve(s, i, key) })
        if (i === ui.i) showWrittenCurve(s, i, key)
        const cell = document.querySelector<HTMLElement>(
          '[data-motion="' + key + '"] [data-motion-at="' + i + '"]',
        )
        if (cell) {
          cell.classList.add('drawn')
          cell.classList.toggle('writing-cell', writing)
          cell.querySelector('path')?.setAttribute('d', motionPath(s, i, key))
        }
      }
    dirty.clear()
  }
  const position = () =>
    Math.max(
      0,
      Math.min(host.score().hits.length - 1e-8, (player.position * host.score().bpm) / (60 * host.score().sr)),
    )
  function tick(display = true) {
    if (!writing || !recorder || !player.running) return
    const t = position()
    if (t < lastBeat - 1e-6) recorder.wrap(clockEnd, clockStart)
    lastBeat = t
    recorder.advance(t)
    if (display) flush()
  }
  function release(key: InkKey, force = false) {
    clearTimeout(timers.get(key))
    timers.delete(key)
    if (latch && writing && !force) return
    if (!touches.delete(key)) return
    tick()
    recorder?.release(key, player.running ? position() : undefined)
    flush()
    post({ kind: 'release', key })
    if (writing || force) showKnob(key, undefined)
  }
  function showKnob(key: InkKey, value: number | undefined) {
    const path = pathFor(key)
    const input = document.querySelector<HTMLInputElement>(
      'input[type=range][data-key="' + path + '"]' + (key === 'bind' ? ',input[data-key="voice.bind"]' : ''),
    )
    if (!input) return
    const s = host.score()
    const base =
      key in auxPaths ? s.aux[auxPaths[key as keyof typeof auxPaths]] : s.voice[key as keyof typeof s.voice]
    if (input.dataset.key === 'node' && !writing) return
    const point = input.dataset.key === 'node' && s.bind ? depthAt(s.bind, ui.i) : undefined
    input.value = String(value ?? point ?? base ?? 0)
    host.update(input)
  }
  function control(key: InkKey, u: number, origin: 'mouse' | 'cc' | 'xy' | 'momentary') {
    if (!requested || !Number.isFinite(u)) return false
    u = Math.max(0, Math.min(1, u))
    const s = host.score()
    if (writing || origin === 'momentary' || !shared(key)) {
      touches.add(key)
      post({ kind: 'touch', key, value: u })
      if (writing && recorder && player.running) {
        tick(false)
        recorder.write(key, position(), u)
        pin(key)
      }
      if (origin !== 'mouse') showKnob(key, physical(key, u))
      if (origin === 'cc') {
        clearTimeout(timers.get(key))
        timers.set(
          key,
          window.setTimeout(() => release(key), 210),
        )
      }
    } else {
      if ((key === 'surge' || key === 'weave') && s.voice.surge === undefined) return true
      prev ??= structuredClone(s)
      const value = sharedValue(key, u)
      if (key in auxPaths) s.aux[auxPaths[key as keyof typeof auxPaths]] = value
      else Object.assign(s.voice, { [key]: value })
      if (origin !== 'mouse') showKnob(key, value)
      post({ kind: 'shared', key, value: normalized(key, value) })
    }
    detail = names[key] + ' ' + displayValue(key, u) + dialRange(key)[2]
    if (!redraw) redraw = requestAnimationFrame(renderUI)
    return true
  }
  function finish(render = true, finalBeat?: number) {
    pass++
    const was = writing
    if (writing) {
      tick()
      recorder?.stop(finalBeat ?? (player.running ? position() : undefined))
      flush()
    }
    writing = false
    for (const key of touches) release(key, true)
    const save = prev && (!was || recorder?.changed)
    const original = prev
    prev = undefined
    recorder = undefined
    lastBeat = -1
    detail = ''
    if (original && save) {
      host.commit(original, render)
    } else if (was && render) host.paint()
    renderUI()
  }
  function write() {
    if (writing) {
      finish()
      return
    }
    if (prev) finish()
    if (ui.monitor !== 'mix' || ui.alt) {
      ui.monitor = 'mix'
      ui.alt = false
      host.monitor()
    }
    const id = ++pass
    writing = true
    const score = host.score()
    prev = structuredClone(score)
    recorder = new LiveWrite(score, (i, key) => {
      changed(i, key)
      if (score.hits[i + 1]?.lanes?.[key]?.fade) changed(i + 1, key)
    })
    renderUI()
    void wake().then(() => {
      if (!enabled || id !== pass || !writing) return
      if (!player.running) host.start()
      renderUI()
    })
  }
  function disable() {
    requested = enabled = false
    waiting.length = 0
    finish()
    mute()
    post({ kind: 'panic' })
    host.monitor()
  }
  player.onStart = (v, offset, when) => {
    if (!enabled || !v.instrument) {
      if (node) post({ kind: 'pause' })
      return
    }
    const s = host.score()
    const first = v.start / v.sr,
      end = v.end / v.sr
    clockStart = Math.round((first * v.bpm) / 60)
    clockEnd = Math.round((end * v.bpm) / 60)
    lastBeat = -1
    recorder?.reset()
    post({
      kind: 'clock',
      clock: { first, end, when, offset: offset / v.sr, loop: player.loop, plan: livePlan(s) },
    })
  }
  player.onPause = () => {
    if (node) post({ kind: 'pause' })
  }
  function command(op: string, n: number) {
    if (op === 'live') {
      if (requested) disable()
      else void wake()
    }
    if (op === 'livePanic') {
      host.stop()
      mute()
    }
    if (op === 'livePlay') {
      if (player.running) host.stop()
      else {
        void wake().then(() => {
          if (enabled) host.start()
        })
      }
    }
    if (op === 'liveWrite') write()
    if (op === 'liveHold') {
      hold = !hold
      const note = 69 + 12 * Math.log2(solve(host.score().harmony)[ui.i >> 2].bassHz / 440)
      key(hold ? { kind: 'on', note, id: droneId, velocity: 105 } : { kind: 'off', id: droneId })
    }
    if (op === 'octave') {
      base = Math.max(12, Math.min(84, base + n * 12))
      renderUI()
    }
  }
  const releasePads = () => {
    for (const id of notes.keys()) if (id >= padId && id < droneId) key({ kind: 'off', id })
  }
  document.addEventListener(
    'keydown',
    (e) => {
      if (
        !requested ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        host.blocked() ||
        (e.target as HTMLElement).matches('input,select,textarea')
      )
        return
      const i = keyAt(e.key)
      if (i < 0 || e.key.length !== 1) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (!e.repeat) key({ kind: 'on', note: base + i, velocity: 110, id: padId + i })
    },
    true,
  )
  document.addEventListener('keyup', (e) => {
    const id = padId + keyAt(e.key)
    if (id >= padId && notes.has(id)) key({ kind: 'off', id })
  })
  document.addEventListener('pointerdown', (e) => {
    const pad = (e.target as Element).closest<HTMLElement>('[data-live-pad]')
    if (!pad || e.button !== 0) return
    e.preventDefault()
    pad.setPointerCapture(e.pointerId)
    const id = 5000 + (e.pointerId % 3000)
    key({ kind: 'on', id, note: base + Number(pad.dataset.livePad), velocity: 110 })
    const off = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return
      pad.removeEventListener('lostpointercapture', off)
      key({ kind: 'off', id })
    }
    pad.addEventListener('lostpointercapture', off)
  })
  window.addEventListener('blur', releasePads)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      mute()
      finish()
    }
  })
  document.addEventListener('change', (e) => {
    const input = e.target as HTMLSelectElement
    if (input.id === 'liveStyle') {
      latch = input.value === 'latch'
      if (!latch) for (const key of touches) release(key, true)
    }
  })
  return {
    wake,
    disable,
    mute,
    key,
    renderUI,
    command,
    patch,
    tick,
    finish,
    release,
    control,
    value(key: InkKey) {
      const s = host.score()
      if (shared(key)) {
        const value =
          key in auxPaths ? s.aux[auxPaths[key as keyof typeof auxPaths]] : s.voice[key as keyof typeof s.voice]
        if (typeof value === 'number' && !writing) return normalized(key, value)
      }
      const t = player.running ? position() : ui.i
      const curve = liveCurve(s, Math.floor(t), key)
      return curve[Math.round((curve.length - 1) * (t % 1))]
    },
    get active() {
      return requested
    },
    get enabled() {
      return enabled
    },
    get writing() {
      return writing
    },
    get dirty() {
      return !!prev
    },
    get lastBeat() {
      return clockEnd
    },
    get peak() {
      return performance.now() - meterAt < 150 ? peak : 0
    },
    backing(s: Score, r: Render) {
      let x = backing.get(r)
      if (!x) {
        x = liveBacking(s, r)
        backing.set(r, x)
      }
      return x
    },
  }
}
