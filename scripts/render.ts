/** npm run render [-- path/to/score.json]. Local float WAVs from the editor engine. */
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { endianness } from 'node:os'
import { join, resolve } from 'node:path'
import { unzipSync, strFromU8 } from 'fflate'
import { frame, printRange, render, slice, ticks } from '../src/engine.ts'
import { measure } from '../src/meter.ts'
import { archive } from '../src/prints.ts'
import { create, patterns, validate, type Score } from '../src/score.ts'
import { experiment } from '../src/trials.ts'
import { soloVoice, splitVoice } from '../src/voicePresets.ts'
import { encodeWav, type WavMeta } from '../src/wav.ts'

type Job = { s: Score; bundle?: boolean; hit?: boolean; turn?: boolean; returnBar?: boolean }

function examples(): Job[] {
  const demos = patterns.map((_, i) => ({
    s: create(i),
    bundle: i < 2,
    hit: i === 0,
    returnBar: i === 0,
    turn: i === 1,
  }))

  const dry = create(5)
  dry.name = 'Torn Zaag - Dry'
  dry.hits[0].action = 'turn'
  dry.voice.routing = 'dry'
  dry.routes.forEach((r) => (r.enabled = false))
  dry.safety = false
  dry.master = -6
  const fixed = experiment('harmony', 0),
    moving = experiment('harmony', 1)
  fixed.name = 'Eight Bars - Fixed Bass'
  moving.name = 'Eight Bars - Moving Bass'
  return [
    ...demos.slice(0, 6),
    { s: demos[8].s, turn: true },
    { s: demos[9].s, turn: true },
    { s: dry, hit: true },
    { s: fixed },
    { s: moving },
    ...demos.slice(6, 8).map((job) => ({ ...job, bundle: true, returnBar: true })),
    ...(['zaag', 'krach'] as const).flatMap((family) =>
      [splitVoice(family), soloVoice(family)].map((s) => ({ s, bundle: true, returnBar: true })),
    ),
  ]
}

function readScore(file: string): Score {
  return validate(JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')))
}

// Read the stored RIFF chunks, including odd-size padding. Compare every
// float bit with the engine buffer, independently of the metadata size.
function checkWave(file: Buffer, pcm: Float32Array, rate: number, meta?: WavMeta) {
  assert.equal(file.toString('ascii', 0, 4), 'RIFF')
  assert.equal(file.readUInt32LE(4), file.length - 8)
  assert.equal(file.toString('ascii', 8, 12), 'WAVE')
  const chunks: Record<string, Buffer> = {}
  for (let at = 12; at < file.length;) {
    const n = file.readUInt32LE(at + 4)
    chunks[file.toString('ascii', at, at + 4)] = file.subarray(at + 8, at + 8 + n)
    at += 8 + n + (n & 1)
  }
  const fmt = chunks['fmt ']
  assert.equal(fmt.readUInt16LE(0), 3)
  assert.equal(fmt.readUInt16LE(2), 1)
  assert.equal(fmt.readUInt32LE(4), rate)
  assert.equal(fmt.readUInt16LE(14), 32)
  assert.equal(chunks.fact.readUInt32LE(0), pcm.length)
  const expected = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength)
  assert.ok(
    chunks.data.equals(endianness() === 'LE' ? expected : Buffer.from(expected).swap32()),
    'PCM differs',
  )
  if (meta) {
    for (const tag of [meta.title, meta.artist, meta.album, meta.preset]) {
      assert.ok(chunks.LIST.includes(tag + '\0') && chunks['id3 '].includes(tag), 'Missing WAV tag ' + tag)
    }
  }
}

function print(dir: string, job: Job, track: number) {
  const { s } = job
  const title =
    Array.from(
      s.name
        .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
      .slice(0, 70)
      .join('') || 'Scene'
  const base = String(track).padStart(2, '0') + ' - ' + title
  const score = 'scores/' + base + '.json'
  writeFileSync(join(dir, score), JSON.stringify(s, null, 2))
  const saved = readScore(join(dir, score))
  assert.deepEqual(saved, s)
  const r = render(saved)
  const preset = [s.version, s.voice.color, s.voice.mode, s.voice.routing, s.seed, s.revision].join('/')
  function wave(x: Float32Array, suffix = '', preview = false) {
    const name = (preview ? 'previews/' : '') + base + suffix + '.wav'
    const meta = { title: title + suffix, artist: 'ZAAGDAW', album: 'ZAAGDAW · R' + s.revision, track, preset }
    writeFileSync(join(dir, name), encodeWav(x, s.sr, meta))
    checkWave(readFileSync(join(dir, name)), x, s.sr, meta)
    return { file: name, frames: x.length }
  }
  const loop = wave(r.out)
  const preview = wave(slice(r.out, s, 0, Math.min(8, s.hits.length)), '', true)
  const landingFrame = frame(s.fill.land * ticks, s.sr, s.bpm)
  const turn = job.turn ? wave(slice(r.out, s, s.fill.land - 8, s.fill.land + 4), ' - Turn', true) : null
  const firstHit = job.hit ? wave(slice(r.out, s, 0, 1), ' - First hit') : null
  const returnBar = job.returnBar ? wave(printRange(r.out, s, true), ' - With return') : null

  const stems = job.bundle ? 'stems/' + base + '.zip' : null
  if (stems) {
    writeFileSync(join(dir, stems), archive(saved, r, false))
    const files = unzipSync(readFileSync(join(dir, stems)), {
      filter: (f) => ['manifest.json', 'score.json'].includes(f.name) || f.name.startsWith('mix/01 '),
    })
    const manifest = JSON.parse(strFromU8(files['manifest.json']))
    assert.deepEqual(JSON.parse(strFromU8(files['score.json'])), s)
    assert.equal(manifest.frames, r.out.length)
    checkWave(Buffer.from(files[manifest.master.file]), r.out, s.sr)
  }
  const levels = measure(r.out, s.sr)
  console.log(
    loop.file,
    '·',
    s.hits.length / 4,
    'bars ·',
    s.bpm,
    'BPM ·',
    levels.lufs.toFixed(1),
    'LUFS ·',
    levels.truePeakDb.toFixed(2),
    'dBTP',
    stems ? '· stems' : '',
  )
  return {
    title,
    preset,
    score,
    bpm: s.bpm,
    bars: s.hits.length / 4,
    sampleRate: s.sr,
    landingFrame,
    loop,
    levels,
    preview,
    turn,
    firstHit,
    returnBar,
    stems,
    embeddedSample: s.clip !== null,
  }
}

function main(args: string[]) {
  if (args.length > 1 || args[0] === '--help') {
    console.log('npm run render                        Print the original examples')
    console.log('npm run render -- path/to/score.json  Print a local score with aligned stems')
    if (args.length > 1) process.exitCode = 1
    return
  }
  const jobs = args.length ? [{ s: readScore(args[0]), bundle: true }] : examples()
  const dir = resolve(import.meta.dirname, '../renders/releases', args.length ? 'custom' : '')
  for (const folder of ['scores', 'previews', 'stems']) mkdirSync(join(dir, folder), { recursive: true })
  console.log('Printing mono float WAVs in', dir)
  if (jobs.some((job) => job.s.clip))
    console.log('The score and ZIP contain embedded audio. Check before sharing.')
  const projects = jobs.map((job, i) => print(dir, job, i + 1))
  const manifest = { format: 'zaagdaw-releases/1', channels: 1, encoding: 'float32le', projects }
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2))
  console.log('Verified', projects.length, 'projects. See manifest.json for the file list and levels.')
}

try {
  main(process.argv.slice(2))
} catch (error) {
  console.error('Render failed.', error instanceof Error ? error.message : error)
  process.exitCode = 1
}
