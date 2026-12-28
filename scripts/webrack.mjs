// Optional Node-only send. Import a trusted local WebRACK checkout only when
// this script runs. Neither the reader nor the rack enters ZAAGDAW.html.
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { unzipSync } from 'fflate'

function stemReader(path) {
  if (statSync(path).isDirectory()) return (name) => readFileSync(resolve(path, name))
  const zip = readFileSync(path)
  return (name) => {
    // Decompress just the manifest and chosen stem. Never extract paths.
    const data = unzipSync(zip, {
      filter: (file) => file.name === name && file.originalSize <= 48_000_000,
    })[name]
    if (!data) throw Error('Missing or oversized file in stem ZIP · ' + name)
    return Buffer.from(data.buffer, data.byteOffset, data.byteLength)
  }
}

function input(path, lane) {
  const read = stemReader(path)
  const m = JSON.parse(read('manifest.json').toString('utf8'))
  const { sampleRate: sr, frames } = m
  if (
    !['zaagdaw-chain-print/1', 'zaagdaw-print/1'].includes(m.format) ||
    !(m.channels === 1 || (m.channels === 2 && m.stemChannels === 1)) ||
    m.encoding !== 'float32le' ||
    ![44100, 48000].includes(sr) ||
    !Number.isInteger(frames) ||
    frames < 1 ||
    frames > 11_059_200
  )
    throw Error('Expected a ZAAGDAW scene or Chain stem pack')
  const name = m.stems?.[lane]?.stem
  if (typeof name !== 'string' || !/^stems\/[^/\\:]+\.wav$/i.test(name))
    throw Error('Missing or silent stem · ' + lane)
  const wav = read(name)
  let format = false
  if (wav.toString('ascii', 0, 4) === 'RIFF' && wav.toString('ascii', 8, 12) === 'WAVE') {
    for (let at = 12; at + 8 <= wav.length;) {
      const id = wav.toString('ascii', at, at + 4),
        n = wav.readUInt32LE(at + 4)
      at += 8
      if (at + n > wav.length) break
      if (id === 'fmt ' && n >= 16)
        format =
          wav.readUInt16LE(at) === 3 &&
          wav.readUInt16LE(at + 2) === 1 &&
          wav.readUInt32LE(at + 4) === sr &&
          wav.readUInt16LE(at + 14) === 32
      if (id === 'data' && format && n === 4 * frames) return { sr, frames, pcm: wav.subarray(at, at + n) }
      at += n + (n & 1)
    }
  }
  throw Error('Expected mono float WAV matching the stem manifest')
}

function stereo(sr, frames) {
  const wav = Buffer.alloc(58 + frames * 8)
  wav.write('RIFF')
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(18, 16)
  wav.writeUInt16LE(3, 20)
  wav.writeUInt16LE(2, 22)
  wav.writeUInt32LE(sr, 24)
  wav.writeUInt32LE(sr * 8, 28)
  wav.writeUInt16LE(8, 32)
  wav.writeUInt16LE(32, 34)
  wav.write('fact', 38)
  wav.writeUInt32LE(4, 42)
  wav.writeUInt32LE(frames, 46)
  wav.write('data', 50)
  wav.writeUInt32LE(frames * 8, 54)
  return wav
}

async function run() {
  const options = Object.fromEntries(
    ['rack', 'stems', 'lane', 'out', 'trim-db'].map((k) => [k, { type: 'string' }]),
  )
  const { values: v } = parseArgs({ options })
  const trim = Number(v['trim-db'] ?? -12)
  if (
    !v.rack ||
    !v.stems ||
    !v.out ||
    !['upper', 'pluck', 'pad', 'aux'].includes(v.lane) ||
    !(trim >= -60 && trim <= 0)
  )
    throw Error(
      'Use --rack <local WebRACK> --stems <ZIP or directory> --lane upper|pluck|pad|aux --out <new WAV> [--trim-db=-12]',
    )
  const { sr, frames, pcm } = input(v.stems, v.lane)
  const load = (file) => import(pathToFileURL(resolve(v.rack, 'src', file)).href)
  const { makeNode, cable, validateProject } = await load('graph.js')
  const { RackDSP } = await load('dsp/core.js')
  const send = makeNode('send', 'mixer'),
    wet = makeNode('wet', 'chorus'),
    sink = makeNode('sink', 'master')
  wet.params.mix = 1
  sink.params.level = 0
  const project = {
    version: 2,
    tempo: 120,
    steps: Array(16).fill(null),
    nodes: [send, wet, sink],
    edges: [cable('send', 'wet'), cable('wet', 'sink')],
  }
  validateProject(project)
  const rack = new RackDSP(project, sr, { externalInputs: ['send'], taps: ['wet'], transport: false })
  const block = () => new Float32Array(1024)
  const mono = block(),
    tap = [block(), block()],
    left = block(),
    right = block()
  const wav = stereo(sr, frames),
    gain = 10 ** (trim / 20)
  let peak = 0,
    side = 0
  // The named tap sits before WebRACK's muted master. No ZAAGDAW master
  // gain, residual, dry copy, or normalisation is added to the return.
  for (let at = 0; at < frames; at += mono.length) {
    const n = Math.min(mono.length, frames - at)
    for (let i = 0; i < n; i++) mono[i] = pcm.readFloatLE(4 * (at + i)) * gain
    rack.render(left, right, n, at, [[mono]], tap)
    for (let i = 0; i < n; i++) {
      const a = tap[0][i],
        b = tap[1][i],
        pos = 58 + 8 * (at + i)
      peak = Math.max(peak, Math.abs(a), Math.abs(b))
      side = Math.max(side, Math.abs(a - b))
      wav.writeFloatLE(a, pos)
      wav.writeFloatLE(b, pos + 4)
    }
  }
  if (rack.stats.nonFinite || rack.stats.frames !== frames || !(side > 0))
    throw Error('No usable stereo return from the selected stem')
  if (peak >= Math.fround(0.95)) throw Error('WebRACK tap hit its ceiling. Reduce --trim-db.')
  writeFileSync(v.out, wav, { flag: 'wx' })
  console.log(
    v.out,
    '· TIDAL wet from',
    v.lane,
    '·',
    frames,
    'frames ·',
    sr,
    'Hz · stereo float · peak',
    (20 * Math.log10(peak)).toFixed(2),
    'dBFS',
  )
}

run().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
