import assert from 'node:assert/strict'
import { test } from 'node:test'
import { strFromU8, unzipSync } from 'fflate'
import { create, lanes, resize } from '../src/score.ts'
import { render, frame, ticks, db, encode } from '../src/engine.ts'
import { renderChain, renderChainStems, type Chain } from '../src/chain.ts'
import { chainArchive } from '../src/chainPrint.ts'
import { encodeWav, wavBuffer } from '../src/wav.ts'

function pair(): Chain {
  return {
    version: 'zaagdaw/chain-1',
    name: 'Switch / voices?',
    scenes: [193, 157].map((bpm) => {
      const score = create(5)
      resize(score, 1)
      score.bpm = bpm
      score.sr = 44100
      score.safety = false
      return { score, repeat: 2, transition: 'carry' }
    }),
  }
}

function unpack(c: Chain) {
  const reference = renderChain(c)
  const files = unzipSync(chainArchive(c))
  const m = JSON.parse(strFromU8(files['manifest.json']))
  assert.deepEqual(JSON.parse(strFromU8(files[m.score])), c)
  assert.equal(m.sampleRate, reference.sr)
  assert.equal(m.frames, reference.out.length)
  assert.deepEqual(m.starts, reference.starts)
  assert.ok(Object.keys(files).every((path) => !path.includes('?') && path.split('/').length <= 2))
  function read(path: string) {
    const src = files[path]
    assert.ok(src, path)
    const data = new DataView(src.buffer, src.byteOffset, src.byteLength)
    assert.equal(data.getUint32(24, true), reference.sr)
    for (let i = 12; i < src.length;) {
      const length = data.getUint32(i + 4, true)
      if (strFromU8(src.slice(i, i + 4)) === 'data') {
        assert.equal(length, reference.out.byteLength)
        return new Float32Array(src.slice(i + 8, i + 8 + length).buffer)
      }
      i += 8 + length + (length & 1)
    }
    throw Error('Missing WAV data')
  }
  assert.deepEqual(read(m.master.file), reference.out)
  assert.match(m.residual.file, /^reconstruction\/\d+ Switch voices - Master correction\.wav$/)
  assert.deepEqual(
    m.remixOrder,
    Object.keys(files).filter((path) => path.startsWith('stems/')),
  )
  assert.deepEqual(m.sumOrder, [...lanes.map((k) => m.stems[k].stem).filter(Boolean), m.residual.file])
  const sum = new Float32Array(m.frames)
  for (const path of m.sumOrder) {
    const x = read(path)
    if (path === m.residual.file) {
      let difference = 0
      for (let i = 0; i < sum.length; i++)
        difference = Math.max(difference, Math.abs(sum[i] - reference.out[i]))
      assert.equal(difference, m.maxRemixError)
    }
    for (let i = 0; i < x.length; i++) sum[i] += x[i]
  }
  let delta = 0
  for (let i = 0; i < sum.length; i++) delta = Math.max(delta, Math.abs(sum[i] - reference.out[i]))
  assert.equal(delta, m.maxFloat32NullError)
  assert.ok(delta <= 2e-7)
  return { m, read }
}

test('terminal drag stays on upper and joint bus, including across a muted destination and tempo change', () => {
  const c = pair(),
    [a, b] = c.scenes
  a.score.hits[3].action = 'drag'
  a.score.voice.routing = 'joint'
  a.score.levels.upper = 0.75
  a.score.levels.bus = 0.63
  b.score.levels.upper = b.score.levels.bus = 0
  const copy = structuredClone(c)
  const { m, read } = unpack(c)
  assert.deepEqual(c, copy)
  const loop = render(a.score)
  const noDrag = structuredClone(a.score)
  noDrag.hits[3].action = 'rest'
  const plain = render(noDrag)
  const n = frame(4.48 * ticks, a.score.sr, a.score.bpm) - loop.out.length
  for (const lane of ['upper', 'bus'] as const) {
    const x = read(m.stems[lane].stem)
    const gain = a.score.levels[lane] * db(a.score.master)
    const first = plain.stems[lane].slice(0, n).map((v) => v * gain)
    const wrapped = loop.stems[lane].slice(0, n).map((v) => v * gain)
    const carry = loop.stems[lane].slice(0, n).map((v, i) => (v - plain.stems[lane][i]) * gain)
    assert.ok(carry.some((v) => Math.abs(v) > 0.001))
    assert.deepEqual(x.slice(0, n), first)
    assert.deepEqual(x.slice(loop.out.length, loop.out.length + n), wrapped)
    assert.deepEqual(x.slice(m.starts[1], m.starts[1] + n), carry)
    assert.ok(x.subarray(m.starts[1] + n).every((v) => v === 0))
  }
  assert.ok(read(m.residual.file).every((v) => Math.abs(v) < 1e-6))
})

test('overlapping sample carries print before safety, with the knee separate and one incoming ramp', () => {
  const c = pair()
  for (const { score } of c.scenes) {
    score.hits.forEach((h) => (h.action = 'rest'))
    score.slow.depth = 0
    score.master = 0
    score.safety = true
    score.clip = encode(new Float32Array(44100).fill(0.7), 44100, 'constant')
  }
  Object.assign(c.scenes[0].score.hits[3], { source: 'sample', action: 'drag' })
  Object.assign(c.scenes[1].score.hits[0], { source: 'sample', action: 'plain' })
  const { m, read } = unpack(c)
  const x = read(m.stems.sample.stem),
    delta = read(m.residual.file)
  const start = m.starts[1],
    again = start + (x.length - start) / 2
  assert.ok(Math.abs(x[start] - 0.7) < 1e-6)
  assert.ok(Math.abs(x[start + 100] - 1.4) < 1e-6)
  assert.ok(delta[start + 100] < -0.48)
  assert.ok(m.maxRemixError > 0.48)
  assert.equal(x[again], 0)
  assert.ok(Math.abs(x[again + 100] - 0.7) < 1e-6)
  assert.equal(delta[again + 100], 0)
  assert.equal(m.stems.upper.stem, null)
})

test('stereo remix includes width and measures both channels without the master correction', () => {
  const c = pair()
  c.scenes[0].score.aux.chorus = 0.7
  c.scenes[0].width = [0.5, 0.9]
  const files = unzipSync(chainArchive(c))
  const m = JSON.parse(strFromU8(files['manifest.json']))
  assert.deepEqual(
    m.remixOrder,
    Object.keys(files).filter((path) => path.startsWith('stems/')),
  )
  assert.deepEqual(m.sumOrder.slice(-2), [m.residual.file, m.width.file])
  assert.equal(m.remixOrder.at(-1), m.width.file)
  const read = (path: string, channels: number) =>
    new Float32Array(files[path].slice(-4 * m.frames * channels).buffer)
  const master = read(m.master.file, 2)
  const sum = new Float32Array(master.length)
  for (const path of m.remixOrder) {
    const stereo = path === m.width.file
    const x = read(path, stereo ? 2 : 1)
    for (let i = 0; i < sum.length; i++) sum[i] += x[stereo ? i : i >> 1]
  }
  let difference = 0
  for (let i = 0; i < sum.length; i++) difference = Math.max(difference, Math.abs(sum[i] - master[i]))
  assert.equal(difference, m.maxRemixError)
  assert.ok(difference <= 2e-7)
})

test('the tick stem takes the hats label only when no vintage tick is audible', () => {
  const c = pair()
  const [a, b] = c.scenes
  a.score.support.air = true
  a.score.support.tick = b.score.support.tick = 0.7
  a.score.levels.tick = 1
  b.score.levels.tick = 0
  assert.match(unpack(c).m.stems.tick.stem, / - Hats and microperc\.wav$/)
  b.score.levels.tick = 1
  assert.match(unpack(c).m.stems.tick.stem, / - Tick\.wav$/)
})

test('cut releases are printed per lane and the arrangement JSON is preserved', () => {
  const c = pair()
  const [a, b] = c.scenes
  a.transition = 'cut'
  a.score.hits[3].action = 'drag'
  a.score.support.pad = 0.64
  b.score.levels.upper = 0
  const { m, read } = unpack(c)
  assert.equal(m.scenes[0].transition, 'cut')
  const x = read(m.stems.upper.stem)
  assert.ok(x.subarray(m.starts[1] - 1).every((v) => v === 0))
  assert.ok(read(m.stems.pad.stem).some((v) => Math.abs(v) > 0.0001))
  assert.ok(read(m.residual.file).every((v) => Math.abs(v) < 1e-6))
})

test('the 96-bar playback ceiling also exports stems and includes the last frame', () => {
  const c = pair()
  const { score } = c.scenes[0]
  resize(score, 16)
  score.bpm = 250
  for (const h of score.hits) h.action = 'rest'
  score.hits.at(-1)!.action = 'plain'
  for (const lane of lanes) score.levels[lane] = lane === 'front' ? 1 : 0
  c.scenes[0].repeat = 6
  c.scenes[1].repeat = 1
  assert.throws(() => chainArchive(c), /96 bars/)
  c.scenes.pop()
  const files = unzipSync(chainArchive(c), { filter: (f) => f.name === 'manifest.json' })
  const manifest = JSON.parse(strFromU8(files['manifest.json']))
  assert.equal(manifest.bars, 96)
  assert.equal(manifest.frames, frame(64 * ticks, score.sr, score.bpm) * 6)
  assert.equal(manifest.scenes[0].end, manifest.frames)
  assert.ok(manifest.stems.front.stem)
  assert.equal(manifest.maxFloat32NullError, 0)
})

test('progress exposes final PCM through each repeat group, including carries and fades', () => {
  const c = pair()
  c.scenes[0].score.hits[3].action = 'drag'
  const expected = renderChain(c)
  for (const print of [renderChain, renderChainStems, chainArchive]) {
    const ends: number[] = []
    let first: Float32Array | undefined
    print(c, (end, part) => {
      first ??= part.out
      assert.equal(first, part.out)
      assert.equal(part.sr, expected.sr)
      assert.deepEqual(part.starts, expected.starts)
      assert.deepEqual(part.out.subarray(0, end), expected.out.subarray(0, end))
      assert.ok(part.out.subarray(end).every((x) => x === 0))
      ends.push(end)
    })
    assert.deepEqual(ends, [expected.starts[1], expected.out.length])
  }
})

test('reserved WAV headers preserve exact metadata and float bits with a safe oversized fallback', () => {
  const x = wavBuffer(5)
  x.set([-0.125, -0, 0, 1, 1.2])
  const meta = { artist: 'ZAAGDAW', album: 'À la dérive', track: 2, title: '低音', preset: 'test' }
  for (const title of [meta.title, meta.title.repeat(1024)]) {
    const expected = encodeWav(x, 48000, { ...meta, title })
    const packed = encodeWav(x, 48000, { ...meta, title }, true)
    assert.deepEqual(packed, expected)
    assert.equal(
      packed.buffer === x.buffer,
      title === meta.title && new Uint8Array(new Uint16Array([1]).buffer)[0] === 1,
    )
  }
})
