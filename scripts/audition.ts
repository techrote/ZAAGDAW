/** npm run audition [-- --verify]. All sounds are generated locally by the
 * editor engine. Optional FFmpeg audit checks the written blind audio. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { printRange, render, slice } from '../src/engine.ts'
import { measure } from '../src/meter.ts'
import { rng, type Score } from '../src/score.ts'
import { adjusted, experiment, trials, trims, type Meter, type Trial } from '../src/trials.ts'
import { encodeWav } from '../src/wav.ts'

type Color = Score['voice']['color']
type SetName = Trial | 'one-hit' | 'four-beat' | 'level-only'
const root = resolve(import.meta.dirname, '..', 'renders', 'audition')
const setups: Record<SetName, string[]> = {
  ...trials,
  'one-hit': ['Flat', 'Turn', 'Moving EQ'],
  'four-beat': ['Dry', 'Upper drive'],
  'level-only': ['Reference', 'Reference plus 1.5 dB'],
}
const fixed = new Set<SetName>(['payoff', 'placement', 'link', 'memory', 'handover', 'level-only'])
const prompts: Record<SetName, string> = {
  vowel: 'Imitate the tail. What direction did it take? Listen particularly in the third bar.',
  pace: 'Follow the fast edges, then the slower movement. Which change broke the count?',
  payoff: 'Keep tapping through the fourth bar. When did the low return feel strongest?',
  link: 'Did the ending prepare the next downbeat? Try to describe how.',
  memory: 'Imitate the answer near the end of bar four. Did a preceding sound help?',
  drive: 'Point to the first moment where the attack or weight changed. Did the grain help?',
  handover: 'At beat 15, can you sing the reply over the rough sound? Did anything else disappear?',
  placement: 'Did you expect where the edit would land? Would you replay the surprise?',
  harmony: 'Does the top carry the harmonic movement even when the bottom seems still?',
  revision: 'Compare the weight, edge and space for a faster reply. Which change survives a repeat?',
  'one-hit': 'Describe the turn before you hear a phrase. Which version has a voice?',
  'four-beat': 'Listen to the attack and roughness with no supporting instruments.',
  'level-only': 'An independent calibration. What changed? Decide before looking at the key.',
}

function source(color: Color, group: SetName, index: number) {
  const s =
    group === 'four-beat'
      ? experiment('drive', index, color)
      : group === 'one-hit'
        ? experiment('vowel', index, color)
        : group === 'level-only'
          ? experiment('vowel', 0, color)
          : experiment(group, index, color)
  const label = setups[group][index]
  s.name = color + ' · ' + group + ' · ' + label
  if (group === 'one-hit' || group === 'four-beat') {
    s.hits[0].action = 'turn'
    s.hits[0].source = 'patch'
    s.hits[0].curve = null
  }
  if (group === 'level-only' && index === 1) s.master += 1.5
  const { out } = render(s)
  const samples =
    group === 'one-hit'
      ? slice(out, s, 0, 1)
      : group === 'four-beat'
        ? slice(out, s, 0, 4)
        : printRange(out, s, true)
  return { s, label, samples, levels: measure(samples, s.sr) }
}

// For a one-shot, compare a loop of four hits instead of treating a short
// sample padded to a 400 ms block as a programme. Retain both readings.
function matchedMeasure(x: Float32Array, group: SetName, sr: number, single: Meter) {
  if (group !== 'one-hit') return single
  const repeated = new Float32Array(4 * x.length)
  for (let i = 0; i < 4; i++) repeated.set(x, i * x.length)
  const meter = measure(repeated, sr)
  meter.truePeakDb = Math.max(meter.truePeakDb, single.truePeakDb)
  return meter
}

function audit(path: string, repeatFrames: number) {
  const repeat = repeatFrames ? 'aloop=loop=3:size=' + repeatFrames + ',' : ''
  const data = execFileSync(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-i',
      path,
      '-af',
      repeat + 'ebur128=metadata=1:peak=true,ametadata=print:file=-',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8', windowsHide: true },
  )
  const lufs = Number(Array.from(data.matchAll(/lavfi\.r128\.I=([-\d.]+)/g)).at(-1)?.[1])
  const peak = Number(Array.from(data.matchAll(/lavfi\.r128\.true_peak=([-\d.]+)/g)).at(-1)?.[1])
  const truePeakDb = 20 * Math.log10(peak)
  if (!Number.isFinite(lufs + truePeakDb) || truePeakDb > -1 || lufs < -100)
    throw Error('FFmpeg level check failed at ' + path)
  return { lufs, truePeakDb }
}

function blindOrder(n: number, seed: number) {
  const random = rng(seed)
  const order = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  const repeat = Math.floor(random() * n)
  const options = Array.from({ length: n + 1 }, (_, i) => i).filter(
    (i) => order[i] !== repeat && order[i - 1] !== repeat,
  )
  order.splice(options[Math.floor(random() * options.length)], 0, repeat)
  return order
}

function audition(color: Color, group: SetName, seed: number) {
  const folder = join(root, color, group)
  for (const sub of ['blind', 'source']) mkdirSync(join(folder, sub), { recursive: true })
  const sources = setups[group].map((_, i) => source(color, group, i))
  const matched = !fixed.has(group)
  const meters = sources.map((t) => matchedMeasure(t.samples, group, t.s.sr, t.levels))
  const gains = trims(meters, matched)
  const items = sources.map(({ s, label, samples, levels }, i) => {
    const id = [s.version, color, group, i, s.seed, s.revision].join('/')
    const album = 'ZAAGDAW · ' + color + ' · ' + group + ' · R' + s.revision
    const file = 'source/' + (i + 1) + ' ' + s.name + ' · R' + s.revision
    const original = encodeWav(samples, s.sr, {
      title: s.name,
      artist: 'ZAAGDAW',
      album,
      track: i + 1,
      preset: id,
    })
    writeFileSync(join(folder, file + '.wav'), original)
    writeFileSync(join(folder, file + '.json'), JSON.stringify(s, null, 2))
    const x = adjusted(samples, gains[i])
    const presentation = measure(x, s.sr)
    const check = matchedMeasure(x, group, s.sr, presentation)
    if (check.truePeakDb > -1.799 || check.lufs <= -110)
      throw Error(s.name + ' failed the peak or silence check')
    for (const prev of sources.slice(0, i)) {
      if (prev.samples.length === samples.length && samples.every((v, k) => prev.samples[k] === v))
        throw Error(s.name + ' is indistinguishable from ' + prev.label)
    }
    return {
      x,
      record: {
        label,
        id,
        source: file + '.wav',
        score: file + '.json',
        original: levels,
        comparisonInput: meters[i],
        trimDb: gains[i],
        presentation,
        comparisonOutput: check,
      },
    }
  })
  const values = items.map((i) => i.record.comparisonOutput.lufs)
  const spread = Math.max(...values) - Math.min(...values)
  if (matched && spread > 0.3) throw Error(group + ' exceeds the 0.3 LU spread')

  const order = blindOrder(items.length, seed)
  const first = sources[0]
  const reveal = order.map((index, i) => {
    const key = String.fromCharCode(65 + i)
    const blind = color + ' · ' + group + ' · ' + key
    const file = 'blind/' + blind + '.wav'
    const wav = encodeWav(items[index].x, first.s.sr, {
      title: blind,
      album: color + ' · ' + group,
      track: i + 1,
      artist: 'ZAAGDAW',
      preset: key,
    })
    writeFileSync(join(folder, file), wav)
    const repeatOf = order.indexOf(index) < i ? String.fromCharCode(65 + order.indexOf(index)) : null
    const ffmpeg = process.argv.includes('--verify')
      ? audit(join(folder, file), group === 'one-hit' ? items[index].x.length : 0)
      : null
    return { key, file, repeatOf, ffmpeg, ...items[index].record }
  })
  const checks = reveal.flatMap((r) => (r.ffmpeg ? [r.ffmpeg] : []))
  const loudness = checks.map((m) => m.lufs)
  const ffmpeg = checks.length
    ? {
        spreadLU: Math.max(...loudness) - Math.min(...loudness),
        highestDbTP: Math.max(...checks.map((m) => m.truePeakDb)),
      }
    : null
  if (matched && ffmpeg && ffmpeg.spreadLU > 0.3) throw Error(group + ' failed the FFmpeg match check')
  const peakDb = Math.max(...items.map((i) => i.record.comparisonOutput.truePeakDb))
  const summary = {
    color,
    group,
    seed,
    sampleRate: first.s.sr,
    frames: first.samples.length,
    bpm: first.s.bpm,
    range:
      group === 'one-hit'
        ? 'first beat'
        : group === 'four-beat'
          ? 'first bar'
          : first.s.hits.length / 4 + ' bars plus printed return',
    meter:
      group === 'one-hit'
        ? 'LUFS on four repetitions, peak on the louder of single and repeated'
        : 'LUFS and 4× estimated true peak on the entire printed phrase',
    gainPolicy: matched ? 'one playback gain per version' : 'one shared gain preserves the common events',
    matched,
    spreadLU: spread,
    highestDbTP: peakDb,
    ffmpeg,
  }
  writeFileSync(join(folder, 'manifest.json'), JSON.stringify({ ...summary, reveal }, null, 2))
  writeFileSync(
    join(folder, 'Reveal.txt'),
    [
      color + ' · ' + group,
      summary.range + ' · ' + summary.gainPolicy,
      summary.meter,
      '',
      ...reveal.map(
        (r) =>
          r.key +
          '    ' +
          r.label +
          (r.repeatOf ? ' (repeat of ' + r.repeatOf + ')' : '') +
          '    ' +
          r.trimDb.toFixed(3) +
          ' dB trim    ' +
          r.comparisonOutput.lufs.toFixed(3) +
          ' LUFS    ' +
          r.comparisonOutput.truePeakDb.toFixed(2) +
          ' dBTP',
      ),
    ].join('\r\n'),
  )
  console.log(
    color,
    group,
    summary.range,
    matched ? 'matched' : 'fixed',
    spread.toFixed(3) + ' LU spread',
    peakDb.toFixed(2) + ' dBTP max',
  )
  return { ...summary, originals: items.length, blind: order.length }
}

const groups = Object.keys(setups) as SetName[]
const results = (['zaag', 'krach'] as const).flatMap((color, c) =>
  groups.map((group, i) => audition(color, group, 0x51c7 + 1000003 * c + 337 * i)),
)
writeFileSync(join(root, 'summary.json'), JSON.stringify(results, null, 2))
writeFileSync(
  join(root, 'Start here.txt'),
  [
    'ZAAGDAW · Original listening experiments',
    '',
    'Start at low playback gain. Use one colour and group at a time. Listen to the blind folder first.',
    'There is one hidden repeat per set. Try reverse order on the second pass. Pick a favourite and a time.',
    'Stay with sound before naming controls. Record gesture, movement, surprise and return separately.',
    'The source folder has untrimmed renders and editable scores. Reveal.txt identifies the blind choices.',
    'Read manifest.json for exact playback gains and frame counts. The WAVs already include their trims.',
    'Gaps, cue tests and shifted placements share a gain to preserve the common hits. Differences in loudness remain.',
    'Run the level-only calibration separately. Its gain difference is intentional.',
    'A familiar phrase cannot test a genuinely cold response twice. Treat repeat impressions as exploratory.',
    '',
    ...groups.map((g) => g + '    ' + prompts[g]),
  ].join('\r\n'),
)
