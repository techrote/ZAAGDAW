import { frame, schedule, ticks } from './engine.ts'
import { solve } from './harmony.ts'
import type { Score } from './score.ts'
import { replyEvents } from './support.ts'

// Keep the audio engine's rounded sample boundaries. External MIDI carries
// the nominal pitches and accents, leaving vibrato and scoops to the receiver.
export function replyNotes(s: Score) {
  const frames = frame(s.hits.length * ticks, s.sr, s.bpm)
  const beat = (sample: number) => Math.min(s.hits.length, (sample * s.bpm) / (60 * s.sr))
  const events = replyEvents(s.support, solve(s.harmony), schedule(s), frames, s.seed)
  return Array.from(events, (note) => ({
    start: beat(note.start),
    end: beat(note.start + note.length),
    key: Math.max(0, Math.min(127, Math.round(69 + 12 * Math.log2(note.hz / 440)))),
    velocity: Math.max(1, Math.min(127, Math.round(104 * note.gain))),
  }))
}
