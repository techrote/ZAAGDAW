import { beatAt, frameAtBeat, comparisonRanges, sameGrid, validateTakebook, type Takebook } from './takebook.ts'
import { stereoEnabled, widthPreview, type Width } from './width.ts'
import { reworkPair } from './rework.ts'
import { backwash } from './backwash.ts'
import { riptide } from './riptide.ts'
import { frontPair } from './landfall.ts'
import { breakwater } from './breakwater.ts'
import { choices, compare } from './variations.ts'
import { by, esc, icon, opts, pad, wave, type Icon } from './design.ts'
import { demo, demoNames } from './catalog.ts'
import { maxChainBars, validateChain, type Chain, type renderChain } from './chain.ts'
import { songs, songs04, voiceOn04 } from './songs.ts'
import { performanceSong } from './performance.ts'
import { crosscurrent } from './crosscurrent.ts'
import { undertongue } from './undertongue.ts'
import { stressDemo } from './stress.ts'
import { Player } from './player.ts'
import { encodeStereo, encodeWav } from './wav.ts'
import type { Score } from './score.ts'

type Host = {
  current: () => Score
  edit: (score: Score, slot: number) => void
  stop: () => void
  volume: () => number
  worker: () => Worker
  download: (data: Uint8Array | string, name: string, type: string) => void
  recover: () => Chain | Takebook | null
  save: (chain: Chain | Takebook) => boolean
}
type Entry = Chain['scenes'][number]
type Print = ReturnType<typeof renderChain>

const make = (score: Score): Entry => ({ score: structuredClone(score), repeat: 1, transition: 'cut' })
function button(action: string, title: string, sym?: Icon, label = '', cls = '', disabled = false) {
  return `<button data-arr="${action}" title="${esc(title)}" aria-label="${esc(title)}" class="${cls}" ${disabled ? 'disabled' : ''}>${sym ? icon(sym) : ''}${esc(label)}</button>`
}
const time = (n: number) => Math.floor(n / 60) + ':' + pad(Math.floor(n) % 60)

// Scene indices and whole-bar offsets, end exclusive. Use the actual scene
// origins because Chain rounds each scene separately on the sample clock.
const passages: [string, number, number, number, number][] = [
  ['Opening · 4 bars', 0, 0, 0, 4],
  ['Zaag to krach · 0:22.86', 1, 6, 2, 2],
  ['Three-bar hold · 0:45.71', 3, 7, 4, 4],
  ['False start + return · 1:08.93', 5, 6, 7, 2],
  ['Final return · 1:48.57', 9, 6, 10, 4],
]

// A legacy file acquires neutral controls at the end of each voice object
// when validated. Field order must not turn the same score into an edit.
function scoreKey(c: Chain) {
  return JSON.stringify(c.scenes, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  )
}

export function mountChain(host: Host) {
  const bank = songs()
  const sets = bank.map((c, i) => [{ ...songs04()[i], name: c.name + ' · 0.4' }, c, voiceOn04(i)])
  const reprise = [{ ...performanceSong(), name: 'Undertongue · 0.6' }, undertongue()]
  const groups = [...sets, reprise]
  const el = document.createElement('dialog')
  el.id = 'arrange'
  el.setAttribute('aria-labelledby', 'chainHeading')
  el.innerHTML = `
  <div class="chainHead">
    <h2 id="chainHeading">${icon('Waypoints', 20)} Scene chain</h2>
    <input id="chainName" aria-label="Chain name" maxlength="99" spellcheck="false">
    <select id="makePair" aria-label="Compare takes"><option value="">Compare…</option>${opts(choices, '')}</select>
    ${button('undo', 'Undo chain edit', 'Undo2')}
    ${button('close', 'Back to scene editor', 'X')}
  </div>
  <div class="chainTools">
    ${button('new', 'Start a new chain from the editor', 'Plus', 'New')}
    ${button('open', 'Open chain JSON', 'FolderOpen', 'Open')}
    <input hidden type="file" accept=".json" id="chainFile">
    ${button('save', 'Save chain JSON', 'Save', 'Save chain')}
    ${button('zip', 'Export aligned WAV stems, master and project up to ' + maxChainBars + ' bars', 'Download', 'Stems ZIP')}
    <div class="spacer"></div><small>SONGS</small>
    ${button('riptide12', 'Compare 0.11 and 0.12.1 on-beat hats · 32 bars at 192 BPM', undefined, 'Riptide A/B')}
    ${button('backwash12', 'Compare 0.11 and 0.12.1 on-beat hats · 8 bars at 164 BPM', undefined, 'Backwash A/B')}
    ${button('riptide', 'Load Riptide 0.11', undefined, 'Riptide 0.11')}
    ${button('backwash', 'Load Backwash 0.11', undefined, 'Backwash 0.11')}
    ${button('frontPair', 'Breakwater · compare 0.9 and 0.10', undefined, 'Breakwater A/B')}
    ${button('breakwater', 'Load Breakwater 0.9 · 48 bars at 200 BPM', undefined, '0.9')}
    ${button('crosscurrent', 'Load Crosscurrent · 28 bars at 192 BPM', undefined, 'Crosscurrent')}
    ${button('undertongue', 'Load Undertongue · 84 bars at 168 BPM', undefined, 'Undertongue')}
    ${bank.map((c, i) => button('song' + i, 'Load ' + c.name, undefined, c.name)).join('')}
  </div>
  <div class="chainDeck">
    ${button('play', 'Play or pause the chain', 'Play', 'Play chain', 'accent')}
    ${button('stop', 'Stop and rewind', 'Square')}
    <div class="chainWave" title="Click to seek">
      <canvas id="chainPlot"></canvas><div class="chainMarks"></div><i id="chainNeedle"></i>
    </div>
    <small id="chainTime"></small>
    ${button('width', 'Shape stereo width on the upper effects', undefined, 'FX width')}
    ${button('wav', 'Export whole chain as WAV', 'Download', 'Export WAV', 'white')}
  </div>
  <div id="widthPanel" hidden>
    <div class="widthControls">
      <select id="widthRow" aria-label="FX width scene"></select>
      ${['Start', 'End'].map((label, i) => '<label class="param"><span>' + label + '</span><output></output><input aria-label="Width ' + label.toLowerCase() + '" type="range" id="width' + i + '" data-unit="%" min="0" max="1" step="0.01"></label>').join('')}
      ${button('widthCue', 'Play from this scene', 'Play', 'Cue')}
      ${button('widthReset', 'Set this scene to mono', undefined, 'Reset')}
      ${button('fold', 'Check the mono sum during playback. Exports retain the written width.', undefined, 'Mono check')}
    </div>
    <p id="widthInfo" class="foot"></p>
  </div>
  <div id="chainRows"></div>
  <div id="chainPair" hidden>
    <small id="pairNote"></small>
    ${button('takeA', 'Original 0.4 print', undefined, 'A · 0.4')}
    ${button('takeB', '0.5 performance', undefined, 'B · 0.5')}
    ${button('takeC', '0.5 patch only, original 0.4 events and mix', undefined, 'C · New voice on 0.4')}
    <select id="pairRange" aria-label="Comparison loop">
      <option value="0">Full song</option>
      <option value="1">Opening · 4 bars</option>
      <option value="2">Answer · 4 bars</option>
      <option value="3">Break + return · 4 bars</option>
    </select>
    <span class="foot">Exports use the full selected take.</span>
  </div>
  <div id="myPair" hidden>
    <div class="pairActions">
      ${button('mark', 'Mark the beat under the playhead', undefined, 'Mark beat')}
      ${button('recall', 'Cue the marked beat', undefined, 'Bar 1.1')}
      <select id="favouriteTake" aria-label="Favourite take"><option value="">No favourite</option><option value="0">Prefer A</option><option value="1">Prefer B</option></select>
      ${button('notes', 'Show listening notes', undefined, 'Notes')}
      ${button('savePair', 'Save both takes and listening notes', 'Save', 'Save A/B')}
      ${button('finishPair', 'Leave A/B with this chain. Undo restores both takes.', undefined, 'Keep selected')}
    </div>
    <div id="pairNotes" hidden>
      <input id="pairReason" maxlength="500" placeholder="What worked at this beat?" aria-label="Why this take">
      <input id="pairObjection" maxlength="500" placeholder="What got in the way on repeat?" aria-label="Objection">
    </div>
  </div>
  <div class="chainAdd"></div>
  <p class="chainHelp">Click a name to cue a scene. Join plays from two beats before its end. Carry passes a final Drag tail to the next scene. Drag + carry rewrites the last hit. After editing, return here to update the row.</p>
  <small id="chainStatus" role="status"></small>`
  document.body.append(el)
  const rows = by('chainRows'),
    name = by<HTMLInputElement>('chainName')
  const control = (action: string) => el.querySelector<HTMLButtonElement>('[data-arr="' + action + '"]')!
  const widthRow = by<HTMLSelectElement>('widthRow')
  const widthPanel = by('widthPanel')
  const widths = [0, 1].map((i) => by<HTMLInputElement>('width' + i))
  let mono = false
  const player = new Player()
  player.loop = false
  const initial = (): Chain => ({
    version: 'zaagdaw/chain-1',
    name: (host.current().name + ' chain').slice(0, 99),
    scenes: [make(host.current())],
  })
  let chain: Chain, editing: Entry | undefined
  let book: Takebook | undefined
  const history: { chain: Chain; editing?: Entry; book?: Takebook }[] = []
  const persist = () => host.save(book ?? chain)
  const menu = by<HTMLSelectElement>('makePair')
  const favourite = by<HTMLSelectElement>('favouriteTake')
  const reason = by<HTMLInputElement>('pairReason')
  const objection = by<HTMLInputElement>('pairObjection')
  function bookView() {
    menu.hidden = !!book
    menu.title = editing
      ? 'Compare the saved chain. Update the scene first to include live edits.'
      : 'Compare two versions of this chain'
    by('myPair').hidden = !book
    if (!book) return
    const n = book.beat
    control('recall').textContent = 'Bar ' + (1 + (n >> 2)) + '.' + ((n % 4) + 1)
    control('recall').disabled = !print && !partial
    favourite.value = book.favourite == null ? '' : String(book.favourite)
    reason.value = book.reason
    objection.value = book.objection
    control('notes').classList.toggle('on', !!(book.reason || book.objection) || !by('pairNotes').hidden)
  }
  function updateBook(next: Chain): Takebook | undefined {
    if (!book) return
    if (!sameGrid(book.a, next))
      throw Error('Keep selected before changing scene lengths, repeats, tempo or rate.')
    return { ...book, [book.selected ? 'b' : 'a']: next }
  }
  let job: Worker | undefined,
    zip: Worker | undefined,
    print: Print | undefined,
    pendingPlay = false,
    pendingWav = false
  let timer = 0,
    frame = 0,
    active = -1,
    cached = true
  let pendingCue: { row: number; join: boolean } | undefined
  // Keep an immutable, playable view of the finished part of a long song.
  // The complete print is the only source for WAV, save and comparisons.
  let partial: Print | undefined,
    buffered = 0,
    waitAt: number | undefined
  function playable(p: Print) {
    if (p !== partial) return view(p)
    return view({ ...p, out: p.out.subarray(0, buffered), side: p.side?.subarray(0, buffered) })
  }
  const jobs = new Set<Worker>()
  type Take = { chain: Chain; print: Print; gains: number[] }
  let takes: Take[] = []
  const range = by<HTMLSelectElement>('pairRange')
  const originalOptions = range.innerHTML
  let ranges: [number, number][] = []
  let selected = 1
  function view(p: Print) {
    const excerpt = Number(range.value)
    const [start, end] = ranges[excerpt] ?? [0, p.out.length]
    const gain = takes[selected]?.gains[excerpt] ?? 1
    return { x: p.out, side: mono ? undefined : p.side, sr: p.sr, bpm: 120, gain, start, end }
  }
  // Within each comparison all takes share scene lengths, tempos and a beat grid.
  function selectRange(which: number) {
    if (!print) return
    const playing = player.running
    player.pause(true)
    player.loop = which !== 0
    range.value = String(which)
    const v = view(print)
    player.change(v)
    player.seek(v.start)
    if (playing) player.play(v, v.start)
    transport()
  }
  function full() {
    if (range.value !== '0') selectRange(0)
  }
  function cancelMatches() {
    for (const w of jobs) w.terminate()
    jobs.clear()
  }
  function resetPair() {
    cancelMatches()
    takes = []
    ranges = []
    player.loop = false
    range.value = '0'
    by('chainPair').hidden = true
  }
  function pair() {
    const box = by('chainPair')
    box.hidden = true
    bookView()
    if (editing || !el.open) return
    const group = book ? [book.a, book.b] : groups.find((g) => g.some((c) => c.name === chain.name))
    if (!group) return
    const duet = group === reprise
    const custom = book && comparisonRanges(book.a)
    selected = book ? book.selected : takes.findIndex((t) => t.chain === chain)
    if (selected < 0) {
      selected = group.findIndex((c) => c.name === chain.name)
      if (JSON.stringify(group[selected]) !== JSON.stringify(chain)) {
        // The original 0.6 project also used the unsuffixed title.
        const key = scoreKey(chain)
        if (scoreKey(group[selected]) !== key) {
          if (!duet || selected !== 1 || scoreKey(reprise[0]) !== key) return
          selected = 0
        }
      }
    }
    if (!takes.length && !jobs.size) {
      const labels =
        custom?.map((p) => p.label) ?? (duet ? ['Full song', ...passages.map(([title]) => title)] : undefined)
      range.innerHTML = labels
        ? opts(Object.fromEntries(labels.map((label, i) => [i, label])), 0)
        : originalOptions
      for (const [i, id] of ['takeA', 'takeB'].entries()) {
        const b = control(id)
        const version = duet ? ['0.6', '0.7'][i] : ['0.4', '0.5'][i]
        const title = book ? group[i].name : version
        b.textContent = (i ? 'B · ' : 'A · ') + title
        b.title = book ? title : i ? version + ' performance' : 'Original ' + version + ' print'
        b.setAttribute('aria-label', b.title)
      }
      control('takeC').hidden = duet || !!book
    }
    box.hidden = false
    by('pairNote').textContent = takes.length ? 'LEVEL MATCHED' : 'MATCHING…'
    range.disabled = !takes.length
    for (const [i, id] of ['takeA', 'takeB', 'takeC'].entries()) {
      const b = control(id)
      b.disabled = !takes[i]
      b.classList.toggle('on', i === selected)
      b.setAttribute('aria-pressed', String(i === selected))
    }
    if (!print || takes.length || jobs.size) return
    const { starts, out, sr } = print
    const home = starts.at(-1)!
    const half = Math.round((8 * 60 * sr) / chain.scenes.at(-1)!.score.bpm)
    const bar = (scene: number, offset: number) =>
      starts[scene] + Math.round((offset * 4 * 60 * sr) / chain.scenes[scene].score.bpm)
    ranges = custom
      ? custom.map((r) => [r.start, r.end])
      : duet
        ? [[0, out.length], ...passages.map(([_, a, b, c, d]): [number, number] => [bar(a, b), bar(c, d)])]
        : [
            [0, out.length],
            [0, starts[1]],
            [starts[2], starts[3]],
            [home - half, home + half],
          ]
    const base = selected
    const results: Take[] = []
    results[base] = { chain, print, gains: ranges.map(() => 1) }
    // Compare every sibling to the same reference in parallel. Store gain
    // ratios and the most conservative reference trim for each excerpt.
    for (const [i, other] of group.entries()) {
      if (i === base) continue
      const w = host.worker()
      jobs.add(w)
      function fail(err: unknown) {
        if (!jobs.has(w)) return
        cancelMatches()
        box.hidden = true
        status(err)
      }
      w.onerror = () => fail('Comparison unavailable')
      w.onmessage = ({ data }) => {
        if (!jobs.has(w) || !print) return
        if (data.error) return fail(data.error)
        if (
          data.result.out.length !== print.out.length ||
          data.result.starts.some((p: number, j: number) => p !== starts[j])
        )
          return fail('Comparison grids differ')
        w.terminate()
        jobs.delete(w)
        const gains = data.gains.map(([a, b]: [number, number], j: number) => {
          results[base].gains[j] = Math.min(results[base].gains[j], a)
          return b / a
        })
        results[i] = { chain: structuredClone(other), print: data.result, gains }
        if (jobs.size) return
        takes = results
        for (const [index, t] of takes.entries())
          if (index !== base) t.gains = t.gains.map((r, j) => r * results[base].gains[j])
        player.change(view(print))
        pair()
      }
      w.postMessage({ id: i, chain: other, matchWith: out, matchSide: print.side, ranges })
    }
  }
  function swapTake(i: number) {
    const take = takes[i]
    if (!take || i === selected) return
    selected = i
    if (book) book = { ...book, selected: i as 0 | 1 }
    chain = take.chain
    print = take.print
    player.change(view(print))
    cached = persist()
    paint()
  }
  const status = (msg: unknown) => (by('chainStatus').textContent = String(msg))
  function info() {
    const bars = chain.scenes.reduce((n, e) => n + (e.repeat * e.score.hits.length) / 4, 0)
    const size =
      bars +
      ' bars · ' +
      chain.scenes[0].score.sr / 1000 +
      ' kHz' +
      (stereoEnabled(chain) ? ' · Stereo' : ' · Mono')
    control('zip').disabled = !!zip
    if (zip) return status('Printing stems… · ' + size)
    const progress = partial
      ? 'Rendering ' + Math.floor((100 * buffered) / partial.out.length) + '% · '
      : job || timer
        ? 'Rendering… · '
        : ''
    status(
      progress +
        (pendingWav ? 'WAV queued · ' : '') +
        size +
        (cached ? '' : ' · Cache full. Save a JSON copy.'),
    )
  }
  function draw() {
    if (!el.open) return
    const chart = print ?? partial
    wave(by<HTMLCanvasElement>('chainPlot'), chart?.out, '#93dfc5', true)
    el.querySelector('.chainMarks')!.innerHTML = chart
      ? chart.starts
          .slice(1)
          .map((start) => `<span style="left:${(100 * start) / chart.out.length}%"></span>`)
          .join('')
      : ''
  }
  function position() {
    cancelAnimationFrame(frame)
    const chart = print ?? partial
    const pos = waitAt ?? player.position
    const i = chart ? chart.starts.findLastIndex((n) => n <= pos) : (pendingCue?.row ?? -1)
    if (i !== active) {
      rows.children[active]?.classList.remove('current')
      rows.children[i]?.classList.add('current')
      active = i
    }
    by('chainNeedle').style.left = (chart ? (100 * pos) / chart.out.length : 0) + '%'
    by('chainTime').textContent = chart
      ? time(pos / chart.sr) + ' / ' + time(Math.round((1000 * chart.out.length) / chart.sr) / 1000)
      : '–:––'
    if (player.running && el.open) frame = requestAnimationFrame(position)
  }
  function transport() {
    const on = pendingPlay || player.running
    control('play').innerHTML =
      icon(on ? 'Pause' : 'Play') + (pendingPlay ? 'Cancel' : on ? 'Pause' : 'Play chain')
    position()
  }
  player.onEnd = () => {
    if (partial && job) {
      waitAt = buffered
      pendingPlay = true
    }
    transport()
  }
  function seek(at: number) {
    if (partial && at >= buffered) {
      pendingPlay = player.running || pendingPlay
      if (player.running) player.pause()
      waitAt = at
    } else {
      waitAt = undefined
      player.seek(at)
      if (pendingPlay) play()
    }
    transport()
  }
  function cue(row: number, join: boolean) {
    const p = print ?? partial
    if (!p) {
      pendingCue = { row, join }
      position()
      return
    }
    pendingCue = undefined
    full()
    const lead = Math.round((120 * p.sr) / chain.scenes[row].score.bpm)
    seek(join ? p.starts[row + 1] - lead : p.starts[row])
  }
  function play() {
    player.level(host.volume())
    player.unlock()
    const p = print ?? partial
    if (!p || waitAt !== undefined) pendingPlay = true
    else {
      pendingPlay = false
      player.play(playable(p), player.position)
    }
    transport()
  }
  function advance(p: Print) {
    if (print) showWidth()
    control('recall').disabled = false
    player.change(playable(p))
    if (pendingCue) cue(pendingCue.row, pendingCue.join)
    if (waitAt !== undefined && (!partial || waitAt < buffered)) seek(waitAt)
    draw()
    info()
    position()
    if (pendingPlay && waitAt === undefined) play()
  }
  function exportAudio() {
    if (!print) {
      pendingWav = true
      status('Preparing WAV…')
      return
    }
    pendingWav = false
    const meta = {
      title: chain.name,
      artist: 'ZAAGDAW',
      album: 'ZAAGDAW · Songs',
      track: 1,
      preset: chain.version,
    }
    const bytes = print.side
      ? encodeStereo(print.out, print.side, print.sr, meta)
      : encodeWav(print.out, print.sr, meta)
    host.download(bytes, chain.name + '.wav', 'audio/wav')
    status('Exported ' + chain.name + ' · ' + print.out.length + ' frames')
  }
  function exportStems() {
    if (zip) return
    const snapshot = chain
    const w = (zip = host.worker())
    info()
    function finish(error?: unknown) {
      w.terminate()
      zip = undefined
      info()
      if (error) status(error)
      else status('Exported ' + snapshot.name + ' · Stems ZIP')
    }
    w.onerror = (e) => finish(e.message || 'Stem export failed')
    w.onmessage = ({ data }) => {
      if (data.progress !== undefined) {
        status(data.progress < 100 ? 'Printing stems · ' + data.progress + '%' : 'Packing WAVs…')
        return
      }
      if (data.error) return finish(data.error)
      host.download(data.bytes, snapshot.name + ' - Stems.zip', 'application/zip')
      finish()
    }
    w.postMessage({ id: 1, chain: snapshot, zip: true })
  }
  function cancel() {
    clearTimeout(timer)
    timer = 0
    job?.terminate()
    cancelMatches()
    job = undefined
    pendingPlay = pendingWav = false
    partial = undefined
    buffered = 0
    waitAt = undefined
    pendingCue = undefined
    player.pause(true)
    transport()
  }
  function render() {
    if (print || job || timer || !el.open) return
    timer = window.setTimeout(() => {
      timer = 0
      const w = (job = host.worker())
      function fail(error: unknown) {
        if (job !== w) return
        cancel()
        status(error)
      }
      w.onerror = (e) => fail(e.message)
      w.onmessage = ({ data }) => {
        if (job !== w) return
        if (data.error) return fail(data.error)
        if (data.segment) {
          partial ??= { out: new Float32Array(data.total), sr: data.sr, starts: data.starts }
          if (data.width) {
            partial.side ??= new Float32Array(data.total)
            partial.side.set(data.width, buffered)
          }
          partial.out.set(data.segment, buffered)
          buffered += data.segment.length
          advance(partial)
          return
        }
        partial = undefined
        job = undefined
        w.terminate()
        const ready: Print = data.result
        print = ready
        advance(ready)
        pair()
        if (pendingWav) exportAudio()
      }
      const stream = chain.scenes.reduce((n, e) => n + e.score.hits.length * e.repeat, 0) > 128
      w.postMessage({ id: 1, chain, stream })
    }, 100)
    info()
  }
  function showWidth(row = Number(widthRow.value)) {
    row = Math.max(0, Math.min(row, chain.scenes.length - 1))
    const entry = chain.scenes[row]
    widthRow.innerHTML = opts(
      Object.fromEntries(chain.scenes.map(({ score }, i) => [i, pad(i + 1) + ' · ' + score.name])),
      row,
    )
    const { aux, levels } = entry.score
    const send = (aux.chorus || aux.harmony) && levels.aux
    const wide = stereoEnabled(chain)
    if (!wide || widthPanel.hidden) mono = false
    control('width').classList.toggle('on', !widthPanel.hidden)
    control('width').setAttribute('aria-expanded', String(!widthPanel.hidden))
    control('fold').disabled = !wide
    control('fold').classList.toggle('on', mono)
    control('fold').setAttribute('aria-pressed', String(mono))
    control('widthReset').disabled = !entry.width || !print
    widths.forEach((el, i) => {
      const val = entry.width?.[i] ?? 0
      el.value = String(val)
      el.disabled = !send || !print
      el.style.setProperty('--x', val * 100 + '%')
      el.parentElement!.querySelector('output')!.textContent = Math.round(val * 100) + '%'
    })
    by('widthInfo').textContent = !send
      ? 'No Upper FX send on this scene. Edit → Drive → Upper FX to add chorus or harmony.'
      : !print
        ? 'Width controls become available when the full chain has rendered.'
        : mono
          ? 'Monitoring the mono sum. The WAV and stems keep the written width.'
          : 'Width moves across this row including repeats. Only the Upper FX return spreads. Cue plays from the row start.'
  }
  function setWidth(width: Width) {
    if (!print) return
    const row = Number(widthRow.value),
      prev = chain.scenes[row]
    const entry = { ...prev }
    if (width[0] || width[1]) entry.width = width
    else delete entry.width
    const scenes = chain.scenes.slice()
    scenes[row] = entry
    const next = { ...chain, scenes },
      nextBook = updateBook(next)
    const target = editing === prev ? entry : editing
    if (!print.field) return commit(next, target, false, nextBook)
    // Reuse the final side signal. No synth job or transport restart for
    // a width edit. Undo follows the same history as scene moves.
    history.push({ chain, editing, book })
    if (history.length > 20) history.shift()
    chain = next
    book = nextBook
    editing = target
    resetPair()
    print = { ...print, side: widthPreview(next, print) }
    mono = false
    cached = persist()
    player.change(view(print))
    const scroll = rows.scrollTop
    paint()
    rows.scrollTop = scroll
  }
  function paint() {
    showWidth()
    control('riptide12').classList.toggle('on', chain.name === 'Riptide 0.12.1')
    control('backwash12').classList.toggle('on', chain.name === 'Backwash 0.12.1')
    control('backwash').classList.toggle('on', chain.name === 'Backwash')
    control('riptide').classList.toggle('on', chain.name === 'Riptide')
    control('frontPair').classList.toggle('on', chain.name === 'Breakwater 0.10')
    control('breakwater').classList.toggle('on', chain.name === 'Breakwater')
    pair()
    name.value = chain.name
    control('crosscurrent').classList.toggle('on', chain.name === 'Crosscurrent')
    control('undertongue').classList.toggle(
      'on',
      reprise.some((c) => c.name === chain.name),
    )
    sets.forEach((set, i) =>
      control('song' + i).classList.toggle(
        'on',
        set.some((c) => c.name === chain.name),
      ),
    )
    control('undo').disabled = !history.length
    const focus = chain.scenes.findIndex((e) => e === editing)
    const repeats = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [i + 1, '× ' + (i + 1)]))
    active = -1
    let elapsedFrames = 0
    rows.innerHTML = chain.scenes
      .map(({ score, repeat, transition }, i) => {
        const seconds = elapsedFrames / score.sr
        const stamp = time(Math.round(seconds * 100) / 100) + '.' + pad(Math.round(seconds * 100) % 100)
        elapsedFrames += Math.round((score.hits.length * 60 * score.sr) / score.bpm) * repeat
        const last = i === chain.scenes.length - 1
        const end = score.hits.at(-1)!
        const carry = end.action === 'drag'
        const transitions: Record<string, string> = { cut: 'Cut' }
        if (carry || transition === 'carry') transitions.carry = carry ? 'Carry' : 'No drag'
        if (!carry && !end.locked) transitions.drag = 'Drag + carry'
        return `<div class="chainRow" data-slot="${i}">
       ${button('cue', 'Go to scene ' + (i + 1), undefined, pad(i + 1), 'chainIndex')}
       <button class="chainTitle" data-arr="cue" title="Cue ${esc(score.name)} at ${stamp}"><strong>${esc(score.name)}</strong>
       <small>${chain.scenes.length > 6 ? stamp + ' · ' : ''}${score.hits.length / 4} BAR${score.hits.length > 4 ? 'S' : ''} · ${score.bpm} BPM${carry ? ' · DRAG' : ''}${focus === i ? ' · EDITING' : ''}</small></button>
       <select class="repeat" aria-label="Repeats for scene ${i + 1}">${opts(repeats, repeat)}</select>
       <select class="transition" aria-label="Transition after scene ${i + 1}" title="${last ? 'Last scene releases at the end' : carry ? 'Carry overlaps the next downbeat' : end.locked ? 'Unpin the last hit before changing its action' : 'Drag + carry sets the last hit to a full Drag tail'}">${opts(transitions, transition)}</select>
       <div class="chainActions">
        ${button('join', 'Listen across this transition', 'Headphones', 'Join', '', last)}
        ${button('edit', 'Edit scene ' + (i + 1), undefined, 'Edit')}
        ${button('copy', 'Duplicate scene', 'Copy')}
        ${button('up', 'Move up', undefined, '↑', '', i === 0)}
        ${button('down', 'Move down', undefined, '↓', '', last)}
        ${button('remove', 'Remove scene', 'Trash2', '', '', chain.scenes.length === 1)}
       </div></div>`
      })
      .join('')
    el.querySelector('.chainAdd')!.innerHTML = `
    ${button('stress', 'Load the editable patch showcase', 'Activity', 'Pressure Test')}
    ${button('add', 'Add current editor score', 'Plus', 'Add current scene')}
    <select id="chainDemo" aria-label="Add a demo scene"><option value="">Add demo…</option>${opts(demoNames, '')}</select>
    ${focus < 0 ? '' : button('update', 'Replace with the editor score', 'Check', 'Update scene ' + (focus + 1), 'accent')}`
    draw()
    transport()
    info()
  }
  // Retain entry identity across moves, so an editor update follows the right row.
  function commit(next: Chain, target?: Entry, undo = false, pair?: Takebook) {
    validateChain(next)
    if (chain && !undo) {
      history.push({ chain, editing, book })
      if (history.length > 20) history.shift()
    }
    cancel()
    resetPair()
    print = undefined
    chain = next
    mono = false
    book = pair
    editing = target
    cached = persist()
    paint()
    render()
  }
  function load(next: Chain | Takebook) {
    if (next?.version === 'zaagdaw/takes-1') {
      const pair = validateTakebook(next)
      return commit(pair.selected ? pair.b : pair.a, undefined, false, pair)
    }
    commit(next)
  }
  function open(next?: Chain | Takebook) {
    host.stop()
    if (!el.open) el.showModal()
    if (!chain) {
      const saved = host.recover()
      try {
        if (saved?.version === 'zaagdaw/takes-1') {
          book = validateTakebook(saved)
          chain = book.selected ? book.b : book.a
        } else chain = saved ? validateChain(saved) : initial()
      } catch {
        chain = initial()
      }
      if (!next) cached = persist()
    }
    if (next) return load(next)
    paint()
    render()
  }
  function change(scenes: Entry[], target = editing) {
    const next = { ...chain, scenes }
    commit(next, book ? undefined : scenes.find((e) => e === target), false, updateBook(next))
  }
  function add(score: Score) {
    change([...chain.scenes, make(score)])
    rows.scrollTop = rows.scrollHeight
  }
  function row(t: Element) {
    return Number(t.closest<HTMLElement>('[data-slot]')?.dataset.slot)
  }
  function action(op: string, i: number) {
    const scenes = chain.scenes.slice(),
      entry = scenes[i]
    switch (op) {
      case 'mark':
        if (book) {
          book = { ...book, beat: beatAt(chain, waitAt ?? player.position) }
          cached = persist()
          bookView()
          info()
        }
        break
      case 'recall':
        if (book) {
          full()
          seek(frameAtBeat(chain, book.beat))
        }
        break
      case 'notes':
        by('pairNotes').hidden = !by('pairNotes').hidden
        bookView()
        if (!by('pairNotes').hidden) reason.focus()
        break
      case 'savePair':
        if (book)
          host.download(JSON.stringify(book, null, 2) + '\n', chain.name + '.takes.json', 'application/json')
        break
      case 'finishPair':
        if (book) commit(chain, editing)
        break
      case 'takeA':
      case 'takeB':
      case 'takeC':
        swapTake(['takeA', 'takeB', 'takeC'].indexOf(op))
        break
      case 'close':
        el.close()
        break
      case 'play':
        if (player.running || pendingPlay) {
          pendingPlay = false
          player.pause()
          transport()
        } else {
          render()
          play()
        }
        break
      case 'stop':
        pendingPlay = false
        pendingCue = undefined
        waitAt = undefined
        player.pause(true)
        transport()
        break
      case 'wav':
        render()
        exportAudio()
        break
      case 'zip':
        exportStems()
        break
      case 'open':
        by('chainFile').click()
        break
      case 'save':
        host.download(JSON.stringify(chain, null, 2) + '\n', chain.name + '.chain.json', 'application/json')
        break
      case 'width':
        widthPanel.hidden = !widthPanel.hidden
        showWidth(active >= 0 ? active : 0)
        if (print || partial) player.change(playable((print ?? partial)!))
        break
      case 'widthReset':
        setWidth([0, 0])
        break
      case 'widthCue':
        cue(Number(widthRow.value), false)
        if (!player.running) play()
        break
      case 'fold':
        mono = !mono
        showWidth()
        if (print || partial) player.change(playable((print ?? partial)!))
        break
      case 'riptide12':
        return load(reworkPair('Riptide', true))
      case 'backwash12':
        return load(reworkPair('Backwash', true))
      case 'backwash':
        commit(backwash())
        break
      case 'riptide':
        commit(riptide())
        break
      case 'frontPair':
        load(frontPair())
        break
      case 'breakwater':
        commit(breakwater())
        break
      case 'crosscurrent':
        commit(crosscurrent())
        break
      case 'undertongue':
        if (!book && takes.length && reprise.some((c) => c.name === chain.name)) swapTake(1)
        else if (
          book ||
          editing ||
          !(timer || job || print) ||
          JSON.stringify(chain) !== JSON.stringify(reprise[1])
        )
          commit(structuredClone(reprise[1]))
        break
      case 'stress':
        commit(stressDemo())
        break
      case 'new':
        commit(initial())
        break
      case 'undo': {
        const prev = history.pop()
        if (prev) commit(prev.chain, prev.editing, true, prev.book)
        break
      }
      case 'add':
        add(host.current())
        break
      case 'edit':
        // The comparison bar is unavailable while a scene is checked out.
        // Drop the excerpt loop and monitor trim along with it.
        player.pause(true)
        resetPair()
        if (print) player.change(view(print))
        editing = entry
        el.close()
        host.edit(structuredClone(entry.score), i)
        break
      case 'update': {
        const slot = scenes.findIndex((e) => e === editing)
        if (slot < 0) return
        scenes[slot] = { ...scenes[slot], score: structuredClone(host.current()) }
        change(scenes, scenes[slot])
        break
      }
      case 'cue':
      case 'join':
        if (!widthPanel.hidden) showWidth(i)
        cue(i, op === 'join')
        if (op === 'join' && !player.running) play()
        break
      case 'remove':
        scenes.splice(i, 1)
        change(scenes)
        break
      case 'copy':
        scenes.splice(i + 1, 0, structuredClone(entry))
        change(scenes)
        break
      case 'up':
      case 'down': {
        const j = i + (op === 'up' ? -1 : 1)
        if (!scenes[j]) return
        scenes.splice(i, 1)
        scenes.splice(j, 0, entry)
        change(scenes)
        rows.children[j].scrollIntoView({ block: 'nearest' })
        break
      }
      default:
        if (op.startsWith('song')) commit(structuredClone(bank[Number(op.slice(4))]))
    }
  }
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement
    const op = t.closest<HTMLElement>('[data-arr]')?.dataset.arr
    try {
      if (op) action(op, row(t))
      else if (t.closest('.chainWave') && (print || partial)) {
        full()
        const box = by('chainPlot').getBoundingClientRect()
        const f = Math.max(0, Math.min(0.999999, (e.clientX - box.left) / box.width))
        seek(Math.floor(f * (print ?? partial)!.out.length))
        position()
      }
    } catch (err) {
      status(err)
    }
  })
  el.addEventListener('input', (e) => {
    if (!book || (e.target !== reason && e.target !== objection)) return
    book = { ...book, reason: reason.value, objection: objection.value }
    cached = persist()
    info()
  })
  el.addEventListener('change', async (e) => {
    const t = e.target as HTMLInputElement
    try {
      if (t.id === 'widthRow') return showWidth()
      if (widths.includes(t)) return setWidth([+widths[0].value, +widths[1].value])
      if (t.id === 'makePair' && menu.value) {
        const mode = menu.value
        menu.value = ''
        const fork = compare(chain, mode)
        return commit(fork.b, undefined, false, fork)
      }
      if (t.id === 'favouriteTake' && book) {
        book = { ...book, favourite: t.value === '' ? null : t.value === '0' ? 0 : 1 }
        cached = persist()
        info()
        return
      }
      if (t.id === 'pairRange') return selectRange(Number(t.value))
      if (t === name) {
        const title = t.value.trim()
        name.value = title || chain.name
        if (title && title !== chain.name) {
          history.push({ chain, editing, book })
          if (history.length > 20) history.shift()
          control('undo').disabled = false
          chain = { ...chain, name: title }
          book = updateBook(chain)
          resetPair()
          pair()
          if (print) player.change(view(print))
          cached = persist()
          info()
        }
      } else if (t.id === 'chainDemo' && t.value) add({ ...demo(t.value), sr: chain.scenes[0].score.sr })
      else if (t.id === 'chainFile') {
        const file = t.files?.[0]
        if (!file) return
        t.value = ''
        if (file.size > 64e6) throw Error('Choose a project under 64 MB')
        load(JSON.parse(await file.text()))
      } else if (t.matches('.repeat,.transition')) {
        const i = row(t)
        const scenes = chain.scenes.slice()
        const prev = scenes[i],
          next = { ...prev }
        if (t.matches('.repeat')) next.repeat = Number(t.value)
        else if (t.value === 'drag') {
          next.score = structuredClone(prev.score)
          Object.assign(next.score.hits.at(-1)!, { action: 'drag', tail: 1 })
          next.score.revision++
          next.transition = 'carry'
        } else next.transition = t.value as Entry['transition']
        scenes[i] = next
        change(scenes, editing === prev ? next : editing)
        if (next.transition === 'carry' && next.score.hits.at(-1)?.action !== 'drag') {
          status('For an audible carry, edit the last hit and choose Drag tail.')
        }
      }
    } catch (err) {
      paint()
      status(err)
    }
  })
  el.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !(e.target as HTMLElement).matches('input,select')) {
      e.preventDefault()
      if (!e.repeat) action('play', -1)
    }
  })
  el.addEventListener('close', cancel)
  window.addEventListener('resize', draw)
  return { open, el }
}
