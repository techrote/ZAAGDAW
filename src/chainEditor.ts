import { by, esc, icon, opts, pad, wave, type Icon } from './design.ts'
import { demo, demoNames } from './catalog.ts'
import { validateChain, type Chain, type renderChain } from './chain.ts'
import { songs, priorSongs } from './songs.ts'
import { Player } from './player.ts'
import { encodeWav } from './wav.ts'
import type { Score } from './score.ts'

type Host = {
  current: () => Score
  edit: (score: Score, slot: number) => void
  stop: () => void
  volume: () => number
  worker: () => Worker
  download: (data: Uint8Array | string, name: string, type: string) => void
  recover: () => Chain | null
  save: (chain: Chain) => boolean
}
type Entry = Chain['scenes'][number]
type Print = ReturnType<typeof renderChain>

const make = (score: Score): Entry => ({ score: structuredClone(score), repeat: 1, transition: 'cut' })
function button(action: string, title: string, sym?: Icon, label = '', cls = '', disabled = false) {
  return `<button data-arr="${action}" title="${esc(title)}" aria-label="${esc(title)}" class="${cls}" ${disabled ? 'disabled' : ''}>${sym ? icon(sym) : ''}${esc(label)}</button>`
}
const time = (n: number) => Math.floor(n / 60) + ':' + pad(Math.floor(n) % 60)

export function mountChain(host: Host) {
  const bank = songs()
  const originals = priorSongs().map((c) => ({ ...c, name: c.name + ' · 0.3' }))
  const el = document.createElement('dialog')
  el.id = 'arrange'
  el.setAttribute('aria-labelledby', 'chainHeading')
  el.innerHTML = `
  <div class="chainHead">
    <h2 id="chainHeading">${icon('Waypoints', 20)} Scene chain</h2>
    <input id="chainName" aria-label="Chain name" maxlength="99" spellcheck="false">
    ${button('undo', 'Undo chain edit', 'Undo2')}
    ${button('close', 'Back to scene editor', 'X')}
  </div>
  <div class="chainTools">
    ${button('new', 'Start a new chain from the editor', 'Plus', 'New')}
    ${button('open', 'Open chain JSON', 'FolderOpen', 'Open')}
    <input hidden type="file" accept=".json" id="chainFile">
    ${button('save', 'Save chain JSON', 'Save', 'Save chain')}
    ${button('zip', 'Export aligned WAV stems, master and project up to 32 bars', 'Download', 'Stems ZIP')}
    <div class="spacer"></div><small>SONGS</small>
    ${bank.map((c, i) => button('song' + i, 'Load ' + c.name, undefined, c.name)).join('')}
  </div>
  <div class="chainDeck">
    ${button('play', 'Play or pause the chain', 'Play', 'Play chain', 'accent')}
    ${button('stop', 'Stop and rewind', 'Square')}
    <div class="chainWave" title="Click to seek">
      <canvas id="chainPlot"></canvas><div class="chainMarks"></div><i id="chainNeedle"></i>
    </div>
    <small id="chainTime"></small>
    ${button('wav', 'Export whole chain as WAV', 'Download', 'Export WAV', 'white')}
  </div>
  <div id="chainRows"></div>
  <div id="chainPair" hidden>
    <small id="pairNote"></small>
    ${button('takeA', 'Switch to the editable 0.3 take', undefined, 'A · 0.3')}
    ${button('takeB', 'Switch to the editable 0.4 take', undefined, 'B · 0.4')}
    <span class="foot">Switch without restarting. Edits and exports follow the selected take.</span>
  </div>
  <div class="chainAdd"></div>
  <p class="chainHelp">Click a name to cue a scene. Join plays from two beats before its end. Carry passes a final Drag tail to the next scene. Drag + carry rewrites the last hit. After editing, return here to update the row.</p>
  <small id="chainStatus" role="status"></small>`
  document.body.append(el)
  const rows = by('chainRows'),
    name = by<HTMLInputElement>('chainName')
  const control = (action: string) => el.querySelector<HTMLButtonElement>('[data-arr="' + action + '"]')!
  const player = new Player()
  player.loop = false
  const initial = (): Chain => ({
    version: 'zaagdaw/chain-1',
    name: (host.current().name + ' chain').slice(0, 99),
    scenes: [make(host.current())],
  })
  let chain: Chain, editing: Entry | undefined
  const history: { chain: Chain; editing?: Entry }[] = []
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
  let matching: Worker | undefined
  let alternate: { chain: Chain; print: Print; gain: number } | undefined
  let gain = 1
  const view = (p: Print) => ({ x: p.out, sr: p.sr, bpm: 120, gain, start: 0, end: p.out.length })
  // A comparison uses two independent full renders. The monitor trims
  // never enter the saved score, the meter or the exported samples.
  function pair() {
    const box = by('chainPair')
    box.hidden = true
    if (editing || !el.open) return
    const index = bank.findIndex((c, i) => c.name === chain.name || originals[i].name === chain.name)
    if (index < 0) return
    const old = originals[index].name === chain.name
    const current = old ? originals[index] : bank[index]
    if (JSON.stringify(current) !== JSON.stringify(chain)) return
    box.hidden = false
    by('pairNote').textContent = alternate ? 'LEVEL MATCHED' : 'MATCHING…'
    for (const [id, on] of [
      ['takeA', old],
      ['takeB', !old],
    ] as const) {
      const b = control(id)
      b.disabled = !alternate
      b.classList.toggle('on', on)
      b.setAttribute('aria-pressed', String(on))
    }
    if (!print || alternate || matching) return
    const other = structuredClone(old ? bank[index] : originals[index])
    const w = (matching = host.worker())
    function done() {
      w.terminate()
      matching = undefined
    }
    w.onerror = () => {
      if (matching === w) {
        done()
        box.hidden = true
        status('Comparison unavailable')
      }
    }
    w.onmessage = ({ data }) => {
      if (matching !== w || !print) return
      done()
      if (data.error) {
        box.hidden = true
        status(data.error)
        return
      }
      alternate = { chain: other, print: data.result, gain: data.gains[1] }
      gain = data.gains[0]
      if (gain !== 1) player.change(view(print))
      pair()
    }
    w.postMessage({ id: 2, chain: other, matchWith: print.out })
  }
  function resetPair() {
    matching?.terminate()
    matching = undefined
    alternate = undefined
    gain = 1
    by('chainPair').hidden = true
  }
  function swapTake(old: boolean) {
    if (!print || !alternate || old === originals.some((c) => c.name === chain.name)) return
    const previous = { chain, print, gain }
    chain = alternate.chain
    print = alternate.print
    gain = alternate.gain
    alternate = previous
    player.change(view(print))
    cached = host.save(chain)
    paint()
  }
  const status = (msg: unknown) => (by('chainStatus').textContent = String(msg))
  function info() {
    const bars = chain.scenes.reduce((n, e) => n + (e.repeat * e.score.hits.length) / 4, 0)
    const size = bars + ' bars · ' + chain.scenes[0].score.sr / 1000 + ' kHz'
    control('zip').disabled = !!zip || bars > 32
    if (zip) return status('Printing stems… · ' + size)
    status((job || timer ? 'Rendering… · ' : '') + size + (cached ? '' : ' · Cache full. Save a JSON copy.'))
  }
  function draw() {
    if (!el.open) return
    wave(by<HTMLCanvasElement>('chainPlot'), print?.out, '#93dfc5', true)
    el.querySelector('.chainMarks')!.innerHTML = print
      ? print.starts
          .slice(1)
          .map((start) => `<span style="left:${(100 * start) / print!.out.length}%"></span>`)
          .join('')
      : ''
  }
  function position() {
    cancelAnimationFrame(frame)
    const pos = player.position
    const i = print ? print.starts.findLastIndex((n) => n <= pos) : (pendingCue?.row ?? -1)
    if (i !== active) {
      rows.children[active]?.classList.remove('current')
      rows.children[i]?.classList.add('current')
      active = i
    }
    by('chainNeedle').style.left = (print ? (100 * pos) / print.out.length : 0) + '%'
    by('chainTime').textContent = print
      ? time(pos / print.sr) + ' / ' + time(print.out.length / print.sr)
      : '–:––'
    if (player.running && el.open) frame = requestAnimationFrame(position)
  }
  function transport() {
    const on = pendingPlay || player.running
    control('play').innerHTML =
      icon(on ? 'Pause' : 'Play') + (pendingPlay ? 'Cancel' : on ? 'Pause' : 'Play chain')
    position()
  }
  player.onEnd = transport
  function cue(row: number, join: boolean) {
    if (print) {
      const lead = Math.round((120 * print.sr) / chain.scenes[row].score.bpm)
      player.seek(join ? print.starts[row + 1] - lead : print.starts[row])
      pendingCue = undefined
    } else pendingCue = { row, join }
    position()
  }
  function play() {
    player.level(host.volume())
    player.unlock()
    if (!print) pendingPlay = true
    else {
      pendingPlay = false
      player.play(view(print), player.position)
    }
    transport()
  }
  function exportAudio() {
    if (!print) {
      pendingWav = true
      status('Preparing WAV…')
      return
    }
    pendingWav = false
    const bytes = encodeWav(print.out, print.sr, {
      title: chain.name,
      artist: 'ZAAGDAW',
      album: 'ZAAGDAW · Songs',
      track: 1,
      preset: chain.version,
    })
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
    matching?.terminate()
    matching = undefined
    job = undefined
    pendingPlay = pendingWav = false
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
        job = undefined
        w.terminate()
        const ready: Print = data.result
        print = ready
        player.change(view(ready))
        pair()
        if (pendingCue) cue(pendingCue.row, pendingCue.join)
        draw()
        info()
        position()
        if (pendingPlay) play()
        if (pendingWav) exportAudio()
      }
      w.postMessage({ id: 1, chain })
    }, 100)
    info()
  }
  function paint() {
    pair()
    name.value = chain.name
    control('undo').disabled = !history.length
    const focus = chain.scenes.findIndex((e) => e === editing)
    const repeats = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [i + 1, '× ' + (i + 1)]))
    active = -1
    rows.innerHTML = chain.scenes
      .map(({ score, repeat, transition }, i) => {
        const last = i === chain.scenes.length - 1
        const end = score.hits.at(-1)!
        const carry = end.action === 'drag'
        const transitions: Record<string, string> = { cut: 'Cut' }
        if (carry || transition === 'carry') transitions.carry = carry ? 'Carry' : 'No drag'
        if (!carry && !end.locked) transitions.drag = 'Drag + carry'
        return `<div class="chainRow" data-slot="${i}">
       ${button('cue', 'Go to scene ' + (i + 1), undefined, pad(i + 1), 'chainIndex')}
       <button class="chainTitle" data-arr="cue" title="Cue ${esc(score.name)}"><strong>${esc(score.name)}</strong>
       <small>${score.hits.length / 4} BAR${score.hits.length > 4 ? 'S' : ''} · ${score.bpm} BPM${carry ? ' · DRAG' : ''}${focus === i ? ' · EDITING' : ''}</small></button>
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
    ${button('add', 'Add current editor score', 'Plus', 'Add current scene')}
    <select id="chainDemo" aria-label="Add a demo scene"><option value="">Add demo…</option>${opts(demoNames, '')}</select>
    ${focus < 0 ? '' : button('update', 'Replace with the editor score', 'Check', 'Update scene ' + (focus + 1), 'accent')}`
    draw()
    transport()
    info()
  }
  // Retain entry identity across moves, so an editor update follows the right row.
  function commit(next: Chain, target?: Entry, undo = false) {
    validateChain(next)
    if (chain && !undo) {
      history.push({ chain, editing })
      if (history.length > 20) history.shift()
    }
    cancel()
    resetPair()
    print = undefined
    chain = next
    editing = target
    cached = host.save(chain)
    paint()
    render()
  }
  function open(next?: Chain) {
    if (next) validateChain(next)
    host.stop()
    if (!el.open) el.showModal()
    if (!chain) {
      const saved = host.recover()
      try {
        chain = saved ? validateChain(saved) : initial()
      } catch {
        chain = initial()
      }
      if (!next) cached = host.save(chain)
    }
    if (next) return commit(next)
    paint()
    render()
  }
  function change(scenes: Entry[], target = editing) {
    commit(
      { ...chain, scenes },
      scenes.find((e) => e === target),
    )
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
      case 'takeA':
      case 'takeB':
        swapTake(op === 'takeA')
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
      case 'new':
        commit(initial())
        break
      case 'undo': {
        const prev = history.pop()
        if (prev) commit(prev.chain, prev.editing, true)
        break
      }
      case 'add':
        add(host.current())
        break
      case 'edit':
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
      else if (t.closest('.chainWave') && print) {
        const box = by('chainPlot').getBoundingClientRect()
        const f = Math.max(0, Math.min(0.999999, (e.clientX - box.left) / box.width))
        player.seek(Math.floor(f * print.out.length))
        position()
      }
    } catch (err) {
      status(err)
    }
  })
  el.addEventListener('change', async (e) => {
    const t = e.target as HTMLInputElement
    try {
      if (t === name) {
        const title = t.value.trim()
        name.value = title || chain.name
        if (title && title !== chain.name) {
          history.push({ chain, editing })
          if (history.length > 20) history.shift()
          control('undo').disabled = false
          chain = { ...chain, name: title }
          resetPair()
          if (print) player.change(view(print))
          cached = host.save(chain)
          info()
        }
      } else if (t.id === 'chainDemo' && t.value) add({ ...demo(t.value), sr: chain.scenes[0].score.sr })
      else if (t.id === 'chainFile') {
        const file = t.files?.[0]
        if (!file) return
        t.value = ''
        if (file.size > 32e6) throw Error('Choose a chain under 32 MB')
        commit(JSON.parse(await file.text()))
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
