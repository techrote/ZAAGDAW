import { clamp, esc, icon, opts } from './design.ts'
import { solve } from './harmony.ts'
import { inkBase, inkDuration, inkPoints, inkPrevious, inkValue } from './lanes.ts'
import { isAuxKey, groups, names, physical, type InkKey } from './parameters.ts'
import { replyNotes } from './replyNotes.ts'
import type { Score } from './score.ts'

type VoiceKey = Extract<keyof Score['voice'], InkKey> | (typeof groups)['Upper FX'][number]
const auxPath = { chorus: 'chorus', chorusRate: 'rate', harmoniser: 'harmony' } as const
type Mode = 'bass' | 'chords' | 'hits' | 'reply'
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

const byGroup = (input: boolean) =>
  Object.entries(groups)
    .map(([name, keys]) =>
      input && name === 'Lead'
        ? ''
        : `<optgroup label="${name}">${keys.map((k) => `<option value="${k}">${names[k]}</option>`).join('')}</optgroup>`,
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
      <label class="row"><input type="checkbox" id="midiPads" checked> Play beats with notes 36–51</label>
      <p>Tap a pad to hear one beat in the selected row. During playback it cues that beat.</p>
      <div class="midi-pair">
        <label>Shared parameter<select id="midiTarget">${byGroup(true)}</select></label>
        <button id="midiLearn">Learn CC</button>
      </div>
      <output id="midiReceived" aria-live="polite">Choose a dial, then turn a hardware control.</output>
      <div id="midiRoutes"></div>
      <p>Knob edits render like mouse edits. Mappings last until the page closes.</p>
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
        <label>Send envelope<select id="midiLane"><option value="">Off</option>${byGroup(false)}</select></label>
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
  const pads = get<HTMLInputElement>('Pads')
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
  const mappings = new Map<number, VoiceKey>()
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
    routes.innerHTML = Array.from(
      mappings,
      ([id, key]) =>
        `<button data-unlearn="${id}" title="Remove mapping"><span>Ch ${1 + (id >> 7)} · CC ${id % 128}</span> ${names[key]} ${icon('X', 13)}</button>`,
    ).join('')
  }
  const describe = (id: number) => 'Ch ' + (1 + (id >> 7)) + ' · CC ' + (id % 128)
  function receive(e: MIDIMessageEvent) {
    if (!source || host.blocked() || document.hidden) return
    const msg = midiMessage(e.data, host.index())
    if (!msg) return
    if (msg.type === 'beat') {
      if (!learning && pads.checked && msg.index < host.score().hits.length) {
        host.choose(msg.index)
        host.hear()
        received.textContent = 'Beat ' + (msg.index + 1)
      }
      return
    }
    const { id, value } = msg
    if (learning) {
      const key = target.value as VoiceKey
      for (const [input, mapped] of mappings) if (mapped === key) mappings.delete(input)
      mappings.set(id, key)
      cancel()
      learnMode(false)
      redraw()
      received.textContent = describe(id) + ' → ' + names[key]
      return
    }
    const key = mappings.get(id)
    if (el.open) received.textContent = describe(id) + ' · ' + value + (key ? ' → ' + names[key] : '')
    if (!key) return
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
      cancel()
      try {
        stream?.stop()
      } catch {
        closeOutput()
      }
    }
  })
  list()
  return {
    el,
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
