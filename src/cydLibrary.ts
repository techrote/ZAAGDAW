import { catalog, indexOfLayer, isPatch, parseBank, type CydDeck, type CydPatch } from './cydScenes.ts'
import { presets, type mountCydPalette } from './cydPalette.ts'

import afterglow from '../examples/Afterglow.fx.json' with { type: 'json' }

const storage = 'zaagdaw:cyd:bank:1'
const banks = ['All', 'Fields', 'Prism', 'Worlds']
const ramps = Object.values(presets)
const recipe = (i: number): CydPatch => ({
  a: [...catalog[i].layer],
  b: [...catalog[(i + 72) % 108].layer],
  mix: 0,
  colors: [...ramps[catalog[i].palette]],
})
const thumbnail = (i: number) =>
  '<i style="background-position:' + ((i % 9) * 100) / 8 + '% ' + (Math.floor(i / 9) * 100) / 11 + '%"></i>'
const label = (p: CydPatch) =>
  catalog[indexOfLayer(p.a)].name + (p.mix ? ' + ' + catalog[indexOfLayer(p.b)].name : '')
const format = 'zaagdaw-cyd-bank-1'
type Stored = (CydPatch | null)[]

export function mountCydLibrary(el: HTMLElement, display: ReturnType<typeof mountCydPalette>): CydDeck {
  el.innerHTML = `<div class="fx-heading"><h2>FX library</h2><span id="fxSignal">USB · R3</span></div>
    <div class="fx-filters">${banks.map((name, i) => '<button data-fx-group="' + i + '">' + name + '</button>').join('')}</div>
    <div class="fx-find"><input id="fxFind" type="search" aria-label="Search effects" placeholder="Search effects or source ID"><span id="fxCount"></span></div>
    <div id="fxGrid" aria-label="Preset gallery">
    ${catalog.map((p, i) => '<button data-fx-card="' + i + '" title="' + p.name + ' · ' + p.source + ' ' + p.layer[1] + '">' + thumbnail(i) + '<span>' + p.name + '</span></button>').join('')}
    </div>
    <div class="fx-edit">
      <div class="fx-heading"><button id="fxA">A</button><button id="fxB">B</button><strong id="fxName"></strong><button id="fxLock" aria-pressed="false" title="Keep this gradient when choosing layer A">Keep colors</button><button id="fxExit">Pad FX</button></div>
      ${['Speed', 'Scale', 'Bend', 'Mix'].map((name, i) => '<label>' + name + '<input id="fx' + name + '" type="range" min="' + (i < 2 ? 1 : 0) + '" max="' + (i === 0 ? 200 : 100) + '" aria-label="' + name + '"><output id="fx' + name + 'Value"></output></label>').join('')}
    </div>
    <div class="fx-heading"><strong>Pad slots</strong><button id="fxDemo" title="Load eight Afterglow blends">Afterglow</button><button id="fxStore">Store</button><button id="fxSave">Export</button><button id="fxLoad">Import</button></div>
    <div id="fxSlots">${Array.from({ length: 8 }, (_, i) => '<button data-fx-slot="' + (i + 1) + '"></button>').join('')}</div>
    <p id="fxHint" role="status"></p>`
  const get = <T extends HTMLElement = HTMLElement>(id: string) => el.querySelector<T>('#fx' + id)!
  const buttons = (key: string) => Array.from(el.querySelectorAll<HTMLButtonElement>('[data-fx-' + key + ']'))
  const cards = buttons('card'),
    groups = buttons('group'),
    slots = buttons('slot'),
    search = get<HTMLInputElement>('Find')
  const hint = get('Hint'),
    signal = get('Signal')
  const legend = 'Click to audition. Pick an empty slot to save, or Store to replace.'
  let draft = recipe(0),
    saved: Stored = Array(8).fill(null)
  let undo: Stored | undefined,
    lock = false
  let slot = 9,
    layer: 'a' | 'b' = 'a',
    armed = false,
    group = 0,
    suppress = false
  try {
    const text = localStorage.getItem(storage)
    if (text) {
      const stored = JSON.parse(text)
      saved = parseBank(text)
      if (isPatch(stored.draft)) draft = stored.draft
      if (Number.isInteger(stored.slot) && stored.slot >= 1 && stored.slot <= 8 && saved[stored.slot - 1])
        slot = stored.slot
    }
  } catch {
    /* The library is usable with file storage disabled. */
  }
  function persist() {
    try {
      localStorage.setItem(storage, JSON.stringify({ format, slots: saved, draft, slot }))
    } catch {
      hint.textContent = 'Browser storage unavailable. Export the bank to keep it.'
    }
  }
  function filter() {
    let n = 0
    const word = search.value.toLowerCase().trim()
    groups.forEach((b, i) => b.setAttribute('aria-pressed', String(group === i)))
    cards.forEach((b, i) => {
      const c = catalog[i]
      b.hidden =
        !!(group && group !== c.section + 1) ||
        ![c.name, c.source, c.family].join(' ').toLowerCase().includes(word)
      if (!b.hidden) n++
    })
    get('Count').textContent = String(n)
    get('Grid').scrollTop = 0
  }
  search.onkeydown = (e) => e.stopPropagation()
  groups.forEach(
    (b, i) =>
      (b.onclick = () => {
        group = i
        filter()
      }),
  )
  search.oninput = filter
  const controls = ['Speed', 'Scale', 'Bend', 'Mix'].map((name) => ({
    input: get<HTMLInputElement>(name),
    output: get(name + 'Value'),
  }))
  function settings() {
    const index = indexOfLayer(draft[layer])
    const item = catalog[index]
    get('Name').textContent = item.name
    get('Name').title = item.family + ' · ' + item.source + ' ' + item.layer[1]
    get('A').title = catalog[indexOfLayer(draft.a)].name
    get('B').title = catalog[indexOfLayer(draft.b)].name
    for (const id of ['a', 'b']) get(id.toUpperCase()).setAttribute('aria-pressed', String(id === layer))
    get('Exit').textContent = display.library() ? 'Pad FX' : 'Play FX'
    get('Exit').title = display.library() ? 'Return to the original Follow pad effects' : 'Audition this patch'
    controls.forEach(({ input, output }, i) => {
      const val = i === 3 ? draft.mix : draft[layer][i + 2]
      input.value = String(val)
      output.textContent = val + '%'
    })
    for (const card of el.querySelectorAll('[data-fx-card][aria-pressed=true]'))
      card.setAttribute('aria-pressed', 'false')
    if (display.library()) cards[index].setAttribute('aria-pressed', 'true')
    slots.forEach((button, i) =>
      button.setAttribute('aria-pressed', String(display.library() && slot === i + 1)),
    )
    get('Store').setAttribute('aria-pressed', String(armed))
    get('Demo').textContent = undo ? 'Undo bank' : 'Afterglow'
    get('Demo').title = undo ? 'Restore the previous bank' : 'Load eight Afterglow blends'
  }
  function drawSlots() {
    slots.forEach((b, i) => {
      const patch = saved[i]
      b.innerHTML = (patch ? thumbnail(indexOfLayer(patch.a)) : '<i></i>') + '<span>' + (i + 1) + '</span>'
      b.title = b.ariaLabel = 'Slot ' + (i + 1) + ' · ' + (patch ? label(patch) : 'Empty')
    })
  }
  function activate(n = 9) {
    slot = n
    armed = false
    suppress = true
    display.useScene(draft.colors)
    suppress = false
    hint.textContent = legend
    settings()
    persist()
  }
  display.onChange(() => {
    if (suppress) return
    if (display.library()) {
      const colors = display.read().colors
      const next = colors.length ? colors : ramps[catalog[indexOfLayer(draft.a)].palette]
      if (String(next) !== String(draft.colors)) {
        draft.colors = [...next]
        slot = 9
      }
    }
    settings()
    persist()
  })
  cards.forEach(
    (b, i) =>
      (b.onclick = () => {
        if (layer === 'a') {
          const next = recipe(i)
          draft.a = next.a
          if (!lock) draft.colors = next.colors
          if (!draft.mix) draft.b = next.b
          if (draft.mix === 100) draft.mix = 60
        } else {
          draft.b = [...catalog[i].layer]
          if (!draft.mix) draft.mix = 40
        }
        activate()
      }),
  )
  get('Lock').onclick = () => {
    lock = !lock
    get('Lock').setAttribute('aria-pressed', String(lock))
  }
  get('A').onclick = () => {
    layer = 'a'
    settings()
  }
  get('B').onclick = () => {
    layer = 'b'
    settings()
    hint.textContent = 'Choose a second look above. Mix blends the two layers.'
  }
  get('Exit').onclick = () => (display.library() ? display.leaveScene() : activate(slot))
  controls.forEach(
    ({ input }, i) =>
      (input.oninput = () => {
        if (i === 3) draft.mix = Number(input.value)
        else draft[layer][i + 2] = Number(input.value)
        slot = 9
        if (!display.library()) activate()
        else {
          settings()
          persist()
        }
      }),
  )
  get('Store').onclick = () => {
    armed = !armed
    settings()
    hint.textContent = armed ? 'Choose a slot to store this look. Occupied slots will be replaced.' : legend
  }
  slots.forEach(
    (b, i) =>
      (b.onclick = (e) => {
        const p = saved[i]
        if (!p || armed || e.shiftKey) {
          undo = undefined
          saved[i] = structuredClone(draft)
          drawSlots()
        } else draft = structuredClone(p)
        layer = 'a'
        activate(i + 1)
      }),
  )
  get('Save').onclick = () => {
    const data = JSON.stringify({ format, slots: saved }, null, 2)
    const a = document.createElement('a')
    a.download = 'ZAAGDAW CYD.fx.json'
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  function loadBank(next: Stored, remember = true) {
    undo = remember ? saved : undefined
    saved = next
    drawSlots()
    const i = saved.findIndex(Boolean)
    layer = 'a'
    if (i >= 0) {
      draft = structuredClone(saved[i]!)
      activate(i + 1)
    } else {
      slot = 9
      settings()
      persist()
    }
    hint.textContent =
      saved.filter(Boolean).length + ' of 8 slots occupied. Click a numbered slot to recall it.'
  }
  get('Demo').onclick = () => (undo ? loadBank(undo, false) : loadBank(parseBank(JSON.stringify(afterglow))))
  get('Load').onclick = () => {
    const picker = document.createElement('input')
    picker.type = 'file'
    picker.accept = '.json'
    picker.onchange = async () => {
      const file = picker.files?.[0]
      if (!file) return
      try {
        if (file.size > 65536) throw Error()
        loadBank(parseBank(await file.text()))
      } catch {
        hint.textContent = 'Could not read that bank. Choose a ZAAGDAW CYD .fx.json file.'
      }
    }
    picker.click()
  }
  filter()
  drawSlots()
  settings()
  hint.textContent = legend
  return {
    read: () => ({ active: display.library() ? slot : 0, slots: [null, ...saved, draft] }),
    status(state, active, count) {
      signal.textContent =
        state === 'ready'
          ? (active === 9 ? 'Audition' : active ? 'Slot ' + active : 'Pad FX') + ' · ' + count + '/8 loaded'
          : state === 'loading'
            ? 'Sending…'
            : state === 'rejected'
              ? 'USB load failed'
              : state === 'unsupported'
                ? 'Preview only · R3 required'
                : 'USB · R3'
    },
  }
}
