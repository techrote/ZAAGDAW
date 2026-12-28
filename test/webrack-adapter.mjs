// Separate from npm test so WebRACK stays an optional local dependency.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { zipSync } from 'fflate'
import { encodeWav } from '../src/wav.ts'

const {
  values: { rack },
} = parseArgs({ options: { rack: { type: 'string' } } })
if (!rack) throw Error('Pass --rack <path to WebRACK>')
const dir = mkdtempSync(join(tmpdir(), 'zaag-webrack-'))
try {
  const frames = 5513,
    sampleRate = 44100,
    impulse = 2051
  const mono = new Float32Array(frames)
  mono[impulse] = 1
  const stem = 'stems/01 Source.wav'
  const samples = encodeWav(mono, sampleRate, {
    title: 'Pulse',
    album: 'Test',
    artist: 'ZAAGDAW',
    track: 1,
    preset: 'test',
  })
  const manifest = {
    format: 'zaagdaw-chain-print/1',
    channels: 1,
    encoding: 'float32le',
    frames,
    sampleRate,
    stems: { upper: { stem, gain: 1 } },
  }
  mkdirSync(join(dir, 'stems'))
  writeFileSync(join(dir, stem), samples)
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest))
  // A scene's recorded mixer settings must never be applied a second time.
  const scene = {
    ...manifest,
    format: 'zaagdaw-print/1',
    master: { gainDb: -18 },
    stems: { aux: { stem, gain: 0.1 } },
  }
  const zip = join(dir, 'export.zip')
  writeFileSync(zip, zipSync({ 'manifest.json': Buffer.from(JSON.stringify(scene)), [stem]: samples }))
  function run(stems, lane, ...args) {
    const out = join(dir, lane + '.wav')
    execFileSync(
      process.execPath,
      ['scripts/webrack.mjs', '--rack', rack, '--stems', stems, '--lane', lane, '--out', out, ...args],
      { stdio: 'pipe' },
    )
    return readFileSync(out)
  }
  const wet = run(dir, 'upper')
  assert.ok(wet.equals(run(zip, 'aux', '--trim-db=-12')))
  assert.equal(wet.readUInt16LE(20), 3)
  assert.equal(wet.readUInt16LE(22), 2)
  assert.equal(wet.readUInt32LE(24), sampleRate)
  assert.equal(wet.readUInt32LE(46), frames)
  assert.equal(wet.length, 58 + frames * 8)
  const channels = [0, 1].map((ch) =>
    Array.from({ length: frames }, (_, i) => wet.readFloatLE(58 + i * 8 + 4 * ch)),
  )
  for (const ch of channels) {
    const onset = ch.findIndex((x) => x !== 0)
    assert.ok(onset > impulse + 400 && onset < impulse + 1100, 'Expected delayed TIDAL signal only')
    const peak = Math.max(...ch.map(Math.abs))
    assert.ok(peak > 0.12 && peak < 0.27, 'Unexpected return gain')
  }
  assert.ok(channels[0].some((x, i) => x !== channels[1][i]))
  assert.throws(() => run(dir, 'pad'), /Missing or silent stem/)
  console.log('TIDAL · stereo wet impulse, no dry or double gain, ZIP and directory paths passed')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
