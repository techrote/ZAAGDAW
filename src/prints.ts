import { zipSync, strToU8 } from 'fflate'
import { create, lanes, type Score } from './score.ts'
import { printRange, frame, ticks, type Render } from './engine.ts'
import { measure } from './meter.ts'
import { encodeWav } from './wav.ts'
import type { Lane } from './mixer.ts'

const names: Record<Lane, string> = {
  front: 'Front',
  body: 'Body',
  upper: 'Upper',
  bus: 'Joint drive delta',
  pluck: 'Reply',
  pad: 'Chord bed',
  sub: 'Support sub',
  tick: 'Tick',
  sample: 'Sample',
  aux: 'Upper FX return',
}

function changes(s: Score) {
  const entries: string[] = []
  const visit = (path: string, a: unknown, b: unknown) => {
    if (a === b) return
    if (
      Array.isArray(a) &&
      Array.isArray(b) &&
      (a.some((v) => typeof v === 'object') || b.some((v) => typeof v === 'object'))
    ) {
      for (let i = 0; i < Math.max(a.length, b.length); i++) visit(path + '[' + i + ']', a[i], b[i])
    } else if (
      a &&
      b &&
      typeof a === 'object' &&
      typeof b === 'object' &&
      !Array.isArray(a) &&
      !Array.isArray(b)
    ) {
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
        visit(path ? path + '.' + k : k, (a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])
      }
    } else {
      const from = JSON.stringify(a) ?? 'absent',
        to = JSON.stringify(b) ?? 'absent'
      if (from !== to) entries.push(path + '  ' + from + ' → ' + to)
    }
  }
  // Never print the sample's base64 payload in the human-readable summary.
  visit('', create(), { ...s, clip: s.clip && { name: s.clip.name, rate: s.clip.rate } })
  return entries
}

function safeName(s: string) {
  return (
    Array.from(
      s
        .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
      .slice(0, 58)
      .join('') || 'Scene'
  )
}

function headroom(m: ReturnType<typeof measure>) {
  return { ...m, headroomDb: -m.truePeakDb }
}

/** Print the exact current render without per-stem normalisation or limiting.
 * A fixed ZIP timestamp makes identical render bundles byte-repeatable.
 */
export function archive(s: Score, r: Render, returnBar: boolean) {
  const files: Record<string, Uint8Array> = {}
  const range = (x: Float32Array) => printRange(x, s, returnBar)
  const length = frame((s.hits.length + (returnBar ? 4 : 0)) * ticks, s.sr, s.bpm)
  const album = safeName(s.name) + ' · R' + s.revision
  const preset = [s.version, s.voice.color, s.voice.mode, s.voice.routing, s.seed, s.revision].join('/')
  const info: Record<string, { peakDb: number; rmsDb: number }> = {}
  const db = (x: number) => 20 * Math.log10(Math.max(1e-6, x))
  let track = 0

  // Stems stay separate even if numerically identical, because equal lanes
  // still need two faders. Skip silent lanes, share monitors with the dry taps.
  function write(group: string, label: string, x: Float32Array) {
    if (x.length !== length) throw Error('Stem print length mismatch')
    let peak = 0,
      energy = 0
    for (const v of x) {
      peak = Math.max(peak, Math.abs(v))
      energy += v * v
    }
    if (!Number.isFinite(peak)) throw Error('Invalid PCM at ' + label)
    const title = album + ' - ' + label
    const path = group + '/' + String(++track).padStart(2, '0') + ' ' + title + '.wav'
    files[path] = encodeWav(x, s.sr, { title, artist: 'ZAAGDAW', album, track, preset })
    info[path] = { peakDb: db(peak), rmsDb: db(Math.sqrt(energy / x.length)) }
    return path
  }
  function optional(group: string, label: string, pcm: Float32Array) {
    return pcm.some((v) => v !== 0) ? write(group, label, range(pcm)) : null
  }

  const master = range(r.out),
    pre = range(r.pre)
  const mixFile = write('mix', 'Mix', master)
  const preFile = write('mix', 'Pre-master', pre)
  const output = headroom(measure(master, s.sr))
  const before = headroom(measure(pre, s.sr))
  const stems = Object.fromEntries(
    lanes.map((lane) => {
      const stem = optional('stems', names[lane], r.stems[lane])
      const changed = s.routes.some((route, i) => route.target === lane && r.removed[i].some((v) => v !== 0))
      const dry = changed ? optional('taps', 'Before ducking - ' + names[lane], r.dry[lane]) : stem
      return [lane, { stem, dry, gain: s.levels[lane] }]
    }),
  ) as Record<Lane, { stem: string | null; dry: string | null; gain: number }>
  const marker = s.routes.some((k) => k.detector === 'return' && k.enabled)
    ? optional('keys', 'Return marker', r.marker)
    : null
  const routes = s.routes.map((route, i) => ({
    ...route,
    detectorFile: route.detector === 'return' ? marker : stems[route.detector].dry,
    removedFile: optional('taps', 'Cut ' + (i + 1) + ' - ' + names[route.target], r.removed[i]),
  }))

  // Joint drive is additive only as a difference. Print the corresponding
  // complete kick output too, clearly outside the set used to reconstruct.
  let kickBus: string | null = null
  if (stems.bus.stem) {
    const kick = new Float32Array(r.out.length)
    for (const key of ['front', 'body', 'upper', 'bus'] as const) {
      const x = r.stems[key],
        gain = s.levels[key]
      for (let i = 0; i < x.length; i++) kick[i] += x[i] * gain
    }
    kickBus = optional('taps', 'Combined kick with drive', kick)
  }

  const diff = changes(s)
  const manifest = {
    format: 'zaagdaw-print/1',
    score: 'score.json',
    scoreVersion: s.version,
    revision: s.revision,
    preset,
    name: s.name,
    bpm: s.bpm,
    sampleRate: s.sr,
    frames: length,
    channels: 1,
    encoding: 'float32le',
    loopFrames: r.out.length,
    returnBar,
    bars: s.hits.length / 4,
    landingBeat: s.fill.land,
    preMaster: { file: preFile, ...before },
    master: { file: mixFile, ...output, gainDb: s.master, safety: s.safety },
    stems,
    routes,
    kickBus,
    levels: info,
    changesFromDefault: diff,
    events: r.events,
    voicings: r.chords,
  }
  const levels = (m: typeof output) =>
    m.lufs.toFixed(2) +
    ' LUFS · ' +
    m.truePeakDb.toFixed(2) +
    ' dBTP · ' +
    m.headroomDb.toFixed(2) +
    ' dB headroom'
  const notes = [
    album,
    s.bpm + ' BPM · ' + manifest.bars + ' bars' + (returnBar ? ' plus the first bar again' : ''),
    s.sr + ' Hz · mono float WAV · ' + length + ' frames per file · all start at frame zero',
    'Score ' +
      s.version +
      ' · seed ' +
      s.seed +
      ' · ' +
      s.voice.color +
      ' · ' +
      s.voice.mode +
      ' · ' +
      s.voice.routing +
      ' · ' +
      s.voice.oversample +
      '×',
    s.clip ? 'The project contains an embedded sample. Check permission before sharing.' : '',
    '',
    'Rebuild the pre-master',
    'Load only the stems folder. Set each linear gain once, with no automatic normalisation.',
    'Silent lanes are omitted. Sum the lanes in the following order and compare against the pre-master.',
    ...lanes.map((k) => '  ' + names[k] + '  ×' + s.levels[k] + '  ' + (stems[k].stem ?? '(silent)')),
    '',
    'Monitoring only',
    'Dry taps are pre-duck sources, after voice synthesis and drive. Unchanged taps point to their stem.',
    'Detector paths are in manifest.json. Add the removed cuts back to the unscaled target to restore its original.',
    'The bus stem is the additive difference from joint distortion. Any combined kick tap already includes it.',
    'Keys, taps and mixes are for comparison only. Keep them out of the stem sum.',
    '',
    'Levels',
    'Pre-master  ' + levels(before),
    'Mix  ' + levels(output),
    'Master gain ' + s.master + ' dB · safety knee ' + (s.safety ? 'on' : 'off') + ' · no audition trim',
    'Mono BS.1770 loudness and 4× true-peak estimate. Negative headroom indicates an over.',
    '',
    'Changes from the initial ' + create().name + ' score (zero-based indices)',
    ...(diff.length ? diff : ['Unchanged.']),
  ]
  files['score.json'] = strToU8(JSON.stringify(s, null, 2))
  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2))
  files['Read me.txt'] = strToU8(notes.join('\r\n') + '\r\n')
  return zipSync(files, { level: 0, mtime: new Date(1980, 0, 1) })
}
