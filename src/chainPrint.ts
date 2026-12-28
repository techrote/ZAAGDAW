import { strToU8, zipSync } from 'fflate'
import { renderChainStems, type Chain, type OnScene } from './chain.ts'
import { measure } from './meter.ts'
import { lanes } from './score.ts'
import type { Lane } from './mixer.ts'
import { encodeStereo, encodeWav, wavBuffer } from './wav.ts'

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
  const { sr, out, starts, stems, side } = renderChainStems(c, onScene, wavBuffer)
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
  function write(group: string, label: string, x: Float32Array, stereo?: Float32Array) {
    const title = album + ' - ' + label
    const file = group + '/' + String(++track).padStart(2, '0') + ' ' + title + '.wav'
    const meta = { title, artist: 'ZAAGDAW', album, track, preset: c.version }
    files[file] = stereo ? encodeStereo(x, stereo, sr, meta) : encodeWav(x, sr, meta, true)
    return file
  }
  const master = { file: write('mix', 'Master', out, side), ...measure(out, sr, side) }
  const sumOrder: string[] = []
  const tracks = {} as Record<Lane, { stem: string | null; gain: number }>
  const sum = wavBuffer(out.length)
  const hatsOnly =
    c.scenes.some(({ score }) => score.support.air) &&
    !c.scenes.some(({ score }) => !score.support.air && score.support.tick > 0 && score.levels.tick > 0)
  for (const lane of lanes) {
    const x = stems[lane]
    const title = lane === 'tick' && hatsOnly ? 'Hats and microperc' : titles[lane]
    const stem = x.some((v) => v !== 0) ? write('stems', title, x) : null
    tracks[lane] = { stem, gain: 1 }
    if (stem) {
      sumOrder.push(stem)
      for (let i = 0; i < x.length; i++) sum[i] += x[i]
    }
  }
  // Compare to the actual master in the identical float32 accumulation
  // order documented for a DAW. This includes safety and arithmetic residue.
  let error = 0
  let maxRemixError = 0
  for (let i = 0; i < sum.length; i++) {
    const linear = sum[i]
    sum[i] = out[i] - linear
    const restored = Math.fround(linear + sum[i])
    if (side) {
      const left = Math.fround(out[i] + side[i])
      const right = Math.fround(out[i] - side[i])
      maxRemixError = Math.max(
        maxRemixError,
        Math.abs(Math.fround(linear + side[i]) - left),
        Math.abs(Math.fround(linear - side[i]) - right),
      )
      error = Math.max(
        error,
        Math.abs(Math.fround(restored + side[i]) - left),
        Math.abs(Math.fround(restored - side[i]) - right),
      )
    } else {
      maxRemixError = Math.max(maxRemixError, Math.abs(linear - out[i]))
      error = Math.max(error, Math.abs(restored - out[i]))
    }
  }
  const residual = { file: write('reconstruction', 'Master correction', sum), gain: 1 }
  sumOrder.push(residual.file)
  // A single stereo difference stem keeps all the mono processing lanes
  // reusable. Duplicate the centred stems at unity, then add this pair last.
  const width = side
    ? { file: write('stems', 'Upper FX width', new Float32Array(out.length), side), gain: 1, channels: 2 }
    : undefined
  if (width) sumOrder.push(width.file)
  const remixOrder = sumOrder.filter((file) => file !== residual.file)
  const scenes = c.scenes.map(({ score, repeat, transition }, i) => ({
    name: score.name,
    start: starts[i],
    end: starts[i + 1] ?? out.length,
    bpm: score.bpm,
    bars: score.hits.length / 4,
    repeat,
    transition,
    ...(side ? { width: c.scenes[i].width ?? [0, 0] } : {}),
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
    channels: side ? 2 : 1,
    ...(width ? { width, stemChannels: 1, monoRouting: 'duplicate-to-LR-at-unity' } : {}),
    encoding: 'float32le',
    master,
    stems: tracks,
    remixOrder,
    maxRemixError,
    residual,
    sumOrder,
    maxFloat32NullError: error,
  }
  const notes = [
    c.name,
    bars +
      ' bars · ' +
      sr +
      ' Hz · ' +
      (side ? 'stereo' : 'mono') +
      ' 32-bit float · ' +
      out.length +
      ' frames',
    master.lufs.toFixed(2) + ' LUFS · ' + master.truePeakDb.toFixed(2) + ' dBTP estimated',
    '',
    'Editing the mix',
    'Import only the stems folder. Align all files at frame zero, with unity gain and no normalisation.',
    'Stem faders, scene master gains, ducking and boundary fades are printed. Silent lanes are omitted.',
    'Joint drive is an additive difference. A carried Drag stays in the lanes that produced it.',
    ...(side
      ? [
          'Send each mono stem equally to L and R at unity. Disable pan-law attenuation.',
          'Add the stereo Upper FX width stem last. Muting that one stereo stem restores the centred mix.',
        ]
      : []),
    'Allow headroom. The stems sum before master safety. Maximum difference from the master is ' +
      maxRemixError.toExponential(3) +
      '.',
    '',
    'Rebuilding the master',
    'For this check only, include Master correction from reconstruction at unity in the order below.',
    'It restores master safety and float rounding. Keep it out of edits and never normalise it.',
    'Compare the sum against the file in mix.',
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
