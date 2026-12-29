import assert from 'node:assert/strict'
import test from 'node:test'
import { midiFile } from '../src/midiFile.ts'
import { replyNotes } from '../src/replyNotes.ts'
import { create, hit, resize } from '../src/score.ts'

// Decode the file independently, including absolute timing and note-offs.
// This catches malformed chunk sizes, hanging notes and retrigger ordering.
function read(bytes: Uint8Array) {
  const b = Buffer.from(bytes)
  assert.equal(b.toString('ascii', 0, 4), 'MThd')
  assert.equal(b.readUInt32BE(4), 6)
  assert.equal(b.readUInt16BE(8), 1)
  const ppq = b.readUInt16BE(12)
  let p = 14
  const vlq = () => {
    let n = 0
    for (let i = 0; i < 4; i++) {
      const next = b.readUInt8(p++)
      n = n * 128 + (next & 127)
      if (next < 128) return n
    }
    throw Error('Invalid variable-length quantity')
  }
  const tracks = Array.from({ length: b.readUInt16BE(10) }, () => {
    assert.equal(b.toString('ascii', p, p + 4), 'MTrk')
    const end = p + 8 + b.readUInt32BE(p + 4)
    p += 8
    let tick = 0,
      name = '',
      tempo = 0,
      done = false
    const notes: { start: number; end: number; key: number; channel: number; velocity: number }[] = []
    const active = new Map<number, number>()
    while (p < end) {
      tick += vlq()
      const status = b[p++]
      if (status === 0xff) {
        const type = b[p++],
          n = vlq()
        if (type === 3) name = b.toString('utf8', p, p + n)
        if (type === 0x51) tempo = b.readUIntBE(p, n)
        if (type === 0x58) assert.deepEqual([...b.subarray(p, p + n)], [4, 2, 24, 8])
        if (type === 0x2f) {
          assert.equal(n, 0)
          assert.equal(p, end)
          done = true
        }
        p += n
        continue
      }
      const channel = (status & 15) + 1,
        key = b[p++],
        velocity = b[p++]
      assert.ok(key < 128 && velocity < 128)
      const id = channel * 128 + key
      if ((status & 240) === 0x90 && velocity) {
        assert.equal(active.has(id), false)
        active.set(id, notes.length)
        notes.push({ start: tick, end: 0, key, channel, velocity })
      } else {
        assert.equal(status & 240, 0x80)
        const note = notes[active.get(id)!]
        assert.ok(note.start < tick)
        note.end = tick
        active.delete(id)
      }
    }
    assert.equal(active.size, 0)
    assert.ok(done)
    return { name, tempo, notes, tick }
  })
  assert.equal(p, b.length)
  return { ppq, tracks }
}

test('Type 1 MIDI exports Rubber Choir with a tempo map, four editable parts and a common loop end', () => {
  const s = create()
  const { ppq, tracks } = read(midiFile(s))
  assert.equal(ppq, 960)
  assert.deepEqual(
    tracks.map((t) => t.name),
    ['Tempo', 'Bass', 'Hits', 'Chords', 'Reply'],
  )
  const [tempo, bass, hits, chords, reply] = tracks
  assert.equal(tempo.tempo, Math.round(60000000 / s.bpm))
  assert.ok(tracks.every((t) => t.tick === ppq * s.hits.length))
  assert.ok(bass.notes.length && bass.notes.every((n) => n.channel === 1))
  assert.ok(hits.notes.length && hits.notes.every((n) => n.channel === 10 && n.key === 36))
  assert.equal(chords.notes.length, 3 * s.harmony.regions.length)
  assert.ok(chords.notes.every((n) => n.channel === 2 && n.end - n.start === 4 * ppq))
  assert.ok(reply.notes.every((n) => n.channel === 3))
  const cue = s.hits.findIndex((h) => h.action === 'reply')
  assert.deepEqual(
    reply.notes.map((n) => n.start - cue * ppq),
    [0, 240, 400, 640],
  )
  assert.equal(
    bass.notes.some((n) => n.start === cue * ppq),
    false,
  )
})

test('Reply follows offset lead-ins, offbeats, registers and silent cues', () => {
  const s = create()
  const cue = s.hits.findIndex((h) => h.action === 'reply')
  s.hits[cue - 1].offset = 24
  s.hits[cue].offset = 48
  s.support.phrase = 'lead'
  const pluck = replyNotes(s)
  assert.equal(pluck[0].start, cue - 1 + 0.25)
  assert.equal(pluck[1].start, pluck[0].start + 1.25 / 4)
  s.support.timbre = 'reed'
  assert.deepEqual(
    replyNotes(s).map((n) => n.key),
    pluck.map((n) => n.key - 12),
  )
  s.support.phrase = 'offbeat'
  const off = replyNotes(s)
  assert.equal(off.length, s.hits.length)
  assert.equal(off[cue].start, cue + 0.75)
  s.support.pluck = 0
  assert.equal(read(midiFile(s)).tracks[4].notes.length, 0)
})

test('Long MIDI tracks preserve rests, full-length notes and late doubles across large delta times', () => {
  const s = create()
  resize(s, 64)
  s.bpm = 197
  s.hits = s.hits.map((_, i) => hit(i, 'rest'))
  s.hits[0] = hit(0)
  s.hits[1] = hit(1, 'hold')
  s.hits[255] = hit(255, 'double')
  const { ppq, tracks } = read(midiFile(s))
  const [, bass, hits] = tracks
  assert.equal(bass.notes[0].end, 2 * ppq)
  assert.deepEqual(
    hits.notes.map((n) => n.start),
    [0, 255 * ppq, 255.5 * ppq],
  )
  assert.ok(tracks.every((t) => t.tick === 256 * ppq))
  assert.equal(tracks[4].notes.length, 0)
})
