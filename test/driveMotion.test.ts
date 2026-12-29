import test from 'node:test'
import assert from 'node:assert/strict'
import { render, slice } from '../src/engine.ts'
import type { Drive } from '../src/grind.ts'
import { create, hit, resize } from '../src/score.ts'
import { defaultVoice } from '../src/voice.ts'

const wet = ['upper', 'band', 'joint'] as const
const flat = (x: number) => ({ points: [x, x], fade: 0 })
const turn = { points: [0.5, 0.96, 0.5, 0.04, 0.5], fade: 0 }

function bar(routing: Drive['routing']) {
  const s = create()
  resize(s, 1)
  // Integer beat length and identical source PCM force a cache collision
  // when the only difference between hits is a curve inside the beat.
  s.bpm = 200
  s.sr = 48000
  s.slow.depth = 0
  s.hits = Array.from({ length: 4 }, (_, i) => ({ ...hit(i), seed: 123, velocity: 1.25 }))
  s.voice = {
    ...defaultVoice('krach'),
    routing,
    oversample: 2,
    mass: 0.95,
    smack: 0.95,
    pressure: 0,
    emphasis: 0.5,
    air: 0.5,
    mix: 0.375,
    coupling: 0,
  }
  return s
}

function same(a: Float32Array, b: Float32Array, message: string) {
  assert.equal(a.length, b.length)
  assert.ok(
    a.every((x, i) => Object.is(x, b[i])),
    message,
  )
}

function changed(a: Float32Array, b: Float32Array, message: string) {
  assert.equal(a.length, b.length)
  const rms = Math.sqrt(a.reduce((total, x, i) => total + (x - b[i]) ** 2, 0) / a.length)
  assert.ok(Number.isFinite(rms) && rms > 0.001, message + ' RMS difference ' + rms)
}

test('Struck upper and band drive move pre-emphasis, air and body coupling independently of the low', () => {
  for (const route of ['upper', 'band'] as const) {
    const s = bar(route)
    const ref = render(s).dry
    for (const key of ['emphasis', 'air', 'coupling'] as const) {
      s.hits[0].lanes = { [key]: turn }
      const drawn = render(s).dry
      const label = route + ' ' + key
      for (const stem of ['front', 'body', 'bus'] as const)
        same(ref[stem], drawn[stem], label + ' leaked into ' + stem)
      changed(slice(ref.upper, s, 0, 1), slice(drawn.upper, s, 0, 1), label)
      same(slice(ref.upper, s, 1, 4), slice(drawn.upper, s, 1, 4), label + ' crossed the next attack')
    }
  }
})

test('Joint drive reuses identical hits without aliasing curves with matching endpoints and midpoints', () => {
  const s = bar('joint')
  s.voice.pressure = 0.4
  const center = flat(0.5)
  const plain = { emphasis: center, air: center }
  s.hits[0].lanes = plain
  s.hits[1].lanes = { ...plain, emphasis: turn }
  s.hits[2].lanes = { ...plain, air: turn }
  s.hits[3].lanes = plain
  const first = render(s).dry
  for (const stem of ['front', 'body', 'upper'] as const) {
    for (let i = 1; i < 4; i++)
      same(slice(first[stem], s, 0, 1), slice(first[stem], s, i, i + 1), 'joint changed source ' + stem)
  }
  const [a, b, c, d] = s.hits.map((_, i) => slice(first.bus, s, i, i + 1))
  changed(a, b, 'pre-emphasis')
  changed(a, c, 'air')
  changed(b, c, 'pre-emphasis vs air')
  same(a, d, 'plain repeat')
  s.hits[1].lanes = { ...plain, air: turn }
  s.hits[2].lanes = { ...plain, emphasis: turn }
  const second = render(s).dry.bus
  same(c, slice(second, s, 1, 2), 'reordered air')
  same(b, slice(second, s, 2, 3), 'reordered pre-emphasis')
})

test('Pressure moves the post-gate difference only and follows the shared or drawn wet amount', () => {
  for (const route of wet) {
    const s = bar(route)
    const ref = render(s).dry
    s.hits[0].lanes = { pressure: turn }
    s.hits[1].lanes = { pressure: turn, mix: flat(s.voice.mix) }
    s.hits[2].lanes = { pressure: flat(0) }
    const drawn = render(s).dry
    for (const stem of ['front', 'body', 'upper'] as const)
      same(ref[stem], drawn[stem], route + ' pressure changed ' + stem)
    const active = slice(drawn.bus, s, 0, 1)
    changed(slice(ref.bus, s, 0, 1), active, route + ' pressure')
    // The static mix is multiplied before upsampling the pressure curve,
    // whereas a drawn mix is multiplied at the waveshaper rate.
    const withMix = slice(drawn.bus, s, 1, 2)
    assert.ok(
      active.every((x, i) => Math.abs(x - withMix[i]) < 1e-7),
      route + ' shared vs drawn mix',
    )
    same(slice(ref.bus, s, 2, 4), slice(drawn.bus, s, 2, 4), route + ' pressure carried into another hit')
  }
})

test('Dry routing and zero drawn mix bypass all struck drive motion', () => {
  const s = bar('dry')
  s.voice.pressure = 0.6
  const ref = render(s).dry
  const lanes = {
    pressure: turn,
    emphasis: turn,
    air: turn,
    coupling: turn,
    drive: turn,
    bias: turn,
    fold: turn,
  }
  for (const route of ['dry', ...wet] as const) {
    s.voice.routing = route
    for (const h of s.hits) h.lanes = { ...lanes, mix: route === 'dry' ? turn : flat(0) }
    const drawn = render(s).dry
    for (const stem of ['front', 'body', 'upper', 'bus'] as const)
      same(ref[stem], drawn[stem], route + ' bypass changed ' + stem)
  }
})

test('Continuous coupling acts on the upper oscillator even before drive, preserving the dry low', () => {
  const s = bar('dry')
  s.voice.surge = 0.8
  const ref = render(s).dry
  s.hits[0].lanes = { pressure: turn, emphasis: turn, air: turn }
  const bypass = render(s).dry
  same(ref.upper, bypass.upper, 'dry shelves')
  same(ref.bus, bypass.bus, 'dry pressure')
  s.hits[0].lanes = { coupling: turn }
  const moving = render(s).dry
  changed(ref.upper, moving.upper, 'continuous coupling')
  same(ref.body, moving.body, 'continuous low')
  same(ref.bus, moving.bus, 'continuous dry bus')
})
