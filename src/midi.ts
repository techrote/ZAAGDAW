import { clamp, esc, icon, opts } from './design.ts'
import { solve } from './harmony.ts'
import { inkBase, inkDuration, inkPoints, inkPrevious, inkValue } from './lanes.ts'
import { isAuxKey, groups, names, physical, type InkKey } from './parameters.ts'
import { replyNotes } from './replyNotes.ts'
import type { Score } from './score.ts'

type VoiceKey = Extract<keyof Score['voice'], InkKey> | (typeof groups)['Upper FX'][number]
const auxPath = { chorus: 'chorus', chorusRate: 'rate', harmoniser: 'harmony' } as const
type Mode = 'bass' | 'chords' | 'hits' | 'reply'
export type MidiKeyEvent =
  | { kind: 'on'; note: number; id: number; velocity: number }
  | { kind: 'off'; id: number }
  | { kind: 'bend'; value: number }
type Note = { start: number; end: number; key: number; velocity: number }
type Route = { channel: number; mode: Mode | 'off'; lane?: InkKey; cc: number }
type Host = {
  score(): Score
  index(): number
  ready(): boolean
  blocked(): boolean
  edit(fn: (s: Score) => void): void
  choose(i: number): void
  hear(): void
  tell(msg: unknown): void
  liveKeys(event: MidiKeyEvent): void
  livePanic(): void
  liveWake(): void
  liveCC(key: InkKey, normalized: number): boolean
}

// Convert the score once, in beats. Keep full doubles on the bass track,
// but put front and upper rolls on the trigger track only.
export function midiNotes(s: Score, mode: Mode): Note[] {
  if (mode === 'reply') return replyNotes(s)
  const harmony = solve(s.harmony)
  if (mode === 'chords')
    return harmony.flatMap((ch, i) =>
      ch.midi.map((key) => ({ start: i * 4, end: (i + 1) * 4, key, velocity: 88 })),
    )
  const notes: Note[] = []
  const bass = mode === 'bass'
  for (let i = 0; i < s.hits.length; i++) {
    const h = s.hits[i],
      a = h.action
    if (!h.velocity || a === 'hold' || a === 'rest') continue
    if (bass && (!h.body || a === 'reply' || a === 'hollow' || h.source === 'sample')) continue
    let last = i
    while (s.hits[last + 1]?.action === 'hold') last++
    const offset = h.offset / 96
    const length = Math.max(last + 1 - i, a === 'drag' ? 1.48 : h.length)
    const span = a === 'drag' || last > i || h.length > 1 ? length - offset : h.length * (1 - offset)
    const repeats = a === 'double' ? 2 : !bass && (a === 'front' || a === 'upper') ? h.repeats : 1
    const duration = bass
      ? (a === 'drag' ? 1 - offset : span / repeats) * h.body * (a === 'cut' ? 0.42 : 1)
      : Math.min(0.24, (0.65 * span) / repeats)
    const key = bass ? Math.round(69 + 12 * Math.log2(harmony[i >> 2].bassHz / 440) + h.bend) : 36
    const sway = 1 - s.slow.depth * (0.5 - 0.5 * Math.cos((2 * Math.PI * (i - s.slow.phase)) / s.slow.period))
    for (let j = 0; j < repeats; j++) {
      const start = i + offset + (j * span) / repeats
      const velocity = Math.round(104 * h.velocity * sway * (j === 0 ? 1 : j === repeats - 1 ? 0.9 : 0.77))
      if (start < s.hits.length && velocity)
        notes.push({
          start,
          end: Math.min(s.hits.length, start + duration),
          key: clamp(key, 0, 127),
          velocity: clamp(velocity, 1, 127),
        })
    }
  }
  // One external bass or drum voice. Release before a new note on that channel.
  notes.sort((a, b) => a.start - b.start)
  for (let i = 0; i < notes.length - 1; i++) notes[i].end = Math.min(notes[i].end, notes[i + 1].start)
  return notes.filter((n) => n.start < n.end)
}

function curveReader(s: Score, i: number, key: InkKey) {
  let head = i
  while (head > 0 && s.hits[head].action === 'hold') head--
  const h = s.hits[head]
  if (!h.velocity || ['hold', 'rest'].includes(h.action) || h.source === 'sample') return
  const start = i + (i === head ? h.offset / 96 : 0),
    duration = inkDuration(s, i)
  const lane = s.hits[i].lanes?.[key] ?? { points: inkPoints(inkBase(s, i, key), false), fade: 0 }
  const prior = inkPrevious(s, i, key)
  return (place: number) =>
    place < start
      ? undefined
      : Math.round(127 * clamp(inkValue(lane, ((place - start) * 60000) / (s.bpm * duration), duration, prior)))
}

// Use the editor's audible playhead, including seeks, range loops and A/B
// switches. Never leave queued future note-ons on the external device.
export class MidiStream {
  private port: Pick<MIDIOutput, 'send'>
  private route: Route
  private score?: Score
  private notes: Note[] = []
  private active: Note[] = []
  private last = -1
  private ccValue = -1
  private read?: (position: number) => number | undefined
  constructor(port: Pick<MIDIOutput, 'send'>, route: Route) {
    this.port = port
    this.route = route
  }
  private send(type: number, a: number, b: number) {
    this.port.send([type + this.route.channel - 1, a, b])
  }
  stop(panic = false) {
    for (const note of this.active) this.send(0x80, note.key, 0)
    if (this.ccValue >= 64 && [64, 66, 69].includes(this.route.cc)) this.send(0xb0, this.route.cc, 0)
    if (panic) {
      this.send(0xb0, 123, 0)
      this.send(0xb0, 120, 0)
    }
    this.active = []
    this.read = undefined
    this.last = this.ccValue = -1
  }
  tick(s: Score, place: number, running: boolean, queued = false) {
    if (!running) {
      if (this.last >= 0) this.stop()
      return
    }
    if (!this.score || (this.score !== s && !queued)) {
      this.stop()
      this.notes = this.route.mode === 'off' ? [] : midiNotes(s, this.route.mode)
      this.score = s
    }
    const index = Math.floor(place)
    if (!this.score.hits[index]) return this.stop()
    if (place < this.last) this.stop()
    const live = this.notes.filter((note) => note.start <= place && place < note.end)
    for (const n of this.active) if (!live.includes(n)) this.send(0x80, n.key, 0)
    if (this.route.lane) {
      if (Math.floor(this.last) !== index) this.read = curveReader(this.score, index, this.route.lane)
      const value = this.read?.(place)
      if (value !== undefined && value !== this.ccValue) {
        this.send(0xb0, this.route.cc, value)
        this.ccValue = value
      }
    }
    for (const n of live) if (!this.active.includes(n)) this.send(0x90, n.key, n.velocity)
    this.active = live
    this.last = place
  }
}

export function midiDial(key: VoiceKey, value: number) {
  const x = physical(key, clamp(value, 0, 127) / 127)
  if (key === 'pulseRatio')
    return [0.5, 1, 1.5, 2, 3].reduce((a, b) => (Math.abs(a - x) <= Math.abs(b - x) ? a : b))
  if (key === 'rate' || key === 'clickMs') return Math.round(x)
  if (key === 'curveMs') return 5 * Math.round(x / 5)
  return Math.round(x * 1000) / 1000
}

export function midiMessage(bytes: Uint8Array | null, selection: number) {
  if (!bytes || bytes.length !== 3) return
  const [status, a, b] = bytes
  if (a > 127 || b > 127) return
  const channel = (status & 15) + 1
  if ((status & 240) === 176 && a < 120)
    return { type: 'cc', channel, cc: a, value: b, id: (channel - 1) * 128 + a } as const
  if ((status & 240) === 144 && b && a >= 36 && a < 52)
    return { type: 'beat', index: (selection & ~15) + a - 36 } as const
}

// Match overlapping presses and deferred releases per channel and pitch.
// The worklet has a single pitch wheel, so bend affects all played notes.
export class MidiKeyboard {
  private send: (event: MidiKeyEvent) => void
  private pressed = new Uint16Array(2048)
  private sounding = new Uint8Array(2048)
  private pedal = new Uint8Array(16)
  constructor(send: (event: MidiKeyEvent) => void) {
    this.send = send
  }
  reset() {
    this.pressed.fill(0)
    this.sounding.fill(0)
    this.pedal.fill(0)
  }
  private off(id: number) {
    if (!this.sounding[id]) return
    this.sounding[id] = 0
    this.send({ kind: 'off', id })
  }
  receive(data: Uint8Array | null, blocked = false) {
    if (data?.length !== 3 || data[1] > 127 || data[2] > 127) return false
    const [status, a, b] = data
    const kind = status & 240
    const channel = status & 15
    const id = channel * 128 + a
    if (kind === 144 && b) {
      if (!blocked) {
        // A new strike replaces the sounding instance even with the pedal
        // held. An older note-off must not cut this replacement short.
        this.off(id)
        this.pressed[id] = Math.min(65535, this.pressed[id] + 1)
        this.sounding[id] = 1
        this.send({ kind: 'on', note: a, velocity: b, id })
      }
    } else if (kind === 128 || kind === 144) {
      if (this.pressed[id]) this.pressed[id]--
      if (!this.pressed[id] && !this.pedal[channel]) this.off(id)
    } else if (kind === 224) {
      const wheel = (b << 7) + a - 8192
      if (!blocked || !wheel) this.send({ kind: 'bend', value: (2 * wheel) / (wheel < 0 ? 8192 : 8191) })
    } else if (kind === 176 && (a === 64 || a === 120 || a === 121 || a >= 123)) {
      if (a === 64 && b >= 64) {
        if (!blocked) this.pedal[channel] = 1
        return true
      }
      this.pedal[channel] = 0
      if (a === 121) this.send({ kind: 'bend', value: 0 })
      for (let i = channel * 128; i < (channel + 1) * 128; i++) {
        if (a === 120 || a >= 123) this.pressed[i] = 0
        if (!this.pressed[i]) this.off(i)
      }
    } else return false
    return true
  }
}

export function midiTarget(routes: ReadonlyMap<number, InkKey>, id: number): InkKey | undefined {
  const learned = routes.get(id)
  if (learned || (id & 127) !== 1) return learned
  for (const key of routes.values()) if (key === 'tilt') return
  return 'tilt'
}

const sharedKey = (key: InkKey): key is VoiceKey => !(groups.Lead as readonly string[]).includes(key)
const byGroup = () =>
  Object.entries(groups)
    .map(
      ([name, keys]) =>
        `<optgroup label="${name}">${keys.map((k) => `<option value="${k}">${names[k]}</option>`).join('')}</optgroup>`,
    )
    .join('')

export function mountMidi(host: Host) {
  const el = document.createElement('dialog')
  el.id = 'midiPanel'
  el.setAttribute('aria-labelledby', 'midiHeading')
  el.innerHTML = `<div class="midi-title">
      <h2 id="midiHeading">${icon('Piano', 20)} MIDI</h2>
      <button id="midiConnect">Connect devices</button>
      <button id="midiDone" class="square" aria-label="Close MIDI">${icon('X')}</button>
    </div>
    <p id="midiState" role="status"></p>
    <div class="midi-patch">
    <fieldset id="midiIn" disabled>
      <legend>Input</legend>
      <label>Controller<select id="midiInput"><option value="">Off</option></select></label>
      <div class="midi-pair">
        <label>Play<select id="midiInputMode"><option value="keys">Keys · live synth</option><option value="pads">Pads · beats 36–51</option><option value="cc">CC only</option></select></label>
        <button id="midiKeysOff" disabled>Silence keys</button>
      </div>
      <p id="midiHint"></p>
      <div class="midi-pair">
        <label>Parameter<select id="midiTarget">${byGroup()}</select></label>
        <button id="midiLearn">Learn CC</button>
      </div>
      <output id="midiReceived" aria-live="polite">Choose a dial, then turn a hardware control.</output>
      <div id="midiRoutes"></div>
      <p>Arm automation to record controller moves. Mappings last until the page closes.</p>
    </fieldset>
    <fieldset id="midiOut" disabled>
      <legend>Output</legend>
      <label>Destination<select id="midiOutput"><option value="">Off</option></select></label>
      <div class="midi-pair">
        <label>Send notes<select id="midiMode">${opts({ bass: 'Bass line', hits: 'Hits · note 36', chords: 'Chords · per bar', reply: 'Reply · motif', off: 'Off' }, 'bass')}</select></label>
        <label>Channel<select id="midiChannel">${opts(
          Array.from({ length: 16 }, (_, i) => String(i + 1)),
          '1',
        )}</select></label>
      </div>
      <div class="midi-pair">
        <label>Send envelope<select id="midiLane"><option value="">Off</option>${byGroup()}</select></label>
        <label>CC number<input type="number" id="midiCC" min="1" max="119" step="1" value="74"></label>
      </div>
      <p>Follows the editor playhead while this tab is visible. Keep the same virtual device out of the return path.</p>
      <button id="midiPanic" disabled>Silence channel &amp; disconnect output</button>
    </fieldset>
    </div>`
  document.body.append(el)
  const get = <T extends HTMLElement>(id: string) => el.querySelector<T>('#midi' + id)!
  const input = get<HTMLSelectElement>('Input'),
    output = get<HTMLSelectElement>('Output')
  const connect = get<HTMLButtonElement>('Connect'),
    panic = get<HTMLButtonElement>('Panic')
  const target = get<HTMLSelectElement>('Target'),
    learn = get<HTMLButtonElement>('Learn')
  const mode = get<HTMLSelectElement>('Mode'),
    channel = get<HTMLSelectElement>('Channel')
  const lane = get<HTMLSelectElement>('Lane'),
    cc = get<HTMLInputElement>('CC')
  const inputMode = get<HTMLSelectElement>('InputMode')
  const keysOff = get<HTMLButtonElement>('KeysOff')
  const routes = get('Routes'),
    received = get('Received')
  const status = (msg: string) => (get('State').textContent = msg)
  target.value = 'drive'
  let access: MIDIAccess | undefined, source: MIDIInput | undefined, sink: MIDIOutput | undefined
  let stream: MidiStream | undefined,
    learning = false
  // The toolbar itself is rebuilt on edits. Keep the armed state visible
  // even after the dialog closes and the selection changes.
  const markPorts = () => document.body.classList.toggle('midi-active', !!(source || sink))
  let timer = 0,
    version: Score | undefined
  const mappings = new Map<number, InkKey>()
  const keyboard = new MidiKeyboard((event) => host.liveKeys(event))
  const silence = () => {
    keyboard.reset()
    if (source) host.livePanic()
  }
  const hint = () => {
    const wheel = [...mappings].some(([id, key]) => (id & 127) === 1 || key === 'tilt')
      ? 'Learned routes take priority over the default mod wheel.'
      : 'Mod wheel controls Tilt by default.'
    get('Hint').textContent =
      (inputMode.value === 'keys'
        ? 'Play with velocity, sustain and ±2 st bend. '
        : inputMode.value === 'pads'
          ? 'Notes 36–51 audition or cue beats in the selected row. '
          : 'Notes and pitch bend are ignored. ') + wheel
    keysOff.disabled = !source || inputMode.value !== 'keys'
  }
  const wake = () => {
    hint()
    if (source && inputMode.value !== 'pads') host.liveWake()
  }
  const pending = new Map<VoiceKey, number>()
  const cancel = () => {
    window.clearTimeout(timer)
    timer = 0
    pending.clear()
    version = undefined
  }
  // Commit the latest positions together and wait for that render. A sweep
  // must not continuously cancel the synthesis worker or mutate a new score.
  function flush() {
    timer = 0
    if (host.score() !== version || host.blocked()) return cancel()
    if (!host.ready()) {
      timer = window.setTimeout(flush, 80)
      return
    }
    const current = host.score()
    const moves = [...pending].filter(
      ([key, v]) => v !== (isAuxKey(key) ? current.aux[auxPath[key]] : current.voice[key]),
    )
    cancel()
    if (moves.length) {
      try {
        host.edit((s) => {
          for (const [key, value] of moves) {
            if (isAuxKey(key)) s.aux[auxPath[key]] = value
            else s.voice[key] = value
          }
        })
      } catch (e) {
        host.tell(e)
      }
    }
  }
  const learnMode = (on: boolean) => {
    learning = on
    learn.textContent = on ? 'Cancel' : 'Learn CC'
    learn.classList.toggle('on', on)
    received.textContent = on
      ? 'Turn a hardware control now.'
      : 'Choose a dial, click Learn CC and turn a control.'
  }
  const redraw = () => {
    hint()
    routes.innerHTML = Array.from(
      mappings,
      ([id, key]) =>
        `<button data-unlearn="${id}" title="Remove mapping"><span>Ch ${1 + (id >> 7)} · CC ${id % 128}</span> ${names[key]} ${icon('X', 13)}</button>`,
    ).join('')
  }
  const describe = (id: number) => 'Ch ' + (1 + (id >> 7)) + ' · CC ' + (id % 128)
  function receive(e: MIDIMessageEvent) {
    if (!source || document.hidden) return
    const blocked = host.blocked()
    // A dialog can open while a note is held. Keep processing releases.
    if (inputMode.value === 'keys' && keyboard.receive(e.data, blocked)) {
      if (el.open && !learning && e.data && (e.data[0] & 240) === 144 && e.data[2])
        received.textContent = 'Note ' + e.data[1] + ' · velocity ' + e.data[2]
      return
    }
    if (blocked) return
    const msg = midiMessage(e.data, host.index())
    if (!msg) return
    if (msg.type === 'beat') {
      if (!learning && inputMode.value === 'pads' && msg.index < host.score().hits.length) {
        host.choose(msg.index)
        host.hear()
        received.textContent = 'Beat ' + (msg.index + 1)
      }
      return
    }
    const { id, value } = msg
    if (learning) {
      const key = target.value as InkKey
      for (const [input, mapped] of mappings) if (mapped === key) mappings.delete(input)
      mappings.set(id, key)
      cancel()
      learnMode(false)
      redraw()
      received.textContent = describe(id) + ' → ' + names[key]
      return
    }
    const key = midiTarget(mappings, id)
    if (el.open) received.textContent = describe(id) + ' · ' + value + (key ? ' → ' + names[key] : '')
    if (!key) return
    if (host.liveCC(key, value / 127)) {
      if (timer) cancel()
      return
    }
    if (!sharedKey(key)) {
      received.textContent = 'Enable live control for ' + names[key] + '.'
      return
    }
    const current = host.score()
    if ((key === 'surge' || key === 'weave') && current.voice.surge === undefined) {
      received.textContent = 'Enable Continuous to control ' + names[key] + '.'
      return
    }
    if (current !== version) cancel()
    version = current
    pending.set(key, midiDial(key, value))
    if (!timer) timer = window.setTimeout(flush, 85)
  }
  function closeInput() {
    silence()
    cancel()
    learnMode(false)
    if (source) {
      source.onmidimessage = null
      const old = source
      source = undefined
      void old.close().catch(() => {})
    }
    input.value = ''
    learn.disabled = true
    hint()
    markPorts()
  }
  function closeOutput(panicMode = false) {
    const old = sink
    sink = undefined
    try {
      stream?.stop(panicMode)
    } catch {
      /* A removed port cannot accept note-offs. */
    }
    stream = undefined
    output.value = ''
    panic.disabled = true
    markPorts()
    if (old) void old.close().catch(() => {})
  }
  function resetRoute() {
    if (!sink) return
    try {
      stream?.stop()
    } catch {
      closeOutput()
      status('Output disconnected. Select a port to try again.')
      return
    }
    cc.value = String(clamp(Math.round(cc.valueAsNumber || 74), 1, 119))
    stream = new MidiStream(sink, {
      mode: mode.value as Mode,
      channel: Number(channel.value),
      cc: Number(cc.value),
      lane: (lane.value || undefined) as InkKey | undefined,
    })
    panic.disabled = false
  }
  function list() {
    const inputs = Array.from(access?.inputs.values() ?? []).filter((p) => p.state === 'connected')
    const outputs = Array.from(access?.outputs.values() ?? []).filter((p) => p.state === 'connected')
    if (source && !inputs.includes(source)) closeInput()
    if (sink && !outputs.includes(sink)) closeOutput()
    const fill = (select: HTMLSelectElement, ports: MIDIPort[], selected = '') => {
      select.innerHTML =
        '<option value="">Off</option>' +
        ports
          .map((p) => `<option value="${esc(p.id)}">${esc(p.name || p.manufacturer || 'MIDI device')}</option>`)
          .join('')
      select.value = selected
    }
    fill(input, inputs, source?.id)
    fill(output, outputs, sink?.id)
    get<HTMLFieldSetElement>('In').disabled = !inputs.length
    get<HTMLFieldSetElement>('Out').disabled = !outputs.length
    learn.disabled = !source
    panic.disabled = !sink
    connect.textContent = access ? 'Disconnect' : 'Connect devices'
    connect.disabled = !navigator.requestMIDIAccess
    if (!navigator.requestMIDIAccess)
      status('Web MIDI is unavailable here. Try a current Chrome or Edge window with MIDI permission.')
    else if (!access) status('Connect to list local devices. Select ports to enable them.')
    else if (!inputs.length && !outputs.length)
      status('No devices found. Connect a MIDI controller or virtual port.')
    else
      status(
        inputs.length +
          ' in · ' +
          outputs.length +
          ' out. Selected ports stay active when you close this window.',
      )
  }
  function disconnect() {
    if (access) access.onstatechange = null
    access = undefined
    closeInput()
    closeOutput()
    list()
  }
  connect.onclick = async () => {
    if (access) return disconnect()
    connect.disabled = true
    status('Waiting for MIDI permission…')
    try {
      access = await navigator.requestMIDIAccess({ sysex: false })
      access.onstatechange = list
      list()
    } catch {
      connect.disabled = false
      status('MIDI access was unavailable. Check browser and device permissions, then try again.')
    }
  }
  input.onchange = () => {
    const port = access?.inputs.get(input.value)
    closeInput()
    if (!port) return
    source = port
    wake()
    markPorts()
    input.value = port.id
    learn.disabled = false
    port.onmidimessage = receive
    void port.open().catch(() => {
      if (source === port) {
        closeInput()
        status('Could not open this input. Check your device.')
      }
    })
  }
  output.onchange = () => {
    const port = access?.outputs.get(output.value)
    closeOutput()
    if (!port) return
    sink = port
    markPorts()
    output.value = port.id
    resetRoute()
    void port.open().catch(() => {
      if (sink === port) {
        closeOutput()
        status('Could not open this output. Check your device.')
      }
    })
  }
  for (const control of [mode, channel, lane, cc]) control.onchange = resetRoute
  keysOff.onclick = silence
  inputMode.onchange = () => {
    silence()
    cancel()
    learnMode(false)
    wake()
  }
  learn.onclick = () => learnMode(!learning)
  routes.onclick = (e) => {
    const button = (e.target as Element).closest<HTMLElement>('[data-unlearn]')
    if (!button) return
    mappings.delete(Number(button.dataset.unlearn))
    cancel()
    redraw()
  }
  panic.onclick = () => closeOutput(true)
  get('Done').onclick = () => el.close()
  el.onclose = () => learnMode(false)
  window.addEventListener('pagehide', disconnect)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      silence()
      cancel()
      try {
        stream?.stop()
      } catch {
        closeOutput()
      }
    }
  })
  hint()
  list()
  return {
    el,
    resetKeys: () => keyboard.reset(),
    open: () => el.showModal(),
    tick: (s: Score, place: number, running: boolean, queued: boolean) => {
      if (!stream) return
      try {
        stream.tick(s, place, running && !document.hidden && !host.blocked(), queued)
      } catch {
        closeOutput()
        const msg = 'MIDI output interrupted. Check your port, then select it again.'
        status(msg)
        if (!el.open) host.tell(msg)
      }
    },
  }
}
