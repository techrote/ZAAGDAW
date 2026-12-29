import { midiNotes } from './midi.ts'
import type { Score } from './score.ts'

// Standard MIDI File type 1. Ten MIDI ticks per internal tick also keeps
// the triplet and quarter-beat divisions of the Reply part exact.
const ppq = 960
const text = (label: string) => Array.from(new TextEncoder().encode(label))
function chunk(tag: string, bytes: number[]) {
  const n = bytes.length
  return [...text(tag), n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255, ...bytes]
}
function delta(ticks: number) {
  const data = [ticks & 127]
  while ((ticks >>>= 7)) data.unshift(128 | (ticks & 127))
  return data
}
function named(name: string) {
  const label = text(name)
  return [0, 0xff, 3, ...delta(label.length), ...label]
}

export function midiFile(s: Score): Uint8Array {
  const end = s.hits.length * ppq
  const tempo = Math.round(60000000 / s.bpm)
  const conductor = [
    ...named('Tempo'),
    0,
    0xff,
    0x51,
    3,
    tempo >>> 16,
    (tempo >>> 8) & 255,
    tempo & 255,
    0,
    0xff,
    0x58,
    4,
    4,
    2,
    24,
    8,
    ...delta(end),
    0xff,
    0x2f,
    0,
  ]
  const parts = [
    ['bass', 'Bass', 1],
    ['hits', 'Hits', 10],
    ['chords', 'Chords', 2],
    ['reply', 'Reply', 3],
  ] as const
  const tracks = parts.flatMap(([mode, name, channel]) => {
    const notes = midiNotes(s, mode)
    const events = notes.flatMap(({ start, end, key, velocity }) => {
      const on = Math.round(start * ppq),
        off = Math.round(end * ppq)
      if (on >= off) return []
      return [
        { at: on, key, velocity },
        { at: off, key, velocity: 0 },
      ]
    })
    // Terminate a note before any retrigger on the same tick.
    events.sort((a, b) => a.at - b.at || a.velocity - b.velocity)
    let cursor = 0
    const data = named(name)
    for (const { at, key, velocity } of events) {
      const status = (velocity ? 0x90 : 0x80) + channel - 1
      data.push(...delta(at - cursor), status, key, velocity)
      cursor = at
    }
    data.push(...delta(end - cursor), 0xff, 0x2f, 0)
    return chunk('MTrk', data)
  })
  const header = chunk('MThd', [0, 1, 0, 1 + parts.length, ppq >>> 8, ppq & 255])
  return Uint8Array.from([...header, ...chunk('MTrk', conductor), ...tracks])
}
