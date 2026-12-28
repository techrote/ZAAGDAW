/** npm run songs [-- [--stems] [path/to/project.chain.json]] */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { renderChain, validateChain } from '../src/chain.ts'
import { chainArchive } from '../src/chainPrint.ts'
import { measure } from '../src/meter.ts'
import { rework, onBeat } from '../src/rework.ts'
import { backwash } from '../src/backwash.ts'
import { riptide } from '../src/riptide.ts'
import { landfall } from '../src/landfall.ts'
import { breakwater } from '../src/breakwater.ts'
import { crosscurrent } from '../src/crosscurrent.ts'
import { undertongue } from '../src/undertongue.ts'
import { stressDemo } from '../src/stress.ts'
import { songs } from '../src/songs.ts'
import { encodeWav, encodeStereo } from '../src/wav.ts'

const project = resolve(import.meta.dirname, '..')
const examples = join(project, 'examples')

function exampleFiles(refresh: boolean) {
  mkdirSync(examples, { recursive: true })
  return [
    ...songs(),
    stressDemo(),
    undertongue(),
    crosscurrent(),
    breakwater(),
    landfall(),
    riptide(),
    backwash(),
    rework('Riptide'),
    rework('Backwash'),
    onBeat('Riptide'),
    onBeat('Backwash'),
  ].map((c) => {
    const file = join(examples, c.name + '.chain.json')
    // Normal reruns should play hand edits to the examples.
    if (refresh || !existsSync(file)) writeFileSync(file, JSON.stringify(c, null, 2) + '\n')
    return file
  })
}

function print(file: string, dir: string, track: number, stems: boolean) {
  const c = validateChain(JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')))
  const { out, sr, starts, side } = renderChain(c)
  const levels = measure(out, sr, side)
  const clean = c.name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const title = clean || 'Song'
  const safe = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(title) ? 'Song - ' + title : title
  const name = safe + '.wav'
  const meta = {
    title,
    artist: 'ZAAGDAW',
    album: 'ZAAGDAW · Songs',
    track,
    preset: c.version,
  }
  const wav = side ? encodeStereo(out, side, sr, meta) : encodeWav(out, sr, meta)
  const path = join(dir, name)
  writeFileSync(path, wav)
  assert.ok(readFileSync(path).equals(wav), 'Incomplete WAV print')
  const archive = stems ? safe + ' - Stems.zip' : undefined
  if (archive) {
    if (c.scenes.some(({ score }) => score.clip))
      console.log('The stem ZIP includes embedded sample audio. Check before sharing.')
    const bytes = chainArchive(c)
    const zip = join(dir, archive)
    writeFileSync(zip, bytes)
    assert.ok(readFileSync(zip).equals(bytes), 'Incomplete stem print')
  }
  const scenes = c.scenes.map(({ score, repeat, transition }, i) => ({
    name: score.name,
    bpm: score.bpm,
    bars: score.hits.length / 4,
    repeat,
    transition,
    frame: starts[i],
    seconds: starts[i] / sr,
  }))
  const bars = scenes.reduce((n, s) => n + s.bars * s.repeat, 0)
  console.log(
    name,
    '·',
    bars,
    'bars ·',
    (out.length / sr).toFixed(2),
    's ·',
    levels.lufs.toFixed(2),
    'LUFS ·',
    levels.truePeakDb.toFixed(2),
    'dBTP',
  )
  if (archive) console.log(archive, '· aligned stems, master and chain JSON')
  return {
    file: name,
    archive,
    source: basename(file),
    bars,
    channels: side ? 2 : 1,
    sampleRate: sr,
    frames: out.length,
    levels,
    scenes,
  }
}

function main(args: string[]) {
  const stems = args.includes('--stems')
  args = args.filter((arg) => arg !== '--stems')
  if (args.length > 1 || args[0] === '--help') {
    console.log('npm run songs                       Print the example chains to renders/songs')
    console.log('npm run songs -- path/to/song.json  Print a saved chain to renders/songs/custom')
    console.log('npm run songs -- --stems            Also print stem ZIPs for chains up to 96 bars')
    console.log('npm run songs -- --stems path/to/song.json  Print a saved chain with stems')
    console.log('npm run songs -- --refresh-examples Overwrite examples with the built-in scores and print')
    if (args.length > 1) process.exitCode = 1
    return
  }
  const refresh = args[0] === '--refresh-examples'
  const custom = args.length && !refresh
  const files = custom ? args : exampleFiles(refresh)
  const dir = join(project, 'renders', 'songs', custom ? 'custom' : '')
  mkdirSync(dir, { recursive: true })
  console.log('Printing float WAVs in', dir)
  const tracks = files.map((f, i) => print(f, dir, i + 1, stems))
  writeFileSync(
    join(dir, 'manifest.json'),
    JSON.stringify({ format: 'zaagdaw-songs/1', tracks }, null, 2) + '\n',
  )
}

try {
  main(process.argv.slice(2))
} catch (error) {
  console.error('Song print failed.', error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
