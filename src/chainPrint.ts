import { strToU8, zipSync } from 'fflate'
import { renderChainStems, type Chain, type OnScene } from './chain.ts'
import { measure } from './meter.ts'
import { lanes } from './score.ts'
import type { Lane } from './mixer.ts'
import { encodeWav, wavBuffer } from './wav.ts'

const titles: Record<Lane, string> = {
  front: 'Front',
  body: 'Body',
  upper: 'Upper',
  bus: 'Joint drive delta',
  sample: 'Sample',
  aux: 'Upper FX return',
  pluck: 'Reply',
  pad: 'Chord bed',
  sub: 'Support sub',
  tick: 'Tick',
}

// The WAV files share their lane buffers. Release unused lanes before
// fflate allocates the contiguous archive.
function filesFor(c: Chain, onScene?: OnScene) {
  const { sr, out, starts, stems } = renderChainStems(c, onScene, wavBuffer)
  const files: Record<string, Uint8Array> = {}
  const album =
    Array.from(
      c.name
        .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
      .slice(0, 55)
      .join('') || 'Chain'
  let track = 0
  function write(group: string, label: string, x: Float32Array) {
    const title = album + ' - ' + label
    const file = group + '/' + String(++track).padStart(2, '0') + ' ' + title + '.wav'
    files[file] = encodeWav(x, sr, { title, artist: 'ZAAGDAW', album, track, preset: c.version }, true)
    return file
  }
  const master = { file: write('mix', 'Master', out), ...measure(out, sr) }
  const sumOrder: string[] = []
  const tracks = {} as Record<Lane, { stem: string | null; gain: number }>
  const sum = wavBuffer(out.length)
  for (const lane of lanes) {
    const x = stems[lane]
    const stem = x.some((v) => v !== 0) ? write('stems', titles[lane], x) : null
    tracks[lane] = { stem, gain: 1 }
    if (stem) {
      sumOrder.push(stem)
      for (let i = 0; i < x.length; i++) sum[i] += x[i]
    }
  }
  // Compare to the actual master in the identical float32 accumulation
  // order documented for a DAW. This includes safety and arithmetic residue.
  let error = 0
  for (let i = 0; i < sum.length; i++) {
    const linear = sum[i]
    sum[i] = out[i] - linear
    error = Math.max(error, Math.abs(Math.fround(linear + sum[i]) - out[i]))
  }
  const residual = { file: write('stems', 'Safety and rounding', sum), gain: 1 }
  sumOrder.push(residual.file)
  const scenes = c.scenes.map(({ score, repeat, transition }, i) => ({
    name: score.name,
    start: starts[i],
    end: starts[i + 1] ?? out.length,
    bpm: score.bpm,
    bars: score.hits.length / 4,
    repeat,
    transition,
    levels: score.levels,
    masterDb: score.master,
    safety: score.safety,
  }))
  const bars = scenes.reduce((n, s) => n + s.bars * s.repeat, 0)
  const manifest = {
    format: 'zaagdaw-chain-print/1',
    score: 'chain.json',
    scoreVersion: c.version,
    name: c.name,
    sampleRate: sr,
    frames: out.length,
    bars,
    starts,
    scenes,
    channels: 1,
    encoding: 'float32le',
    master,
    stems: tracks,
    residual,
    sumOrder,
    maxFloat32NullError: error,
  }
  const notes = [
    c.name,
    bars + ' bars · ' + sr + ' Hz · mono 32-bit float · ' + out.length + ' frames',
    master.lufs.toFixed(2) + ' LUFS · ' + master.truePeakDb.toFixed(2) + ' dBTP estimated',
    '',
    'Rebuilding the master',
    'Import only the stems folder. Align all files at frame zero, with unity gain and no normalisation.',
    'The stem faders, scene master gains, ducking and boundary fades are already printed.',
    'Joint drive is an additive difference. A carried Drag stays in the lanes that produced it.',
    'The last file restores the safety knee and float rounding. Remove it before changing the mix.',
    'Silent lanes are omitted. Compare the sum against the file in mix.',
    'Maximum sample error in the listed float32 sum order is ' + error.toExponential(3) + '.',
    ...sumOrder,
    '',
    'Scene starts in frames',
    ...scenes.map(
      (s) =>
        s.start +
        '  ' +
        s.name +
        ' · ' +
        s.bpm +
        ' BPM · ' +
        s.bars +
        ' bars × ' +
        s.repeat +
        ' · ' +
        s.transition,
    ),
    '',
    'Open chain.json to edit the arrangement. Repeats use their original wraps.',
    'Carry passes a final Drag into the next entry. The last scene always releases.',
    ...(c.scenes.some((s) => s.score.clip)
      ? ['The editable chain includes sample audio. Check permission before sharing.']
      : []),
  ]
  files['chain.json'] = strToU8(JSON.stringify(c, null, 2))
  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2))
  files['Read me.txt'] = strToU8(notes.join('\r\n') + '\r\n')
  return files
}

export function chainArchive(c: Chain, onScene?: OnScene): Uint8Array {
  return zipSync(filesFor(c, onScene), { level: 0, mtime: new Date(1980, 0, 1) })
}
