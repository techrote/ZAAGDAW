import test from 'node:test'
import assert from 'node:assert/strict'
import { create, hit, validate } from '../src/score.ts'
import { solve } from '../src/harmony.ts'
import {
  midiDial,
  midiMessage,
  midiNotes,
  MidiKeyboard,
  MidiStream,
  midiTarget,
  type MidiKeyEvent,
} from '../src/midi.ts'
import { keys, type InkKey } from '../src/parameters.ts'

function pattern() {
  const s = create()
  s.hits = s.hits.map((_, i) => hit(i, 'rest'))
  s.hits[0] = { ...hit(0), offset: 24 }
  s.hits[1] = hit(1, 'hold')
  s.hits[2] = hit(2, 'double')
  s.hits[3] = { ...hit(3, 'upper'), repeats: 4 }
  s.hits[5] = hit(5, 'reply')
  s.hits[6] = hit(6, 'cut')
  return validate(s)
}

function output(route: ConstructorParameters<typeof MidiStream>[1]) {
  const messages: number[][] = []
  const port = {
    send: (data: number[] | Uint8Array) => {
      messages.push(Array.from(data))
    },
  }
  return { messages, stream: new MidiStream(port, route) }
}

test('MIDI input maps pads within a row, distinguishes channels and ignores note-offs and system messages', () => {
  const decode = (...bytes: number[]) => midiMessage(Uint8Array.from(bytes), 22)
  assert.deepEqual(decode(0x91, 36, 96), { type: 'beat', index: 16 })
  assert.deepEqual(decode(0x9f, 51, 1), { type: 'beat', index: 31 })
  assert.deepEqual(decode(0xb2, 74, 0), { type: 'cc', cc: 74, channel: 3, value: 0, id: 330 })
  for (const data of [
    [0x90, 51, 0],
    [0x81, 36, 99],
    [0x90, 35, 99],
    [0x90, 52, 99],
    [0xb0, 123, 0],
    [0x90, 51],
    [0xf8],
    [0xf0, 74, 1],
  ])
    assert.equal(decode(...data), undefined)
})

test('MIDI learn respects physical dial limits and the discrete pulse ratio', () => {
  const s = create()
  for (const raw of [0, 1, 32, 63, 76, 89, 126, 127]) {
    for (const key of ['drive', 'rate', 'pulseRatio', 'curveMs', 'clickMs', 'punch'] as const)
      s.voice[key] = midiDial(key, raw)
    validate(s)
  }
  assert.equal(midiDial('rate', 0), 1)
  assert.equal(midiDial('rate', 127), 12)
  assert.equal(midiDial('curveMs', 127), 1200)
  assert.equal(midiDial('clickMs', 127), 30)
  assert.equal(midiDial('drive', 127), 1)
})

function keyboard() {
  const events: MidiKeyEvent[] = []
  const input = new MidiKeyboard((event) => events.push(event))
  const play = (...bytes: number[]) => input.receive(Uint8Array.from(bytes))
  return { events, input, play }
}

test('Keyboard plays all pitches and velocities, and pairs repeated strikes by pitch and channel', () => {
  const { events, play } = keyboard()
  play(0x90, 0, 111)
  play(0x9f, 127, 127)
  play(0x90, 0, 64)
  play(0x80, 0, 50)
  assert.deepEqual(events, [
    { kind: 'on', note: 0, id: 0, velocity: 111 },
    { kind: 'on', note: 127, id: 2047, velocity: 127 },
    { kind: 'off', id: 0 },
    { kind: 'on', note: 0, id: 0, velocity: 64 },
  ])
  play(0x90, 0, 0)
  play(0x90, 0, 0)
  play(0x8f, 127, 1)
  assert.deepEqual(events.slice(4), [
    { kind: 'off', id: 0 },
    { kind: 'off', id: 2047 },
  ])
})

test('Pedal holds a released note until lift or retrigger and leaves other channels untouched', () => {
  const { events, play } = keyboard()
  play(0xb1, 64, 127)
  play(0x91, 62, 100)
  play(0x81, 62, 64)
  play(0x90, 62, 98)
  play(0x80, 62, 0)
  assert.deepEqual(
    events.filter((x) => x.kind === 'off'),
    [{ kind: 'off', id: 62 }],
  )
  play(0x91, 62, 64)
  play(0xb1, 64, 0)
  assert.deepEqual(events.slice(-2), [
    { kind: 'off', id: 190 },
    { kind: 'on', note: 62, id: 190, velocity: 64 },
  ])
  play(0xb1, 64, 64)
  play(0x91, 62, 0)
  play(0xb1, 64, 63)
  assert.deepEqual(events.at(-1), { kind: 'off', id: 190 })
})

test('14-bit bend has a zero centre and reaches two semitones up and down', () => {
  const { events, play } = keyboard()
  play(0xe3, 127, 127)
  play(0xe3, 0, 64)
  play(0xe3, 0, 0)
  play(0xb3, 121, 0)
  assert.deepEqual(
    events,
    [2, 0, -2, 0].map((value) => ({ kind: 'bend', value })),
  )
  for (const data of [[0x91, 52], [0x90, 60, 190], [0xb3, 1, 32], [0xf8], [0xf0, 2, 3]])
    assert.equal(play(...data), false)
})

test('Channel silence, modal note-off and device reset prevent stuck notes', () => {
  const { events, play, input } = keyboard()
  play(0x90, 43, 100)
  play(0x91, 43, 100)
  play(0xb0, 64, 127)
  play(0x80, 43, 0)
  play(0xb0, 123, 0)
  assert.deepEqual(events.slice(2), [{ kind: 'off', id: 43 }])
  input.receive(Uint8Array.of(0x91, 51, 100), true)
  input.receive(Uint8Array.of(0x81, 43, 100), true)
  assert.deepEqual(events.slice(3), [{ kind: 'off', id: 171 }])
  play(0x91, 55, 1)
  play(0xb1, 120, 0)
  assert.deepEqual(events.at(-1), { kind: 'off', id: 183 })
  play(0x90, 55, 1)
  input.reset()
  play(0x80, 55, 0)
  assert.equal(events.at(-1)?.kind, 'on')
})

test('Explicit learned assignments beat the default mod wheel and can target every lane', () => {
  const routes = new Map<number, InkKey>()
  assert.equal(midiTarget(routes, 1), 'tilt')
  assert.equal(midiTarget(routes, 129), 'tilt')
  assert.equal(midiTarget(routes, 4), undefined)
  for (const key of keys) {
    routes.set(1, key)
    assert.equal(midiTarget(routes, 1), key)
  }
  routes.clear()
  routes.set(37, 'tilt')
  assert.equal(midiTarget(routes, 1), undefined)
  assert.equal(midiTarget(routes, 37), 'tilt')
})

test('MIDI bass extends holds and doubles while the trigger track also plays rolls and replies', () => {
  const s = pattern()
  const notes = midiNotes(s, 'bass')
  assert.deepEqual(
    notes.map(({ start, end }) => [start, end]),
    [
      [0.25, 2],
      [2, 2.5],
      [2.5, 3],
      [3, 4],
      [6, 6.42],
    ],
  )
  const hits = midiNotes(s, 'hits')
  assert.deepEqual(
    hits.map((n) => n.start),
    [0.25, 2, 2.5, 3, 3.25, 3.5, 3.75, 5, 6],
  )
  assert.ok(hits.every((n) => n.key === 36))
  assert.deepEqual(
    midiNotes(s, 'chords').map((n) => n.key),
    solve(s.harmony).flatMap((v) => v.midi),
  )
})

test('Reply output follows the actual motif and disappears when its send is zero', () => {
  const s = pattern()
  s.support.phrase = 'answer'
  s.support.pluck = 0.6
  const notes = midiNotes(s, 'reply')
  assert.equal(notes.length, 4)
  assert.ok(notes.every((n) => n.start >= 5 && n.end <= 6 && n.key > 0 && n.velocity > 0))
  s.support.pluck = 0
  assert.deepEqual(midiNotes(s, 'reply'), [])
})

test('External output releases notes on seek, wrap, stop and panic, and uses the selected channel', () => {
  const { messages, stream } = output({ mode: 'bass', channel: 3, cc: 74 })
  const s = pattern()
  const n = midiNotes(s, 'bass')[0]
  stream.tick(s, 0, true)
  assert.equal(messages.length, 0)
  for (const t of [0.25, 0.75, 1.25, 1.5]) stream.tick(s, t, true)
  assert.deepEqual(messages, [[0x92, n.key, n.velocity]])
  stream.tick(s, 4, true)
  assert.deepEqual(messages.at(-1), [0x82, n.key, 0])
  stream.tick(s, 0.86, true)
  stream.tick(s, 0.42, true)
  assert.deepEqual(messages.slice(-2), [
    [0x82, n.key, 0],
    [0x92, n.key, n.velocity],
  ])
  stream.tick(s, 0, false)
  stream.tick(s, 0, false)
  assert.equal(messages.length, 6)
  stream.stop(true)
  assert.deepEqual(messages.slice(-2), [
    [0xb2, 123, 0],
    [0xb2, 120, 0],
  ])
})

test('MIDI CC sends the held handover, suppresses duplicates and waits for queued edits', () => {
  const { stream, messages } = output({ mode: 'off', channel: 1, lane: 'fold', cc: 74 })
  const s = pattern()
  s.hits[0].lanes = { fold: { points: [0, 0.75], fade: 0 } }
  s.hits[1].lanes = { fold: { points: [0, 0], fade: 80 } }
  stream.tick(s, 0, true)
  stream.tick(s, 0.25, true)
  stream.tick(s, 0.25, true)
  stream.tick(s, 1, true)
  stream.tick(s, 1.4, true)
  assert.deepEqual(messages, [
    [176, 74, 0],
    [176, 74, 95],
    [176, 74, 0],
  ])
  const changed = structuredClone(s)
  changed.hits[1].lanes!.fold!.points = [1, 1]
  stream.tick(changed, 1.5, true, true)
  assert.equal(messages.length, 3)
  stream.tick(changed, 1.6, true, false)
  assert.deepEqual(messages.at(-1), [176, 74, 127])
})
