import assert from 'node:assert/strict'
import test from 'node:test'
import { validateChain } from '../src/chain.ts'
import { crosscurrent } from '../src/crosscurrent.ts'
import { frame, render, ticks } from '../src/engine.ts'

test('Crosscurrent opens as an independent 35-second score with a displaced hook and a missing cadence', () => {
  const c = crosscurrent()
  assert.equal(c.name, 'Crosscurrent')
  assert.deepEqual(validateChain(JSON.parse(JSON.stringify(c))), c)
  assert.equal(c.scenes.length, 7)
  for (const { repeat, score: s } of c.scenes) {
    assert.equal(s.bpm, 192)
    assert.equal(repeat * frame(s.hits.length * ticks, s.sr, s.bpm), 5 * s.sr)
    assert.equal(s.clip, null)
    assert.ok(s.bind && s.bind.length >= 2)
  }
  const [intro, , , , gap, returnLow, home] = c.scenes.map((e) => e.score)
  const hook = intro.hits.slice(0, 4)
  assert.deepEqual(
    hook.map((h) => h.upperPitch),
    [0, 0, 7, 10],
  )
  assert.deepEqual(
    home.hits.slice(0, 4).map((h) => h.upperPitch),
    hook.map((h) => h.upperPitch),
  )
  assert.ok(hook.every((h) => h.bend === 0 && h.attack && h.body > 0))
  assert.equal(intro.voice.color, 'zaag')
  assert.equal(returnLow.voice.color, 'krach')
  assert.ok(returnLow.hits[0].pinAttack)
  assert.ok(gap.hits.slice(11, 14).every((h) => h.action === 'rest'))
  assert.ok(gap.hits.slice(14).every((h) => h.body === 0))
  // Editing one visit must not change another occurrence of the hook.
  const value = home.hits[0].gesture!.grit[1]
  intro.hits[0].gesture!.grit[1] = 0
  assert.equal(home.hits[0].gesture!.grit[1], value)
  assert.equal(crosscurrent().scenes[0].score.hits[0].gesture!.grit[1], value)
})

test('Crosscurrent automates Bind inside a single twelve-beat krach without restarting the body', () => {
  const s = crosscurrent().scenes[3].score
  const at = (beat: number) => frame(beat * ticks, s.sr, s.bpm)
  assert.equal(s.hits[0].action, 'turn')
  assert.ok(s.hits.slice(1, 12).every((h) => h.action === 'hold'))
  const performed = render(s).dry
  const free = structuredClone(s)
  free.bind = [{ beat: 0, value: s.bind![0].value }]
  const fixed = render(free).dry
  assert.deepEqual(performed.body, fixed.body)
  assert.deepEqual(performed.front, fixed.front)
  assert.ok(performed.front.subarray(at(1), at(12)).every((x) => x === 0))
  for (let beat = 0; beat < 12; beat++)
    assert.ok(performed.body.subarray(at(beat), at(beat + 1)).some((x) => Math.abs(x) > 0.01))
  let energy = 0
  for (let i = at(5); i < at(8); i++) energy += (performed.upper[i] - fixed.upper[i]) ** 2
  assert.ok(energy / (at(8) - at(5)) > 1e-5)
})
