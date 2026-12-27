import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderChain, validateChain, type Chain } from '../src/chain.ts'
import { frame, render, encode, ticks } from '../src/engine.ts'
import { create, resize } from '../src/score.ts'

function pair(): Chain {
  const scenes = [193, 157].map((bpm) => {
    const score = create(5)
    resize(score, 1)
    score.bpm = bpm
    score.sr = 44100
    score.hits.forEach((h) => (h.action = 'rest'))
    return { score, repeat: 1, transition: 'cut' as const }
  })
  return { version: 'zaagdaw/chain-1', name: 'Two scenes', scenes }
}

test('chain entries retain their own tempo and repeat counts with one start per entry', () => {
  const c = pair()
  c.scenes[0].repeat = 3
  c.scenes[1].repeat = 2
  for (const { score } of c.scenes) score.hits[1].action = 'turn'
  const original = structuredClone(c)
  const { starts, out, sr } = renderChain(c)
  const [a, b] = c.scenes.map((x) => render(x.score).out)
  assert.deepEqual(starts, [0, a.length * 3])
  assert.equal(sr, 44100)
  assert.equal(out.length, 3 * a.length + 2 * b.length)
  assert.deepEqual(out.slice(a.length, 2 * a.length), a)
  assert.deepEqual(out.slice(-b.length), b)
  assert.deepEqual(c, original)
})

test('a drag carries the actual wrapped upper to a new tempo exactly once', () => {
  const c = pair(),
    a = c.scenes[0],
    b = c.scenes[1]
  a.score.hits[3].action = 'drag'
  a.repeat = b.repeat = 2
  const loop = render(a.score).out
  const n = frame(4.48 * ticks, 44100, a.score.bpm) - loop.length
  assert.ok(loop.subarray(0, n).some((x) => Math.abs(x) > 0.01))
  const cut = renderChain(c)
  assert.ok(cut.out.subarray(0, n).every((x) => x === 0))
  assert.deepEqual(cut.out.slice(loop.length, loop.length + n), loop.slice(0, n))
  assert.ok(cut.out.subarray(cut.starts[1] - 1).every((x) => x === 0))
  a.transition = 'carry'
  const carried = renderChain(c)
  const start = carried.starts[1]
  assert.deepEqual(carried.starts, cut.starts)
  assert.deepEqual(carried.out.slice(start, start + n), loop.slice(0, n))
  assert.ok(carried.out.subarray(start + n).every((x) => x === 0))
  assert.equal(carried.out[start - 1], loop.at(-1))
})

test('sample carry crosses into the next scene while a cut releases before its downbeat', () => {
  const c = pair(),
    a = c.scenes[0],
    s = a.score
  s.clip = encode(new Float32Array(44100).fill(0.25), 44100, 'owned constant')
  Object.assign(s.hits[3], { action: 'drag', source: 'sample', offset: 24 })
  const cut = renderChain(c)
  const start = cut.starts[1]
  assert.equal(cut.out[start - 1], 0)
  assert.ok(cut.out[start - 48] > cut.out[start - 2])
  a.transition = 'carry'
  const carried = renderChain(c)
  assert.ok(carried.out[start] > 0.1)
  assert.equal(carried.out[start], carried.out[start - 1])
  assert.equal(carried.out.at(-1), 0)
})

test('chain validation rejects invalid nested scores, rates, repetitions and excessive lengths', () => {
  const c = pair()
  assert.equal(validateChain(c), c)
  for (const repeat of [0, 1.5, 9, NaN])
    assert.throws(() => renderChain({ ...c, scenes: [{ ...c.scenes[0], repeat }] }))
  assert.throws(() => validateChain({ ...c, scenes: [] }))
  assert.throws(() => validateChain({ ...c, scenes: Array(17).fill(c.scenes[0]) }))
  c.scenes[1].score.sr = 48000
  assert.throws(() => validateChain(c), /sample rate/)
  c.scenes[1].score.sr = 44100
  resize(c.scenes[0].score, 16)
  c.scenes[0].repeat = 6
  assert.equal(validateChain({ ...c, scenes: [c.scenes[0]] }).scenes[0].repeat, 6)
  assert.throws(() => validateChain(c), /96 bars/)
  c.scenes[0].repeat = 3
  c.scenes[0].score.bpm = 0
  assert.throws(() => validateChain(c))
})

test('a carried sample sums before destination safety and never leaks into later repeats', () => {
  const c = pair()
  for (const scene of c.scenes) {
    scene.score.clip = encode(new Float32Array(44100).fill(0.7), 44100, 'constant')
    scene.score.master = 0
    scene.score.slow.depth = 0
  }
  const [a, b] = c.scenes
  Object.assign(a.score.hits[3], { action: 'drag', source: 'sample' })
  Object.assign(b.score.hits[0], { action: 'plain', source: 'sample' })
  a.transition = 'carry'
  b.repeat = 2
  const safe = renderChain(c),
    start = safe.starts[1],
    again = start + (safe.out.length - start) / 2
  assert.ok(safe.out[start + 100] > 0.89 && safe.out[start + 100] <= 0.911)
  assert.ok(Math.abs(safe.out[again + 100] - 0.7) < 1e-6)
  assert.equal(safe.out[again], 0)
  b.score.safety = false
  const raw = renderChain(c)
  assert.ok(Math.abs(raw.out[start + 100] - 1.4) < 1e-6)
})
