import { validateChain, type Chain } from './chain.ts'
import { frame, ticks } from './engine.ts'

export type Takebook = {
  version: 'zaagdaw/takes-1'
  a: Chain
  b: Chain
  selected: 0 | 1
  favourite: 0 | 1 | null
  beat: number
  reason: string
  objection: string
}

export function sameGrid(a: Chain, b: Chain): boolean {
  return (
    a.scenes.length === b.scenes.length &&
    a.scenes.every(({ score, repeat }, i) => {
      const other = b.scenes[i]
      return (
        repeat === other.repeat &&
        score.sr === other.score.sr &&
        score.bpm === other.score.bpm &&
        score.hits.length === other.score.hits.length
      )
    })
  )
}

// Each repetition reuses the same rendered samples. Round beat boundaries
// relative to its own origin, including the end of the last beat.
function grid(c: Chain) {
  const edges = [0],
    starts = [0]
  for (const { score, repeat } of c.scenes) {
    for (let pass = 0; pass < repeat; pass++) {
      const origin = edges.at(-1)!
      for (let beat = 1; beat <= score.hits.length; beat++)
        edges.push(origin + frame(beat * ticks, score.sr, score.bpm))
    }
    starts.push(edges.length - 1)
  }
  return { edges, starts }
}

export function beatAt(c: Chain, position: number): number {
  const { edges } = grid(c)
  return Math.max(
    0,
    edges.findLastIndex((start, i) => i < edges.length - 1 && start <= position),
  )
}

export function frameAtBeat(c: Chain, beat: number): number {
  const { edges } = grid(c)
  return edges[Math.max(0, Math.min(edges.length - 2, Math.floor(beat) || 0))]
}

export function comparisonRanges(c: Chain) {
  const { edges, starts } = grid(c)
  const last = edges.length - 1
  const ranges = [{ label: 'Full song', start: 0, end: edges[last] }]
  function add(label: string, from: number, to: number) {
    const start = edges[from],
      end = edges[to]
    if (!ranges.some((r) => r.start === start && r.end === end)) ranges.push({ label, start, end })
  }
  const number = (n: number) => String(n).padStart(2, '0')
  c.scenes.forEach(({ score }, i) => add(number(i + 1) + ' · ' + score.name, starts[i], starts[i + 1]))
  for (let i = 1; i < c.scenes.length; i++) {
    const join = starts[i]
    add('Join ' + number(i) + ' → ' + number(i + 1), Math.max(0, join - 8), Math.min(last, join + 8))
  }
  return ranges
}

const fields: (keyof Takebook)[] = ['version', 'a', 'b', 'selected', 'favourite', 'beat', 'reason', 'objection']

export function validateTakebook(x: unknown): Takebook {
  if (
    !x ||
    typeof x !== 'object' ||
    Array.isArray(x) ||
    Object.keys(x).length !== fields.length ||
    !fields.every((key) => Object.hasOwn(x, key))
  )
    throw Error('Invalid takebook fields')
  const book = x as Takebook
  if (book.version !== 'zaagdaw/takes-1') throw Error('Unsupported takebook version')
  if (book.selected !== 0 && book.selected !== 1) throw Error('Select take A or B')
  if (book.favourite !== null && book.favourite !== 0 && book.favourite !== 1)
    throw Error('Choose A, B or no favourite')
  for (const text of [book.reason, book.objection])
    if (typeof text !== 'string' || text.length > 500)
      throw Error('Keep each listening note within 500 characters')
  // Validation migrates older voices in place. Clone separately even if a
  // new book starts with the same project in both slots.
  const a = validateChain(structuredClone(book.a))
  const b = validateChain(structuredClone(book.b))
  if (!sameGrid(a, b)) throw Error('Match scene lengths, tempo, repeats and sample rate to compare takes')
  if (!Number.isInteger(book.beat) || book.beat < 0 || book.beat >= grid(a).edges.length - 1)
    throw Error('Choose a whole beat inside the song')
  return { ...book, a, b }
}
