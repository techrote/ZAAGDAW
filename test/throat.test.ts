import assert from 'node:assert/strict'
import test from 'node:test'
import { render, slice } from '../src/engine.ts'
import { create, hit, resize, validate, type Score } from '../src/score.ts'
import { defaultVoice, synthesize } from '../src/voice.ts'

function heldBar() {
  const score = create(7)
  resize(score, 1)
  score.hits = [hit(0, 'turn'), hit(1, 'hold'), hit(2, 'hold'), hit(3, 'hold')]
  score.voice.impact = 0.7
  score.hits[0].upperPitch = -3
  return score
}

test('0.3 projects retain their render, striker and pitch on loading the five missing controls', () => {
  const current = heldBar()
  const added = ['throat', 'flow', 'pulseRatio', 'diction', 'chop']
  const saved = JSON.stringify(current, (k, v) => (added.includes(k) ? undefined : v))
  const old: Score = JSON.parse(saved)
  assert.deepEqual(render(old).out, render(current).out)
  assert.deepEqual(old, current)
})

test('voice and hit controls are bounded and pulse ratio has five exact options', () => {
  const s = heldBar()
  const check = (set: (n: number) => void, valid: number[], invalid: number[]) => {
    for (const x of [...invalid, NaN, Infinity]) {
      set(x)
      assert.throws(() => validate(s))
    }
    for (const x of valid) {
      set(x)
      validate(s)
    }
  }
  for (const key of ['throat', 'flow'] as const) check((x) => (s.voice[key] = x), [0, 0.4, 1], [-0.01, 1.01])
  for (const key of ['diction', 'chop'] as const) check((x) => (s.hits[1][key] = x), [0, 0.4, 1], [-0.01, 1.01])
  check((x) => (s.voice.pulseRatio = x), [0.5, 1, 1.5, 2, 3], [0, 0.75, 1.1, 2.5, 4])
})

for (const sr of [44100, 48000]) {
  test('throat, flow and pulse ratio independently move only the upper at ' + sr + ' Hz', () => {
    const beat = Math.round(sr * 0.25)
    const p = { frames: beat + 137, beatFrames: beat, sampleRate: sr, hz: 43.65, chordHz: [], seed: 45 }
    for (const color of ['zaag', 'krach'] as const) {
      const v = { ...defaultVoice(color), mass: 1, pump: 0.9, tear: 0.8, throat: 1, flow: 1, pulseRatio: 1.5 }
      const ref = synthesize(v, p)
      for (const part of Object.values(ref)) assert.ok(part.every(Number.isFinite))
      for (const change of [{ throat: 0 }, { flow: 0 }, { pulseRatio: 3 }]) {
        const edited = synthesize({ ...v, ...change }, p)
        assert.deepEqual(edited.front, ref.front)
        assert.deepEqual(edited.body, ref.body)
        for (const part of Object.values(edited)) assert.ok(part.every(Number.isFinite))
        assert.ok(edited.upper.some((x, i) => Math.abs(x - ref.upper[i]) > 0.01))
      }
    }
  })
}

test('diction can bypass the tract and a chopped hold leaves adjacent beats and cached audio intact', () => {
  const s = heldBar()
  const plain = render(s)
  s.voice.throat = 1
  s.hits[0].diction = 0
  assert.deepEqual(render(s).out, plain.out)
  s.hits[0].diction = 1
  const voiced = render(s)
  assert.notDeepEqual(voiced.dry.upper, plain.dry.upper)
  s.hits[1].chop = 1
  const cut = render(s)
  assert.deepEqual(cut.dry.body, voiced.dry.body)
  assert.deepEqual(cut.dry.front, voiced.dry.front)
  assert.deepEqual(slice(cut.dry.upper, s, 0, 1), slice(voiced.dry.upper, s, 0, 1))
  assert.notDeepEqual(slice(cut.dry.upper, s, 1, 2), slice(voiced.dry.upper, s, 1, 2))
  assert.deepEqual(slice(cut.dry.upper, s, 2, 4), slice(voiced.dry.upper, s, 2, 4))
  s.hits[1].chop = 0
  assert.deepEqual(render(s).out, voiced.out)
})
