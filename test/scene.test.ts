import test from 'node:test'
import assert from 'node:assert/strict'
import { create, hit, lanes, patterns, resize, swerve, validate, type Score } from '../src/score.ts'
import { decode, encode, frame, printRange, render, schedule, slice, ticks } from '../src/engine.ts'
import { experiment } from '../src/trials.ts'
import { propose } from '../src/harmony.ts'

const sound = (x: Float32Array) => x.some((v) => Math.abs(v) > 0.001)
const same = (a: Float32Array, b: Float32Array) =>
  a.length === b.length &&
  Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength))

function bare() {
  const s = create(5)
  s.routes.forEach((r) => (r.enabled = false))
  s.slow.depth = 0
  s.master = 0
  s.safety = false
  return s
}

test('absolute tick to frame conversion stays within half a sample through 64 bars', () => {
  for (const sr of [44100, 48000])
    for (const bpm of [100, 137, 167, 180, 193, 211, 250]) {
      const divisor = ticks * bpm
      for (let t = 0; t <= ticks * 4 * 64; t++) {
        // Integer cross-products avoid any floating-point tolerance on this bound.
        assert.ok(2 * Math.abs(frame(t, sr, bpm) * divisor - t * 60 * sr) <= divisor)
      }
    }
})

test('all presets validate after JSON round trip and schedule edited offsets on the beat grid', () => {
  for (let index = 0; index < patterns.length; index++) {
    const s = create(index)
    s.sr = 44100
    s.bpm = 191
    s.hits.forEach((h, i) => {
      h.offset = (i * 19) % 73
    })
    const restored = validate(JSON.parse(JSON.stringify(s)))
    assert.deepEqual(restored, s)
    const events = schedule(restored)
    for (const [i, e] of events.entries()) {
      assert.equal(e.id, s.hits[i].id)
      assert.equal(e.start, frame(i * ticks + s.hits[i].offset, s.sr, s.bpm))
      assert.equal(e.start + e.frames, frame((i + 1) * ticks, s.sr, s.bpm))
      assert.ok(e.frames > 0)
      if (i) assert.ok(e.start >= events[i - 1].start + events[i - 1].frames)
    }
  }
})

test('gesture edits affect the selected upper sound while attack and body cancel exactly', () => {
  const s = bare()
  s.hits[5].action = 'turn'
  const a = render(s)
  s.voice.curve = [0.95, 0.1, 0.94, 0.13]
  const b = render(s)
  for (const lane of ['front', 'body'] as const) assert.ok(same(a.stems[lane], b.stems[lane]), lane)
  const top = (r: typeof a, i: number) => slice(r.stems.upper, s, i, i + 1)
  assert.ok(!same(top(a, 5), top(b, 5)), 'moving the drawn turn must audibly change the render')
  for (const i of [0, 4, 6, 15]) assert.ok(same(top(a, i), top(b, i)))
  s.hits[5].curve = [0.1, 0.4, 0.7, 1]
  const c = render(s)
  assert.ok(!same(top(c, 5), top(b, 5)))
  s.voice.curve = [0, 0, 0, 0]
  assert.ok(same(render(s).out, c.out), 'a per-event shape overrides the global shape')
})

test('a source swap changes only its hit and the original survives render-cache reuse', () => {
  const s = bare()
  const a = render(s)
  s.hits[7].source = 'krach'
  const b = render(s)
  assert.ok(same(slice(a.out, s, 0, 7), slice(b.out, s, 0, 7)))
  assert.ok(!same(slice(a.out, s, 7, 8), slice(b.out, s, 7, 8)))
  assert.ok(same(slice(a.out, s, 8, 16), slice(b.out, s, 8, 16)))
  s.hits[7].source = 'patch'
  assert.ok(same(render(s).out, a.out))
})

test('holds, rolls, and full doubles have different front and low retrigger policies', () => {
  const s = bare()
  resize(s, 2)
  for (const [i, action] of (
    ['plain', 'upper', 'front', 'double', 'plain', 'hold', 'cut', 'rest'] as const
  ).entries()) {
    s.hits[i] = hit(i, action)
    s.hits[i].curve = [0.5, 0.5, 0.5, 0.5]
  }
  const a = render(s)
  const get = (lane: 'front' | 'upper' | 'body', i: number) => slice(a.stems[lane], s, i, i + 1)
  assert.ok(same(get('body', 0), get('body', 1)), 'upper roll must not restart the low phase')
  assert.ok(same(get('body', 0), get('body', 2)), 'front roll must not restart the low phase')
  assert.ok(same(get('front', 0), get('front', 1)))
  assert.ok(same(get('upper', 0), get('upper', 2)))
  assert.ok(!same(get('upper', 0), get('upper', 1)))
  assert.ok(!same(get('front', 0), get('front', 2)))
  assert.ok(!same(get('body', 0), get('body', 3)))
  assert.ok(!sound(get('front', 5)) && sound(get('body', 5)), 'hold continues without a fresh attack')
  assert.ok(!sound(slice(a.out, s, 6.5, 8)), 'short cut and rest leave empty space')
  assert.ok(same(slice(a.out, s, 6, 6.3), slice(a.out, s, 0, 0.3)), 'cut keeps the same front')
})

test('a gap in the low stem stays empty through the auxiliary sub and the next attack returns', () => {
  const s = create(0)
  s.hits[6].action = 'hollow'
  s.hits[7].action = 'reply'
  const a = render(s)
  for (const k of ['body', 'sub'] as const) {
    assert.ok(!sound(slice(a.stems[k], s, 6, 8)), k)
    assert.ok(sound(slice(a.stems[k], s, 8, 9)), k)
  }
  assert.ok(sound(slice(a.stems.pluck, s, 7, 8)))
  assert.ok(sound(slice(a.stems.upper, s, 6, 7)))
  assert.ok(sound(slice(a.stems.front, s, 8, 8.1)))
})

test('a dragged tail can cross the loop seam without retriggering the front or low', () => {
  const s = bare()
  const a = render(s)
  s.hits[15].action = 'drag'
  const b = render(s)
  const before = (x: Float32Array) => slice(x, s, 0, 15)
  assert.ok(same(before(a.stems.front), before(b.stems.front)))
  assert.ok(same(before(a.stems.body), before(b.stems.body)))
  assert.ok(!same(slice(a.stems.upper, s, 0, 0.45), slice(b.stems.upper, s, 0, 0.45)))
  assert.ok(same(slice(a.out, s, 0.55, 15), slice(b.out, s, 0.55, 15)))
})

test('owned sample bypass survives JSON, sample-rate conversion and clipping-free rendering', () => {
  const s = bare()
  resize(s, 1)
  const pcm = Float32Array.from([0, 0.5, -0.25, 1.24, -0.03, 0])
  const clip = encode(pcm, 48000, 'transient')
  s.clip = JSON.parse(JSON.stringify(clip))
  s.hits = [hit(0), hit(1, 'rest'), hit(2, 'rest'), hit(3, 'rest')]
  s.hits[0].source = 'sample'
  const r = render(s)
  assert.ok(same(r.out.subarray(0, pcm.length), pcm))
  assert.ok(!r.out.subarray(pcm.length).some(Boolean))
  assert.ok(same(decode(clip, 48000), pcm))
  const at44 = decode(clip, 44100)
  assert.equal(at44.length, Math.round((pcm.length * 44100) / 48000))
  assert.ok(at44.every(Number.isFinite))
  assert.throws(() => decode(encode(new Float32Array([NaN]), 48000, 'bad'), 48000), /finite/)
})

test('the four-bar return, one-shot seek and irregular read sizes all use the same PCM', () => {
  for (const sr of [44100, 48000]) {
    const s = create()
    s.sr = sr
    s.bpm = 187
    const a = render(s)
    const full = printRange(a.out, s, true)
    assert.equal(full.length, frame(20 * ticks, sr, 187))
    assert.ok(same(full.subarray(0, a.out.length), a.out))
    assert.ok(same(full.subarray(a.out.length), a.out.subarray(0, full.length - a.out.length)))
    const byHit = new Float32Array(a.out.length)
    for (const [i] of s.hits.entries()) {
      const pcm = slice(a.out, s, i, i + 1)
      const pos = frame(i * ticks, sr, s.bpm)
      for (let p = 0; p < pcm.length;) {
        const end = p + (p % 2 ? 128 : 769)
        byHit.set(pcm.subarray(p, end), pos + p)
        p = end
      }
    }
    assert.ok(same(byHit, a.out))
  }
})

test('16-bar intervention and locked landing survive save and reopen at a non-round tempo', () => {
  const s = create(1)
  const landing = s.fill.land
  assert.equal(landing, 48)
  assert.equal(s.harmony.regions[landing / 4].locked, true)
  const a = render(s)
  const b = render(validate(JSON.parse(JSON.stringify(s))))
  for (const lane of lanes) assert.ok(same(a.stems[lane], b.stems[lane]), lane)
  assert.ok(same(a.out, b.out))
  assert.equal(a.out.length, frame(64 * ticks, s.sr, s.bpm))
  assert.equal(a.marker.indexOf(1), frame(landing * ticks, s.sr, s.bpm))
  assert.ok(a.peak > 0.1 && a.peak < 1)
  const original = structuredClone(s.hits[landing])
  s.hits[45].locked = true
  const pinned = structuredClone(s.hits[45])
  swerve(s, 'surprise')
  assert.deepEqual(s.hits[45], pinned)
  assert.deepEqual(s.hits[landing], original)
  const c = render(s)
  for (const k of ['front', 'body'] as const) {
    assert.ok(same(slice(c.stems[k], s, landing, 64), slice(a.stems[k], s, landing, 64)))
  }
  const next = propose(s.harmony, 5)
  assert.deepEqual(next.regions[12], s.harmony.regions[12])
})

test('linked and detour comparisons share their note inventory, prefix, approach and landing', () => {
  const a = experiment('link', 0),
    b = experiment('link', 1)
  const bends = (s: Score) => s.hits.map((h) => h.bend).sort((x, y) => x - y)
  assert.deepEqual(bends(a), bends(b))
  assert.notDeepEqual(a.hits, b.hits)
  assert.deepEqual(a.hits.slice(0, 13), b.hits.slice(0, 13))
  assert.deepEqual(a.hits.at(-1), b.hits.at(-1))
  const A = render(a),
    B = render(b)
  assert.ok(same(slice(A.out, a, 0, 13), slice(B.out, b, 0, 13)))
  assert.ok(same(slice(A.out, a, 15, 16), slice(B.out, b, 15, 16)))
  assert.ok(!same(slice(A.out, a, 13, 15), slice(B.out, b, 13, 15)))
})

test('separate seed changes randomize reply placement and content independently', () => {
  const variation = (positionSeed: number, contentSeed: number) => {
    const s = bare()
    s.fill = { from: 0, to: 15, land: 16, positionSeed, contentSeed }
    s.hits[14].locked = true
    swerve(s, 'surprise')
    const changed = s.hits.filter((h) => h.action !== 'plain')
    assert.equal(changed.length, 1)
    assert.ok(changed[0].id !== 'h14' && changed[0].id !== 'h0')
    return changed[0]
  }
  const placements = new Set<string>(),
    contents = new Set<string>()
  const base = variation(0, 0)
  for (let i = 1; i < 32; i++) {
    const a = variation(i, 0),
      b = variation(0, i)
    assert.equal(a.action, base.action)
    assert.equal(b.id, base.id)
    placements.add(a.id)
    contents.add(b.action)
  }
  assert.ok(placements.size > 1 && contents.size > 1)
})

test('revoicing changes the audible upper response on a pedal without changing the body', () => {
  const original = render(experiment('harmony', 0))
  const following = render(experiment('harmony', 1))
  const voiced = render(experiment('harmony', 2))
  assert.ok(same(original.stems.body, voiced.stems.body))
  assert.ok(same(original.stems.front, voiced.stems.front))
  assert.ok(!same(original.stems.body, following.stems.body))
  assert.ok(!same(original.stems.upper, voiced.stems.upper))
  const s = bare()
  s.voice.mode = 'retune'
  s.harmony.regions.forEach((r) => {
    r.inversion = 0
  })
  const a = render(s)
  s.harmony.regions[2].symbol = 'Cm'
  const b = render(s)
  assert.ok(same(a.stems.body, b.stems.body))
  assert.ok(!same(slice(a.out, s, 8, 12), slice(b.out, s, 8, 12)))
  assert.ok(same(slice(a.out, s, 0, 8), slice(b.out, s, 0, 8)))
  assert.ok(same(slice(a.out, s, 12, 16), slice(b.out, s, 12, 16)))
})

test('memory controls contain the same rough answer with only the preceding cue changed', () => {
  const s = experiment('memory', 0)
  const cold = render(s),
    matching = render(experiment('memory', 1)),
    wrong = render(experiment('memory', 2))
  const cue = (x: Float32Array) => slice(x, s, 13, 14)
  assert.ok(!sound(cue(cold.out)) && sound(cue(matching.out)) && sound(cue(wrong.out)))
  assert.ok(!same(cue(matching.out), cue(wrong.out)))
  for (const { out } of [matching, wrong]) {
    assert.ok(same(slice(cold.out, s, 0, 13), slice(out, s, 0, 13)))
    assert.ok(same(slice(cold.out, s, 14, 16), slice(out, s, 14, 16)))
  }
})

test('invalid variation windows do not partially rewrite the phrase', () => {
  const s = create()
  s.hits[13].locked = true
  const before = structuredClone(s)
  assert.throws(() => swerve(s, 'linked'), /four unlocked/)
  assert.deepEqual(s, before)
})

test('score validation rejects unknown controls, duplicate IDs, impossible pins and corrupt data', () => {
  const invalid: ((s: Score) => void)[] = [
    (s) => Object.assign(s.voice, { invisibleGain: 12 }),
    (s) => {
      s.sr = 8000
    },
    (s) => {
      s.bpm = 0
    },
    (s) => {
      s.hits[0].id = s.hits[1].id
    },
    (s) => {
      s.hits[0].source = 'sample'
    },
    (s) => {
      s.hits[0].offset = -1
    },
    (s) => {
      s.hits[3].curve = [0.1, NaN, 0.3, 0.5]
    },
    (s) => {
      s.hits.push(hit(16))
    },
    (s) => {
      s.routes[0].depth = Infinity
    },
    (s) => {
      s.levels.front = NaN
    },
    (s) => {
      s.fill.land = 0
    },
    (s) => {
      s.harmony.regions[0].pin = [41, 53, 60]
    },
    (s) => {
      s.support.motif[2] = 7.8
    },
    (s) => {
      s.support.motif = []
    },
  ]
  for (const breakIt of invalid) {
    const s = create()
    breakIt(s)
    assert.throws(() => validate(s))
  }
})
