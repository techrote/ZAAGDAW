import assert from 'node:assert/strict'
import test from 'node:test'
import { render } from '../src/engine.ts'
import { create, hit, resize } from '../src/score.ts'
import { defaultVoice, synthesize, type Strike, type Voice } from '../src/voice.ts'
import { type InkKey, type InkSpan } from '../src/lanes.ts'
import { localBind } from '../src/voiceMotion.ts'
import { tailSpace } from '../src/punch.ts'

const n = 7680
const note: Strike = {
  sampleRate: 48000,
  frames: n,
  beatFrames: n,
  hz: 50,
  chordHz: [100, 125, 150],
  seed: 55,
}
const patch: Voice = {
  ...defaultVoice('zaag'),
  routing: 'upper',
  pump: 0.53,
  throat: 0.32,
  tear: 0.23,
  focus: 0.21,
  oversample: 1,
}
const stroke = [0.79, 0.12, 0.95, 0.3]
function drawing(key: InkKey, points = stroke, start = 0, end = n): InkSpan {
  return {
    start,
    end,
    durationMs: (end - start) / 48,
    lanes: { [key]: { points, fade: 0 } },
    previous: { [key]: 0.5 },
  }
}
const shared = [
  'mass',
  'tilt',
  'grain',
  'split',
  'tear',
  'motion',
  'follow',
  'focus',
  'pump',
  'whistle',
  'phase',
  'rate',
  'flutter',
  'pulseRatio',
  'flow',
  'bind',
  'fray',
  'coupling',
] as const
const strikes = [
  'sweep',
  'click',
  'clickMs',
  'smack',
  'shove',
  'throat',
  'formant',
  'bloom',
  'duty',
  'curveMs',
  'strike',
  'impact',
  'punch',
] as const
for (const continuous of [false, true]) {
  const name = continuous ? 'Continuous' : 'Struck'
  test(name + ' control drawings reach the oscillator and leave the stored patch untouched', () => {
    const v = continuous ? { ...patch, surge: 0.5 } : { ...patch }
    const copy = structuredClone(v)
    const dry = synthesize(v, note)
    const keys: InkKey[] = [...shared, ...(continuous ? (['surge', 'weave'] as const) : strikes)]
    for (const k of keys) {
      const wet = synthesize(v, { ...note, ink: [drawing(k)] })
      const target =
        k === 'mass'
          ? 'body'
          : ['smack', 'shove', 'impact', 'punch', 'strike', 'click', 'clickMs'].includes(k)
            ? 'front'
            : 'upper'
      assert.ok(wet[target].every(Number.isFinite), k)
      assert.ok(
        wet[target].some((x, i) => Math.abs(x - dry[target][i]) > 1e-5),
        k,
      )
      if (!['sweep', 'mass', 'surge', 'weave', 'pulseRatio'].includes(k))
        assert.deepEqual(wet.body, dry.body, k)
    }
    assert.deepEqual(v, copy)
  })
  test(name + ' changes colour partway through a hold, with no earlier change or bass retrigger', () => {
    const v: Voice = { ...patch, routing: 'dry', ...(continuous ? { surge: 0.75 } : {}) }
    const dry = synthesize(v, note)
    const ink = drawing('grain', stroke, n / 2)
    ink.lanes.tilt = { points: [0.5, 1, 0.1], fade: 23 }
    ink.previous.tilt = v.tilt
    const wet = synthesize(v, { ...note, ink: [ink] })
    assert.deepEqual(wet.upper.subarray(0, n / 2), dry.upper.subarray(0, n / 2))
    assert.ok(wet.upper.some((x, i) => Math.abs(x - dry.upper[i]) > 0.01))
    assert.deepEqual(wet.body, dry.body)
  })
  test(name + ' stacked Hold drawings reach the joint bus while the anchor stays put', () => {
    const s = create()
    resize(s, 1)
    s.hits = [hit(0), hit(1, 'hold'), hit(2, 'rest'), hit(3, 'rest')]
    s.voice = { ...patch, routing: 'joint', oversample: 2, ...(continuous ? { surge: 0.75 } : {}) }
    const dry = render(s).dry
    s.hits[1].lanes = {
      tilt: { points: stroke, fade: 17 },
      rate: { points: [0.6, 1, 0.2], fade: 25 },
      flutter: { points: [0, 0.8, 0.6], fade: 20 },
    }
    const wet = render(s).dry
    assert.deepEqual(wet.body, dry.body)
    for (const k of ['upper', 'bus'] as const)
      assert.ok(
        wet[k].some((x, i) => Math.abs(x - dry[k][i]) > 0.01),
        k,
      )
  })
  test(name + ' changing rates carry through the boundary of adjacent drawings', () => {
    const v: Voice = { ...patch, routing: 'dry', ...(continuous ? { surge: 0.7 } : {}) }
    for (const key of ['rate', 'pulseRatio'] as const) {
      const half = n / 2
      const whole = synthesize(v, { ...note, ink: [drawing(key, [0.25, 0.75], 0, n - 1)] })
      const parts = synthesize(v, {
        ...note,
        ink: [drawing(key, [0.25, 0.5], 0, half), drawing(key, [0.5 + 0.5 / (n - 2), 0.75], half, n - 1)],
      })
      assert.ok(
        whole.upper.every((x, i) => Math.abs(parts.upper[i] - x) < 1e-5),
        key,
      )
    }
  })
}

test('Bind override leaves the underlying sequence active outside its window', () => {
  const bindCurve = new Float32Array(n).fill(0.75)
  const phase = localBind(patch, { ...note, bindCurve, ink: [drawing('bind', [0, 0], 50, 100)] })!
  assert.ok(phase.every((x, i) => x === (i >= 50 && i < 100 ? 0 : 0.75)))
  assert.ok(bindCurve.every((x) => x === 0.75))
})

test('Tail space follows the local release while preserving cached audio and the legacy end shape', () => {
  const source = new Float32Array(n).fill(1)
  const full = new Float32Array(n).fill(1)
  const dry = new Float32Array(n)
  const amount = tailSpace(source, n, 48000, 1)
  assert.deepEqual(tailSpace(source, n, 48000, 0, full), amount)
  assert.deepEqual(tailSpace(source, n, 48000, 1, dry), source)
  assert.equal(amount.at(-1), 0)
  assert.ok(source.every((x) => x === 1))
})
