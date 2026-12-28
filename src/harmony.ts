/** One triad per bar. The attack/body pitch and upper register are independent. */
export type Region = {
  symbol: string
  locked: boolean
  inversion: number // -1 automatic, otherwise the index of the lowest chord tone
  cents: number
  pin: number[] | null // three exact MIDI keys, from low to high
}
export type Harmony = {
  regions: Region[]
  low: number
  high: number
  bass: 'pedal' | 'steps' | 'root' | 'inversion'
  root: number // MIDI anchor for the pedal and for selecting a bass octave
  tuning: number[] // cents by pitch class, starting at C
}
export type Voicing = {
  midi: number[]
  hz: number[]
  bassHz: number
  reason: string
  // A lead-in may use the destination scale even when the current chord differs.
  rising?: number[]
  falling?: number[]
}

const names = 'C Db D Eb E F Gb G Ab A Bb B'.split(' ')
export const chordNames = [...names, ...names.map((n) => n + 'm')]
const mod = (n: number) => ((n % 12) + 12) % 12
const frequency = (m: number) => 440 * 2 ** ((m - 69) / 12)
type Triad = { pc: number; minor: boolean; tones: number[] }

function parse(symbol: string, bar: number): Triad {
  const m = /^([A-Ga-g])([#b♯♭]?)(m?)$/.exec(String(symbol).trim())
  if (!m) throw Error('Bar ' + (bar + 1) + ' needs a triad such as Fm, Db or A.')
  const alter = m[2] ? ('#♯'.includes(m[2]) ? 1 : -1) : 0
  const pc = mod(names.indexOf(m[1].toUpperCase()) + alter)
  return { pc, minor: !!m[3], tones: [pc, mod(pc + (m[3] ? 3 : 4)), mod(pc + 7)] }
}

export function defaultHarmony(bars: number): Harmony {
  if (!Number.isInteger(bars) || bars < 1 || bars > 64) throw Error('Choose 1 to 64 bars.')
  const plan =
    bars <= 4
      ? ['Fm', 'Db', 'C', 'Fm']
      : ['Fm', 'Fm', 'Bbm', 'Db', 'Ab', 'Bbm', 'C', 'Fm', 'Fm', 'Eb', 'Bbm', 'C', 'Fm', 'Gb', 'C', 'Fm']
  const regions = Array.from({ length: bars }, (_, i) => plan[i % plan.length]).map((name, i) => ({
    symbol: i === bars - 1 ? 'Fm' : name,
    locked: i === 0 || i === bars - 1 || (bars === 16 && i === 12),
    inversion: -1,
    cents: 0,
    pin: null,
  }))
  return { regions, low: 48, high: 76, bass: 'pedal', root: 29, tuning: Array(12).fill(0) }
}

function check(h: Harmony) {
  const key = (v: number) => Number.isInteger(v) && v >= 0 && v <= 127
  const cent = (v: number) => Number.isFinite(v) && Math.abs(v) <= 100
  if (!key(h.low) || !key(h.high) || h.high < h.low || !key(h.root))
    throw Error('Check the MIDI register and bass anchor.')
  if (!['pedal', 'steps', 'root', 'inversion'].includes(h.bass)) throw Error('Choose a bass policy.')
  if (!Array.isArray(h.tuning) || h.tuning.length !== 12 || !h.tuning.every(cent))
    throw Error('Supply 12 tuning offsets within ±100 cents.')
  if (!Array.isArray(h.regions) || h.regions.length < 1 || h.regions.length > 64)
    throw Error('Supply one chord per bar, up to 64 bars.')
  for (const [i, r] of h.regions.entries()) {
    if (!r || typeof r.locked !== 'boolean' || ![-1, 0, 1, 2].includes(r.inversion) || !cent(r.cents))
      throw Error('Bar ' + (i + 1) + ' has an invalid lock, inversion or tuning offset.')
    if (r.pin !== null && (!Array.isArray(r.pin) || r.pin.length !== 3 || !r.pin.every(key)))
      throw Error('Bar ' + (i + 1) + ' needs three pinned MIDI keys or no pin.')
  }
}

type Shape = {
  midi: number[]
  tuned: number[]
  cost: number
}

// Only pitch classes in the chord can be used. Candidate generation orders the
// voices strictly, ruling out crossings and doubled tones before the search.
function choices(h: Harmony, r: Region, chord: Triad): Shape[] {
  const center = (h.low + h.high) / 2
  const options: Shape[] = []
  function add(midi: number[]) {
    if (midi[0] < h.low || midi[2] > h.high || midi[0] >= midi[1] || midi[1] >= midi[2]) return
    if (r.inversion !== -1 && midi[0] % 12 !== chord.tones[r.inversion]) return
    if (!chord.tones.every((tone) => midi.some((n) => n % 12 === tone))) return
    const tuned = midi.map((m) => m + (h.tuning[m % 12] + r.cents) / 100)
    const mid = (midi[0] + midi[1] + midi[2]) / 3
    const cost = 0.035 * (mid - center) ** 2 + 0.045 * (midi[2] - midi[0] - 10) ** 2
    options.push({ midi, tuned, cost })
  }
  if (r.pin) {
    add([...r.pin])
  } else {
    const keys: number[][] = chord.tones.map((pc) => {
      const group = []
      for (let n = h.low + mod(pc - h.low); n <= h.high; n += 12) group.push(n)
      return group
    })
    for (const a of keys[0])
      for (const b of keys[1])
        for (const c of keys[2]) {
          add([a, b, c].sort((u, v) => u - v))
        }
  }
  // Keep the full set in ordinary registers. Bound the DP for very wide edits.
  return options.sort((a, b) => a.cost - b.cost).slice(0, 48)
}

function travel(a: Shape, b: Shape) {
  let cost = 0
  for (let i = 0; i < 3; i++) {
    const d = Math.abs(a.tuned[i] - b.tuned[i])
    cost += d + Math.max(0, d - 4) ** 2 * 0.85
    if (a.midi[i] !== b.midi[i] && b.midi.some((n) => n % 12 === a.midi[i] % 12)) cost += 2.75
  }
  return cost
}

/** Exact minimum over the candidate sets including the final-to-first transition.
 * Start at the sparsest bar so an exact pin reduces the loop to one DP pass.
 */
function cycle(sets: Shape[][]) {
  const n = sets.length
  const first = sets.reduce((a, v, i) => (v.length < sets[a].length ? i : a), 0)
  const seq = sets.slice(first).concat(sets.slice(0, first))
  const edges = seq.map((row, i) =>
    row.map((to) => seq[(i + n - 1) % n].map((from) => travel(from, to) + to.cost)),
  )
  let best = Infinity
  const result: Shape[] = Array(n)
  for (let start = 0; start < seq[0].length; start++) {
    let cost = seq[0].map((_, j) => (j === start ? 0 : Infinity))
    const back: number[][] = []
    for (let i = 1; i < n; i++) {
      back[i] = []
      cost = edges[i].map((row, end) => {
        let min = Infinity
        for (let k = 0; k < row.length; k++) {
          const next = cost[k] + row[k]
          if (next < min) {
            min = next
            back[i][end] = k
          }
        }
        return min
      })
    }
    for (let last = 0; last < cost.length; last++) {
      const total = cost[last] + edges[0][start][last]
      if (total >= best) continue
      best = total
      let selected = last
      for (let i = n - 1; i >= 0; i--) {
        result[(i + first) % n] = seq[i][selected]
        if (i) selected = back[i][selected]
      }
    }
  }
  return result
}

export function solve(h: Harmony): Voicing[] {
  check(h)
  const chords = h.regions.map((r, i) => parse(r.symbol, i))
  const path = cycle(
    h.regions.map((r, i) => {
      const options = choices(h, r, chords[i])
      if (!options.length) {
        const cause = r.pin
          ? 'Pinned keys conflict with the triad, inversion or register.'
          : 'Widen the register or set the inversion to automatic.'
        throw Error(
          'Bar ' + (i + 1) + ' (' + r.symbol + ') cannot fit MIDI ' + h.low + '–' + h.high + '. ' + cause,
        )
      }
      return options
    }),
  )
  let bass = h.root + h.tuning[h.root % 12] / 100
  return path.map(({ midi, tuned }, i) => {
    const r = h.regions[i],
      chord = chords[i]
    const tune = (m: number) => m + (h.tuning[m % 12] + r.cents) / 100
    const bassPc = h.bass === 'inversion' ? midi[0] % 12 : chord.pc
    if (h.bass !== 'pedal' && (h.bass !== 'steps' || i % 2 === 0 || i === path.length - 1))
      bass = tune(h.root + mod(bassPc - h.root + 5) - 5)
    const prev = path[(i + path.length - 1) % path.length]
    const held = midi.filter((m, j) => m === prev.midi[j] && tuned[j] === prev.tuned[j]).length
    const moved = tuned.reduce((sum, m, j) => sum + Math.abs(m - prev.tuned[j]), 0)
    const inv = ['Root position', 'First inversion', 'Second inversion'][chord.tones.indexOf(midi[0] % 12)]
    const reason =
      (r.pin ? 'Pinned · ' : '') +
      inv +
      ' · ' +
      held +
      ' held · ' +
      +moved.toFixed(2) +
      ' st travel' +
      (i === 0 ? ' across wrap' : '')
    const scale = (degrees: number[]) => degrees.map((d) => frequency(tune(60 + chord.pc + d)))
    // A rising minor answer uses a raised 6th and 7th. The way down relaxes.
    const rising = scale(chord.minor ? [0, 2, 3, 5, 7, 9, 11, 12] : [0, 2, 4, 5, 7, 9, 11, 12])
    const falling = chord.minor ? scale([0, 2, 3, 5, 7, 8, 10, 12]) : rising
    return { midi, hz: tuned.map(frequency), bassHz: frequency(bass), reason, rising, falling }
  })
}

/** Propose another harmonic path, retaining locks, exact key pins and the landing.
 * Functional weights favour an excursion, a dominant approach, then release.
 */
export function propose(h: Harmony, seed: number): Harmony {
  check(h)
  const regions = h.regions.map((r) => ({ ...r, pin: r.pin ? [...r.pin] : null }))
  const minor = parse(regions[0].symbol, 0).minor
  const palette: [number, boolean, number][] = minor
    ? [
        [0, true, 3],
        [3, false, 2],
        [5, true, 3],
        [7, false, 2],
        [8, false, 3],
        [10, false, 2],
        [1, false, 1],
      ]
    : [
        [0, false, 3],
        [2, true, 2],
        [4, true, 2],
        [5, false, 3],
        [7, false, 3],
        [9, true, 3],
        [10, false, 1],
      ]
  let state = seed | 0
  function draw() {
    state = (state + 0x9e3779b9) | 0
    let value = Math.imul(state ^ (state >>> 16), 0x21f0aaad)
    value = Math.imul(value ^ (value >>> 15), 0x735a2d97)
    return ((value ^ (value >>> 15)) >>> 0) / 4294967296
  }
  let changed = false
  for (let i = 0; i < regions.length - 1; i++) {
    const r = regions[i]
    if (r.locked || r.pin) continue
    const old = parse(r.symbol, i)
    const previous = regions[(i + regions.length - 1) % regions.length]
    const prev = parse(previous.symbol, i)
    const next = parse(regions[i + 1].symbol, i + 1)
    const approach = i + 2 === regions.length || regions[i + 1].locked || !!regions[i + 1].pin
    const pool = []
    let total = 0
    for (const [delta, minor, base] of palette) {
      const pc = mod(h.root + delta),
        symbol = names[pc] + (minor ? 'm' : '')
      if (pc === old.pc && minor === old.minor) continue
      if (!choices(h, r, parse(symbol, i)).length) continue
      let weight = base
      if (pc === prev.pc) weight *= 0.14
      if (mod(pc - prev.pc) === 5) weight *= 1.6
      if (approach && pc === next.pc) weight *= 0.1
      if (approach && mod(pc - next.pc) === 7 && !minor) weight *= 4
      if (i % 4 === 0 && delta === 0) weight *= 2
      total += weight
      pool.push({ symbol, total })
    }
    if (pool.length) {
      const p = draw() * total
      r.symbol = pool.find((x) => p < x.total)!.symbol
      changed = true
    }
  }
  const proposal = { ...h, regions, tuning: [...h.tuning] }
  solve(proposal)
  if (!changed) throw Error('No alternative fits. Unlock a chord before the landing or widen its register.')
  return proposal
}
