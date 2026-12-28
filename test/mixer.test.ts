import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultRoutes, duck, validateRoute, type Lanes, type Route } from '../src/mixer.ts'
import { measure } from '../src/meter.ts'
import { encodeWav } from '../src/wav.ts'

const sr = 48000
const tone = (hz: number, amplitude = 1, rate = sr) =>
  Float32Array.from({ length: rate }, (_, i) => amplitude * Math.sin((i * 2 * Math.PI * hz) / rate))
const silent = () => new Float32Array(sr)
const one = () => silent().fill(1)
const lanes = (): Lanes => ({
  front: one(),
  body: tone(42),
  upper: tone(877),
  bus: silent(),
  pluck: tone(1321),
  pad: tone(220),
  sub: tone(46),
  tick: silent(),
  sample: silent(),
  aux: silent(),
})
const row = (change: Partial<Route> = {}): Route => ({
  detector: 'front',
  target: 'pad',
  band: 'full',
  depth: 6,
  enabled: true,
  attack: 0,
  hold: 0,
  release: 0,
  lookahead: 0,
  ...change,
})
function close(x: number, expected: number, tolerance = 1e-6) {
  assert.ok(Math.abs(x - expected) < tolerance, `${x} outside ${expected} ± ${tolerance}`)
}

test('matrix snapshot is immutable, reversible and leaves unselected lows alone', () => {
  const x = lanes()
  const original = structuredClone(x)
  const routes = defaultRoutes()
  const { lanes: wet, removed, detectors } = duck(x, silent(), routes, sr)
  assert.deepEqual(x, original)
  assert.deepEqual(wet.body, x.body)
  assert.deepEqual(wet.sub, x.sub)
  assert.notDeepEqual(wet.pad, x.pad)
  assert.notDeepEqual(wet.upper, x.upper)
  assert.deepEqual(detectors[1], x.upper)
  for (let i = 0; i < sr; i++) {
    close(wet.pad[i] + removed[0][i] + removed[1][i], x.pad[i])
    close(wet.upper[i] + removed[2][i], x.upper[i])
  }
})

test('silent detector, disabled and zero depth are exact bypasses', () => {
  const x = lanes()
  const effects = [row({ detector: 'tick' }), row({ enabled: false }), row({ depth: 0 })]
  const { lanes: y, removed } = duck(x, silent(), effects, sr)
  assert.deepEqual(y, x)
  removed.forEach((buf) => assert.deepEqual(buf, silent()))
})

test('circular keys use pre-cut inputs and duplicate targets compose in dB', () => {
  const x = lanes()
  x.pad.fill(1)
  const routes = [row({ depth: 36 }), row({ detector: 'pad', target: 'front' }), row()]
  const { lanes: wet, detectors } = duck(x, silent(), routes, sr)
  close(wet.front[0], 10 ** (-6 / 20))
  close(wet.pad[0], 10 ** (-42 / 20))
  assert.deepEqual(detectors[1], x.pad)
})

test('explicit marker lookahead, hold and release are sample-aligned without wrapping the detector', () => {
  const x = lanes()
  x.pad.fill(1)
  const marker = silent()
  marker[960] = 1
  const { lanes: wet, detectors } = duck(
    x,
    marker,
    [row({ detector: 'return', lookahead: 10, hold: 1, release: 1 })],
    sr,
  )
  const gain = 10 ** (-6 / 20)
  assert.deepEqual(detectors[0], marker)
  assert.equal(wet.pad[479], 1)
  close(wet.pad[480], gain)
  close(wet.pad[528], gain)
  close(wet.pad[576], 1 - (1 - gain) / Math.E)
  assert.equal(wet.pad.at(-1), 1)
  // A trigger exactly at the scene origin pre-rolls the envelope only.
  marker.fill(0)
  marker[0] = 1
  const initial = duck(x, marker, [row({ detector: 'return', lookahead: 2, hold: 2 })], sr)
  close(initial.lanes.pad[0], gain)
  assert.equal(initial.lanes.pad[1], 1)
})

test('the optional return pocket ends before both internal and loop-boundary arrivals', () => {
  const x = lanes()
  x.upper.fill(1)
  const key = { ...defaultRoutes()[3], enabled: true }
  for (const rate of [44100, 48000]) {
    for (const frame of [20000, sr - 1]) {
      const marker = silent().fill(1, frame, Math.min(sr, frame + Math.floor(0.008 * rate)))
      const output = duck(x, marker, [key], rate).lanes.upper
      assert.ok(output[frame - Math.round(0.036 * rate)] < 0.16)
      assert.equal(output[frame], 1)
      assert.equal(output[0], 1)
    }
  }
})

test('four complementary bands reassemble a single broadband cut and reject distant bass', () => {
  const x = lanes()
  const bands: Route['band'][] = ['low', 'lowmid', 'mid', 'high']
  x.pad = Float32Array.from(
    { length: sr },
    (_, i) => Math.sin(0.11 * i) + 0.5 * Math.sin(0.03 * i) + Math.sin(0.5 * i),
  )
  const deltas = bands.map((band) => duck(x, silent(), [row({ band })], sr).removed[0])
  const all = duck(x, silent(), [row()], sr).removed[0]
  for (let i = 0; i < sr; i++)
    close(
      deltas.reduce((sum, d) => sum + d[i], 0),
      all[i],
    )
  x.pad = tone(40)
  const mid = duck(x, silent(), [row({ band: 'mid', depth: 36 })], sr)
  assert.ok(mid.removed[0].slice(1000, -1000).every((x) => Math.abs(x) < 0.0001))
})

test('reject malformed routing before processing', () => {
  assert.throws(() => validateRoute(row({ depth: -1 })))
  assert.throws(() => validateRoute(row({ attack: NaN })))
  assert.throws(() => validateRoute(row({ band: 'bogus' as Route['band'] })))
  assert.throws(() => duck(lanes(), new Float32Array(1), [row()], sr))
})

test('programme meter matches 1 kHz calibration and absolute silence floor', () => {
  for (const rate of [44100, 48000]) {
    const r = measure(tone(1000, 0.1, rate), rate)
    close(r.lufs, -23, 0.02)
    close(r.peakDb, -20, 0.001)
    close(r.truePeakDb, -20, 0.02)
    assert.deepEqual(measure(silent(), rate), { lufs: -120, peakDb: -120, truePeakDb: -120 })
    assert.equal(measure(tone(1000, 1e-5, rate), rate).lufs, -120)
  }
  assert.throws(() => measure(Float32Array.of(0, NaN), sr))
})

test('K weighting and relative gate match a four-segment independent FFmpeg check', () => {
  // 1 s per segment. Low-key passages are above the absolute gate but
  // suppressed by the relative gate. FFmpeg ebur128 gives -12.802 LUFS.
  const signal = Float32Array.from({ length: sr * 4 }, (_, i) => {
    const amplitude = [0.5, 0.0002, 0.05, 0.2][Math.floor(i / sr)]
    return amplitude * Math.sin(((i * 2 * Math.PI) / sr) * (i < sr * 2 ? 100 : 3000))
  })
  close(measure(signal, sr).lufs, -12.802, 0.02)
})

test('intersample peaks are detected and short clips zero-extend', () => {
  const signal = Float32Array.from({ length: sr }, (_, i) => 0.8 * Math.cos((i * Math.PI) / 2 + Math.PI / 4))
  const measured = measure(signal, sr)
  assert.ok(measured.truePeakDb > measured.peakDb + 2.6)
  const clip = signal.slice(0, 4127)
  const padded = new Float32Array(sr * 0.4)
  padded.set(clip)
  assert.deepEqual(measure(clip, sr), measure(padded, sr))
  assert.equal(measure(Float32Array.of(1), sr).truePeakDb, 0)
})

test('float WAV preserves unclipped subarray bytes and both INFO and ID3 names', () => {
  const audio = Float32Array.of(7, 1.25, -0.123, -1.75, 0, 8).subarray(1, 5)
  const meta = {
    title: 'Døuble · ' + 'A'.repeat(140),
    artist: 'ZAAGDAW',
    album: 'R1',
    track: 4,
    preset: 'test',
  }
  const bytes = encodeWav(audio, sr, meta)
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const read = (pos: number, n: number) => new TextDecoder().decode(bytes.subarray(pos, pos + n))
  assert.equal(read(0, 4), 'RIFF')
  assert.equal(v.getUint32(4, true), bytes.length - 8)
  assert.equal(read(8, 4), 'WAVE')
  const chunks: Record<string, Uint8Array> = {}
  for (let p = 12; p < bytes.length;) {
    const length = v.getUint32(p + 4, true)
    chunks[read(p, 4)] = bytes.slice(p + 8, p + 8 + length)
    p += 8 + length + (length & 1)
  }
  const fmt = new DataView(chunks['fmt '].buffer)
  assert.equal(fmt.getUint16(0, true), 3)
  assert.equal(fmt.getUint16(2, true), 1)
  assert.equal(fmt.getUint32(4, true), sr)
  assert.equal(fmt.getUint16(14, true), 32)
  assert.equal(new DataView(chunks.fact.buffer).getUint32(0, true), audio.length)
  assert.deepEqual(new Float32Array(chunks.data.buffer), audio)
  const info = new TextDecoder().decode(chunks.LIST)
  const id3 = chunks['id3 ']
  const tags = new TextDecoder().decode(id3)
  const size = (start: number) => id3.slice(start, start + 4).reduce((n, x) => n * 128 + x, 0)
  assert.equal(size(6), id3.length - 10)
  assert.equal(size(14), new TextEncoder().encode(meta.title).length + 1)
  for (const value of [meta.title, meta.preset, meta.artist, meta.album]) {
    assert.ok(info.includes(value))
    assert.ok(tags.includes(value))
  }
})
