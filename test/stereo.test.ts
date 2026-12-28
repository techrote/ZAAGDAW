import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { encodeStereo, encodeWav, wavBuffer } from '../src/wav.ts'

const meta = { title: 'Width · 水', artist: 'Unit', album: 'Studio', track: 7, preset: 'test/side' }
function chunks(wav: Uint8Array) {
  const bytes = Buffer.from(wav)
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
  assert.equal(bytes.readUInt32LE(4), bytes.length - 8)
  assert.equal(bytes.toString('ascii', 8, 12), 'WAVE')
  const result: Record<string, Buffer> = {}
  for (let pos = 12; pos < bytes.length;) {
    const size = bytes.readUInt32LE(pos + 4)
    result[bytes.toString('ascii', pos, pos + 4)] = bytes.subarray(pos + 8, pos + 8 + size)
    pos += size + 8 + (size & 1)
  }
  return result
}

test('legacy mono WAV stays byte exact with and without in-place archive headers', () => {
  const x = Float32Array.of(0, 0.375, -0.25, 1.125, -1.025, -0)
  const padded = wavBuffer(x.length)
  padded.set(x)
  const old = encodeWav(x, 44100, meta)
  assert.equal(
    createHash('sha256').update(old).digest('hex'),
    'a6af09001920523a82e376af7a9228e4095c21ccb48764b26d57db96cd07fad1',
  )
  const inline = encodeWav(padded, 44100, meta, true)
  assert.equal(inline.buffer, padded.buffer)
  assert.deepEqual(inline, old)
})

test('stereo float WAV preserves metadata, sample count and exact interleaved mid plus/minus side', () => {
  const mid = Float32Array.of(9, 0, 0.25, -0.5, 0.875, 0, 0.1, 9).subarray(1, 7)
  const side = Float32Array.of(0.5, 0, -0.5, 0.625, 0, 0.21)
  const m = mid.slice(),
    s = side.slice()
  const stereo = chunks(encodeStereo(mid, side, 48000, meta))
  const mono = chunks(encodeWav(m, 48000, meta))
  assert.deepEqual(mid, m)
  assert.deepEqual(side, s)
  for (const key of ['LIST', 'id3 ', 'fact']) assert.deepEqual(stereo[key], mono[key])
  assert.equal(stereo.fact.readUInt32LE(0), mid.length)
  const fmt = stereo['fmt ']
  assert.equal(fmt.readUInt16LE(0), 3)
  assert.equal(fmt.readUInt16LE(2), 2)
  assert.equal(fmt.readUInt32LE(4), 48000)
  assert.equal(fmt.readUInt32LE(8), 48000 * 8)
  assert.equal(fmt.readUInt16LE(12), 8)
  assert.equal(fmt.readUInt16LE(14), 32)
  assert.equal(stereo.data.length, mid.length * 8)
  for (let i = 0; i < mid.length; i++) {
    const l = stereo.data.readFloatLE(i * 8),
      r = stereo.data.readFloatLE(i * 8 + 4)
    assert.equal(l, Math.fround(m[i] + s[i]))
    assert.equal(r, Math.fround(m[i] - s[i]))
    assert.ok(Math.abs((l + r) / 2 - m[i]) < 1e-7)
  }
  assert.throws(() => encodeStereo(mid, side.subarray(1), 48000, meta), /frame counts/)
  assert.throws(() => encodeStereo(mid, side, 0, meta), /sample rate/)
})
