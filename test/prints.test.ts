import assert from 'node:assert/strict'
import { test } from 'node:test'
import { strFromU8, unzipSync } from 'fflate'
import { create, lanes, resize } from '../src/score.ts'
import { printRange, render } from '../src/engine.ts'
import { archive } from '../src/prints.ts'

function pcm(bytes: Uint8Array) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let pos = 12; pos < bytes.length;) {
    const n = v.getUint32(pos + 4, true)
    if (strFromU8(bytes.slice(pos, pos + 4)) === 'data')
      return new Float32Array(bytes.slice(pos + 8, pos + 8 + n).buffer)
    pos += 8 + n + (n & 1)
  }
  throw Error('Missing PCM')
}

test('exported score, individual stem gains and printed return reconstruct the rendered pass', () => {
  const s = create()
  s.name = 'Lime / Light?'
  s.voice.routing = 'joint'
  s.sr = 44100
  s.bpm = 187
  s.routes[3].enabled = true
  s.levels.body = 0.67
  s.levels.tick = 0
  const r = render(s)
  const files = unzipSync(archive(s, r, true))
  const manifest = JSON.parse(strFromU8(files['manifest.json']))
  const notes = strFromU8(files['Read me.txt'])
  assert.match(notes, /voice.routing/)
  assert.match(notes, /levels.body/)
  assert.ok(manifest.kickBus && files[manifest.kickBus])
  assert.deepEqual(JSON.parse(strFromU8(files['score.json'])), s)
  assert.equal(manifest.sampleRate, 44100)
  assert.ok(manifest.frames > manifest.loopFrames)
  assert.ok(manifest.returnBar)
  assert.ok(Object.keys(files).every((path) => path.split('/').length <= 2 && !path.includes('?')))
  const pre = new Float32Array(manifest.frames)
  for (const id of lanes) {
    const { stem, dry, gain } = manifest.stems[id]
    if (!stem) {
      assert.ok(r.stems[id].every((v) => !v))
      continue
    }
    const x = pcm(files[stem])
    assert.deepEqual(x, printRange(r.stems[id], s, true))
    assert.deepEqual(pcm(files[dry]), printRange(r.dry[id], s, true))
    for (let i = 0; i < pre.length; i++) pre[i] += gain * x[i]
  }
  assert.deepEqual(pre, pcm(files[manifest.preMaster.file]))
  assert.deepEqual(pre, printRange(r.pre, s, true))
  assert.deepEqual(pcm(files[manifest.master.file]), printRange(r.out, s, true))
  for (const [i, route] of manifest.routes.entries()) {
    if (route.detectorFile)
      assert.deepEqual(pcm(files[route.detectorFile]), printRange(r.detectors[i], s, true))
    if (route.removedFile) assert.deepEqual(pcm(files[route.removedFile]), printRange(r.removed[i], s, true))
  }
})

test('one-bar archive is byte-repeatable and omits silent taps', () => {
  const s = create(5)
  resize(s, 1)
  const r = render(s)
  const a = archive(s, r, false)
  assert.deepEqual(archive(s, r, false), a)
  const files = unzipSync(a)
  assert.ok(!Object.keys(files).some((file) => file.startsWith('taps/') || file.startsWith('keys/')))
  const manifest = JSON.parse(strFromU8(files['manifest.json']))
  assert.equal(manifest.frames, r.out.length)
  assert.equal(manifest.stems.body.dry, manifest.stems.body.stem)
  assert.equal(manifest.stems.pad.stem, null)
})
