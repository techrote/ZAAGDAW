/** Run node scripts/pack12.ts after building the editor and printing both 0.12 chains with --stems. */
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { reworkPair } from '../src/rework.ts'
import { validateTakebook } from '../src/takebook.ts'

const root = resolve(import.meta.dirname, '..')
const renders = join(root, 'renders')
const onBeat = process.argv.includes('--on-beat')
const version = onBeat ? '0.12.1' : '0.12'
const title = 'ZAAGDAW ' + version
type Files = Record<string, Uint8Array>
type Print = {
  name: string
  frames: number
  sampleRate: number
  channels: number
  master: { file: string }
  residual: { file: string }
  width: { file: string }
  sumOrder: string[]
  remixOrder: string[]
  maxFloat32NullError: number
  maxRemixError: number
}

function verify(files: Files, name: string) {
  const m: Print = JSON.parse(strFromU8(files['manifest.json']))
  assert.equal(m.name, name)
  assert.equal(m.channels, 2)
  assert.ok(m.frames > 0)
  assert.deepEqual(
    m.remixOrder,
    Object.keys(files).filter((p) => p.startsWith('stems/')),
  )
  assert.equal(m.remixOrder.at(-1), m.width.file)
  assert.deepEqual(m.sumOrder, [...m.remixOrder.slice(0, -1), m.residual.file, m.width.file])

  // ZAAGDAW writes the data chunk last. Its offset can be unaligned after RIFF metadata.
  function pcm(file: string, channels: number) {
    const x = files[file]
    const view = new DataView(x.buffer, x.byteOffset, x.byteLength)
    const size = m.frames * channels * 4
    const start = x.length - size
    assert.equal(view.getUint16(20, true), 3)
    assert.equal(view.getUint16(22, true), channels)
    assert.equal(view.getUint32(24, true), m.sampleRate)
    assert.equal(view.getUint16(34, true), 32)
    assert.equal(strFromU8(x.subarray(start - 8, start - 4)), 'data')
    assert.equal(view.getUint32(start - 4, true), size)
    return new DataView(x.buffer, x.byteOffset + start, size)
  }
  const master = pcm(m.master.file, 2)
  const sum = new Float32Array(m.frames * 2)
  function difference(order: string[]) {
    sum.fill(0)
    for (const file of order) {
      const stereo = file === m.width.file
      const data = pcm(file, stereo ? 2 : 1)
      for (let i = 0; i < sum.length; i++) sum[i] += data.getFloat32(4 * (stereo ? i : i >> 1), true)
    }
    let error = 0
    for (let i = 0; i < sum.length; i++)
      error = Math.max(error, Math.abs(sum[i] - master.getFloat32(4 * i, true)))
    return error
  }
  const correction = pcm(m.residual.file, 1)
  let peak = 0
  for (let i = 0; i < m.frames; i++) peak = Math.max(peak, Math.abs(correction.getFloat32(4 * i, true)))
  const exact = difference(m.sumOrder)
  const remix = difference(m.remixOrder)
  console.log(name, { exact, remix, correctionPeak: peak })
  assert.equal(exact, m.maxFloat32NullError)
  assert.equal(remix, m.maxRemixError)
  assert.ok(peak < 1e-6 && remix < 1e-6 && exact <= 2e-7, 'Check master safety and stem gains')
}

const pack: Files = {}
for (const file of ['ZAAGDAW.html', 'THIRD_PARTY.txt']) pack[file] = readFileSync(join(root, file))
for (const song of ['Riptide', 'Backwash'] as const) {
  const pair = validateTakebook(reworkPair(song, onBeat))
  const name = pair.b.name
  const launcher = 'Open ' + name + '.html'
  pack[launcher] = readFileSync(join(root, launcher))
  const files = unzipSync(readFileSync(join(renders, 'songs', 'custom', name + ' - Stems.zip')))
  assert.deepEqual(
    JSON.parse(strFromU8(files['chain.json'])),
    JSON.parse(JSON.stringify(pair.b)),
    'Stale print',
  )
  verify(files, name)
  pack[song + '/' + name + '.takes.json'] = strToU8(JSON.stringify(pair, null, 2) + '\n')
  for (const [path, bytes] of Object.entries(files)) {
    assert.match(
      path,
      /^(?:chain\.json|manifest\.json|Read me\.txt|(?:mix|stems|reconstruction)\/[^/\\:]+\.wav)$/,
    )
    pack[song + '/' + path] = bytes
  }
}
pack['Read me.txt'] = strToU8(
  [
    title,
    '',
    'Extract the whole folder. Keep both launchers beside ZAAGDAW.html.',
    `Open Riptide ${version}.html or Open Backwash ${version}.html in a browser and press Play chain.`,
    ...(onBeat
      ? [
          'A plays 0.11. B adds short hats on the lead beats, with no ducking.',
          'The released Body, Upper, joint drive and FX return stems are unchanged.',
          'Stereo peak protection adjusts 36 frames of Riptide’s width stem with the hats present.',
          'Use A for the exact 0.11 stereo mix.',
        ]
      : []),
    '',
    'Each song folder contains its stereo master in mix and editable project in chain.json.',
    'In Chain, choose Open and load the .takes.json file to restore a comparison.',
    'For a remix, import only the stems folder at frame zero with unity gain. Send mono equally to L and R.',
    'Use reconstruction only for a master null test. The song’s Read me.txt gives the exact order.',
    '',
  ].join('\r\n'),
)

const archive = zipSync({ [title]: pack }, { level: 0, mtime: new Date(1980, 0, 1) })
for (const [path, bytes] of Object.entries(pack)) {
  const file = join(renders, title, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, bytes)
}
writeFileSync(join(renders, title + '.zip'), archive)
console.log('Packed', title, '·', archive.length, 'bytes')
