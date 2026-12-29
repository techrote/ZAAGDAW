import { actions, create, curveFor, hit, validate, type Action, type Hit, type Score } from './score.ts'
import { esc, icon, pad, t } from './design.ts'
import { names } from './parameters.ts'
import type { InkKey } from './lanes.ts'
import { beatLabels } from './trackGrid.ts'
import { editBlock } from './arrangement.ts'

type Stamp = { name: string; beat: Hit }
type Mode = 'beat' | 'motion'
type Host = {
  score: () => Score
  index: () => number
  edit: (fn: (s: Score) => void) => void
  refresh: () => void
  tell: (msg: string) => void
  choose: (i: number) => void
  openLane?: (key: InkKey) => void
}
const format = 'zaagdaw/palette-1'
const mime = 'application/x-zaagdaw-stamp'
const capacity = 128
const fileLimit = 4 * 1024 * 1024
const nameLimit = 32

// Full stamps are beat settings. No patch, arrangement, lock, location or
// sample audio leaves the scene. A null contour still follows its source.
export function captureStamp(s: Score, i: number, name: string): Stamp {
  const h = s.hits[i]
  if (h.source === 'sample') throw Error('Save a synth beat. Samples belong to their project.')
  return {
    name: (name.trim() || actions[h.action] + ' ' + pad(i + 1)).slice(0, nameLimit),
    beat: { ...structuredClone(h), id: 'h0', locked: false },
  }
}

function hasMotion(h: Hit) {
  return !!(h.gesture || h.curve || Object.keys(h.lanes ?? {}).length)
}

export function placeStamp(s: Score, i: number, stamp: Stamp, mode: Mode) {
  const target = s.hits[i]
  if (!target || target.locked) throw Error('Unlock the destination beat first')
  const src = structuredClone(stamp.beat)
  if (src.source === 'sample') throw Error('Samples belong to their project')
  if (mode === 'beat') {
    s.hits[i] = { ...src, id: target.id, locked: false }
    return
  }
  if (!hasMotion(src)) throw Error('This beat has no local curves. Choose Beat to copy the full step.')
  if (target.source === 'sample' || target.action === 'rest')
    throw Error('Choose a sounding synth beat or Hold for motion')
  if (src.curve) {
    target.curve = src.curve
    if (target.lanes) delete target.lanes.contour
  }
  // A pasted four-point gesture takes priority over previous drawings
  // of those same parameters. Keep any unrelated lanes and timing.
  if (src.gesture) {
    const pitch = src.gesture.pitch ?? target.gesture?.pitch
    target.gesture = src.gesture
    if (target.lanes) for (const key of Object.keys(src.gesture) as InkKey[]) delete target.lanes[key]
    if (pitch) target.gesture.pitch = pitch
  }
  if (src.lanes) target.lanes = { ...target.lanes, ...src.lanes }
  if (target.lanes && !Object.keys(target.lanes).length) delete target.lanes
}

export function readPalette(text: string): Stamp[] {
  if (text.length > fileLimit) throw Error('Palette file too large')
  const data = JSON.parse(text)
  if (data?.version !== format || !Array.isArray(data.stamps) || data.stamps.length > capacity)
    throw Error('Choose a ZAAGDAW palette file')
  // Validate each entry with the same bounded schema as a score.
  const scratch = create(5)
  return data.stamps.map((item: Stamp) => {
    if (typeof item?.name !== 'string' || !item.name.trim() || item.name.length > nameLimit || !item.beat)
      throw Error('Invalid palette entry')
    scratch.hits[0] = item.beat
    validate(scratch)
    return captureStamp(scratch, 0, item.name)
  })
}

const shapes: [string, InkKey, number[]][] = [
  ['Lift', 'resonance', [0.18, 0.22, 0.36, 0.68, 0.93]],
  ['Dip', 'resonance', [0.74, 0.48, 0.16, 0.34, 0.8]],
  ['Rip', 'grit', [0.34, 0.51, 0.89, 0.93, 0.73, 0.42]],
  ['Flutter', 'articulation', [0.04, 0.1, 0.62, 0.88, 0.45, 0.12]],
  ['Bend', 'pitch', [0.5, 0.5, 0.7, 0.78, 0.54, 0.5]],
  ['Scoop', 'pitch', [0.5, 0.33, 0.29, 0.46, 0.51, 0.5]],
  ['Surge', 'drive', [0.2, 0.34, 0.82, 0.55, 0.43]],
  ['Crease', 'fold', [0.06, 0.08, 0.4, 0.12, 0.06]],
  ['Tilt', 'bias', [0.5, 0.32, 0.71, 0.5]],
  ['Dry tail', 'mix', [1, 1, 0.84, 0.34, 0.15, 0]],
  ['Cut', 'upper', [1, 1, 0.21, 0.08, 0.03, 0]],
  ['Swell', 'body', [0.25, 0.43, 0.96, 1]],
  ['Bark', 'contour', [0.25, 0.97, 0.62, 0.31, 0.25, 0.2]],
  ['Answer', 'contour', [0.26, 0.78, 0.24, 0.36, 0.92, 0.82, 0.32]],
]
// Overlay only the named layers. A combination never replaces the destination
// rhythm, source, body level or any unrelated drawings.
function stack(name: string, curves: Partial<Record<InkKey, number[]>>): Stamp {
  const lanes = Object.fromEntries(Object.entries(curves).map(([k, points]) => [k, { points, fade: 9 }]))
  return { name, beat: { ...hit(0), lanes } }
}
const combinations = [
  stack('Zaag arc', {
    tilt: [0.45, 0.78, 0.6, 0.52, 0.69, 0.9, 0.63, 0.42],
    split: [0.3, 0.45, 0.78, 0.62, 0.39, 0.31, 0.45, 0.62],
    pitch: [0.5, 0.51, 0.49, 0.48, 0.55, 0.61, 0.57, 0.5],
  }),
  stack('Krach roll', {
    flutter: [0.18, 0.32, 0.42, 0.57, 0.86, 0.93, 0.43],
    rate: [0.1, 0.12, 0.23, 0.35, 0.5, 0.81, 0.28],
    grain: [0.63, 0.41, 0.5, 0.7, 0.59, 0.93, 0.58],
  }),
  stack('Piep curl', {
    whistle: [0, 0, 0, 0.036, 0.16, 0.3, 0.12, 0.06, 0],
    resonance: [0.46, 0.47, 0.56, 0.71, 0.52, 0.44],
    air: [0.5, 0.49, 0.38, 0.31, 0.39, 0.46],
  }),
  stack('Split tail', {
    chorus: [0, 0, 0.07, 0.34, 0.63, 0.48, 0.18],
    harmoniser: [0, 0, 0, 0.02, 0.26, 0.43, 0.3],
    grit: [0.65, 0.71, 0.52, 0.35, 0.28, 0.39, 0.51],
  }),
]
const templates: Record<Mode, Stamp[]> = {
  beat: (
    [
      'plain',
      'turn',
      'open',
      'close',
      'hold',
      'rest',
      'cut',
      'double',
      'upper',
      'flutter',
      'reply',
      'hollow',
      'drag',
      'front',
    ] as Action[]
  ).map((action) => ({
    name: beatLabels[action],
    beat: hit(0, action),
  })),
  motion: [
    ...shapes.map(([name, key, points]) => ({
      name,
      beat: { ...hit(0), lanes: { [key]: { points, fade: 8 } } },
    })),
    ...combinations,
  ],
}
let saved: Stamp[] = []
let draft = ''
let removed: { index: number; stamp: Stamp } | undefined

function preview(s: Score, h: Hit) {
  const lane = Object.values(h.lanes ?? {})[0]
  const points =
    lane?.points ?? h.gesture?.pitch?.map((x) => 0.5 + x / 14) ?? h.gesture?.resonance ?? curveFor(s.voice, h)
  const shape = points
    .map(
      (p, j) =>
        (j ? 'L' : 'M') + (1 + (34 * j) / (points.length - 1)).toFixed(1) + ' ' + (14 - p * 12).toFixed(1),
    )
    .join(' ')
  const symbol: Partial<Record<Action, string>> = {
    rest: 'M4 8H9M15 8H21M27 8H32',
    hold: 'M1 12H28M24 8L30 12 24 16',
    cut: 'M1 3H15V14H35',
    upper: 'M1 14L5 3 11 14 16 3 22 14 27 3 34 14',
    front: 'M1 14V4H4V14H16V4H19V14H31V4H34V14',
    double: 'M1 14V2L14 14H18V2L33 14',
    flutter: 'M1 12L6 3 10 12 14 3 18 12 22 3 26 12 30 3 35 12',
    hollow: 'M1 3L13 13H24L35 3',
    drag: 'M1 3H21L35 11',
    reply: 'M1 14H8L14 3 18 8 26 14',
  }
  const path = hasMotion(h) ? shape : (symbol[h.action] ?? shape)
  return (
    '<svg width="36" height="17" viewBox="0 0 36 17" aria-hidden="true"><path d="' +
    path +
    '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/></svg>'
  )
}

function details(h: Hit) {
  const keys = (Object.keys(h.lanes ?? {}) as InkKey[]).map((key) => names[key])
  const parts = [h.curve && !h.lanes?.contour && 'opening', h.gesture && 'gesture', ...keys]
  return parts.filter(Boolean).join(' · ')
}

// A saved performance has two drop sources. Choosing a source never changes
// the meaning of any other tile, including during a drag.
function tile(s: Score, stamp: Stamp, id: string, mode: Mode) {
  const { beat: h, name } = stamp
  const savedBeat = id.startsWith('s')
  const info = [mode === 'beat' && actions[h.action], details(h)].filter(Boolean).join(' · ')
  const title = mode === 'beat' ? 'Replace beat with ' + name : 'Overlay ' + name + ' curves'
  const hint = t(title + (name === info ? '' : ' · ' + info))
  return `<button type="button" class="stamp-tile" data-palette-stamp="${id}" data-stamp-kind="${mode}" draggable="true" ${hint}>
    ${preview(s, h)}
    <span>${esc(name)}${savedBeat || mode === 'motion' ? '<small>' + esc(info) + '</small>' : ''}</span>
  </button>`
}

export function palette(s: Score, i: number): string {
  const label = pad(i + 1)
  const stock = (mode: Mode, first = 0, last = templates[mode].length) =>
    templates[mode]
      .slice(first, last)
      .map((x, j) => tile(s, x, (mode === 'beat' ? 'g' : 'm') + (j + first), mode))
      .join('')
  const mine = saved
    .map(
      (x, j) => `<div class="stamp-user">
      ${tile(s, x, 's' + j, 'beat')}
      ${
        hasMotion(x.beat)
          ? `<button type="button" class="stamp-curves" data-palette-stamp="c${j}" data-stamp-kind="motion" draggable="true"
        ${t('Only apply curves from ' + x.name + ' · ' + details(x.beat))}>${icon('Activity', 14)}Curves</button>`
          : ''
      }
      <button type="button" data-palette-delete="${j}" ${t('Remove ' + x.name)}>${icon('X', 13)}</button>
    </div>`,
    )
    .join('')
  return `<section class="stamp-palette" aria-label="Beat palette">
    <div class="stamp-top">
      <h2>${icon('Copy', 16)} Palette</h2>
      <button type="button" data-palette-op="import" ${t('Import palette JSON')}> ${icon('Upload', 15)}</button>
      <button type="button" data-palette-op="export" ${t('Export palette JSON')} ${saved.length ? '' : 'disabled'}>${icon('Download', 15)}</button>
      <input type="file" accept=".json,application/json" hidden data-palette-import>
    </div>
    <p>Drag to a slot or tap for <b>beat ${label}</b></p>
    <form data-palette-save>
      <input aria-label="Name for saved beat" autocomplete="off" maxlength="${nameLimit}" placeholder="Name beat ${label}" value="${esc(draft)}" data-palette-name>
      <button type="submit" ${t('Save beat ' + label + ' and local curves in this browser. Or drag any beat onto the palette.')}>
        ${icon('Plus', 13)} Save
      </button>
    </form>
    <div class="stamp-drop" data-stamp-drop></div>
    <div class="stamp-list">
      ${removed ? '<button type="button" data-palette-op="restore">' + icon('Undo2', 14) + ' Undo removal</button>' : ''}
      ${mine ? '<h3>Saved <span>' + saved.length + ' in browser</span></h3><div class="stamp-saved">' + mine + '</div>' : ''}
      <h3>Lead moves <span>3 lanes each</span></h3>
      <div class="stamp-grid lead-moves">${stock('motion', shapes.length)}</div>
      <h3>Beats <span>Replace step</span></h3>
      <div class="stamp-grid">${stock('beat')}</div>
      <h3>Envelopes <span>Overlay lane</span></h3>
      <div class="stamp-grid">${stock('motion', 0, shapes.length)}</div>
    </div>
  </section>`
}

export function installPalette(host: Host) {
  const tellError = (error: unknown) => host.tell(error instanceof Error ? error.message : String(error))
  const revealTop = () => {
    host.refresh()
    document.querySelector('.stamp-palette .stamp-list')?.scrollTo(0, 0)
  }
  let pressed: HTMLButtonElement | null = null,
    dragged: { stamp: Stamp; mode: Mode } | undefined,
    over: HTMLElement | undefined
  const source = (b: HTMLButtonElement) => {
    const id = b.dataset.paletteStamp!
    const mode = b.dataset.stampKind as Mode
    const bank = id[0] === 's' || id[0] === 'c' ? saved : templates[mode]
    return { stamp: bank[Number(id.slice(1))], mode }
  }
  const pack = () => JSON.stringify({ version: format, stamps: saved })
  try {
    const stored = localStorage.getItem(format)
    if (stored) saved = readPalette(stored)
  } catch {
    host.tell('Cannot read the saved palette. Export new beats to keep them.')
  }
  const persist = (next: Stamp[], message: string) => {
    if (next.length > capacity) throw Error('Palette full · Export and remove beats before adding more')
    saved = next
    try {
      localStorage.setItem(format, pack())
    } catch {
      message = 'Browser storage unavailable. Export the palette to keep changes.'
    }
    revealTop()
    host.tell(message)
  }
  const apply = ({ stamp: x, mode }: { stamp: Stamp; mode: Mode }, i: number) => {
    try {
      host.edit((s) => {
        if (mode === 'beat' && i >= s.hits.length) editBlock(s, host.index(), 'add')
        placeStamp(s, i, x, mode)
      })
      if (host.index() !== i) host.choose(i)
      if (mode === 'motion') {
        const key = (Object.keys(x.beat.lanes ?? {}) as InkKey[])[0]
        host.openLane?.(key ?? (x.beat.gesture ? 'resonance' : 'contour'))
      }
      const h = host.score().hits
      if (h[i].action === 'hold') {
        let prev = i - 1
        while (h[prev]?.action === 'hold') prev--
        if (!h[prev]?.velocity || h[prev].action === 'rest') {
          host.tell('Hold on beat ' + pad(i + 1) + ' needs a preceding note to sound')
          return
        }
      }
      host.tell(x.name + ' · ' + (mode === 'beat' ? 'Beat' : 'Motion on beat') + ' ' + pad(i + 1))
    } catch (e) {
      tellError(e)
    }
  }
  document.addEventListener('input', (event) => {
    const input = event.target as HTMLInputElement
    if (input.matches('[data-palette-name]')) draft = input.value
  })
  const save = (i: number) => {
    try {
      const entry = captureStamp(host.score(), i, draft)
      if (saved.length === capacity) throw Error('Palette full · Export and remove beats before adding more')
      draft = ''
      removed = undefined
      persist([entry, ...saved], entry.name + ' saved to Palette')
    } catch (e) {
      tellError(e)
    }
  }
  document.addEventListener('submit', (event) => {
    if (!(event.target as Element).matches('[data-palette-save]')) return
    event.preventDefault()
    save(host.index())
  })
  document.addEventListener('click', (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('.stamp-palette button')
    if (!b || b.disabled) return
    const { paletteStamp: key, paletteOp: op, paletteDelete: del } = b.dataset
    if (key) return apply(source(b), host.index())
    try {
      if (del !== undefined) {
        removed = { index: +del, stamp: saved[+del] }
        persist(
          saved.filter((_, i) => i !== +del),
          'Removed ' + removed.stamp.name,
        )
      } else if (op === 'restore' && removed) {
        const next = [...saved]
        next.splice(removed.index, 0, removed.stamp)
        removed = undefined
        persist(next, 'Beat restored')
      } else if (op === 'import') {
        document.querySelector<HTMLInputElement>('[data-palette-import]')?.click()
      } else if (op === 'export') {
        const a = document.createElement('a')
        a.download = 'ZAAGDAW.palette.json'
        a.href = URL.createObjectURL(new Blob([pack()], { type: 'application/json' }))
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 6000)
      }
    } catch (e) {
      tellError(e)
    }
  })
  document.addEventListener('change', async (event) => {
    const el = event.target as HTMLInputElement
    if (!el.matches('[data-palette-import]')) return
    const file = el.files?.[0]
    el.value = ''
    if (!file) return
    try {
      if (file.size > fileLimit) throw Error('Palette file too large')
      const entries = readPalette(await file.text())
      const existing = new Set(saved.map((x) => JSON.stringify(x)))
      const additions = entries.filter((x) => !existing.has(JSON.stringify(x)))
      if (!additions.length) return host.tell('No new beats in this palette')
      removed = undefined
      persist([...additions, ...saved], 'Added ' + additions.length + ' to Palette')
    } catch (e) {
      tellError(e)
    }
  })
  function hover(el?: HTMLElement) {
    if (over) delete over.dataset.paletteTarget
    over = el
    if (!over) return
    if (over.dataset.nextBeat != null) {
      over.dataset.paletteTarget = 'beat'
      return
    }
    const dest = host.score().hits[Number(over.dataset.event)]
    const motion = dragged?.mode === 'motion'
    const invalid = motion && (dest.action === 'rest' || dest.source === 'sample')
    over.dataset.paletteTarget = dest.locked ? 'locked' : invalid ? 'no synth' : motion ? 'curves' : 'beat'
  }
  function clear() {
    hover()
    dragged = undefined
    pressed = null
  }
  // Give regular beat drags a second destination. A drag onto the palette
  // always takes a copy, irrespective of the move mode used within the grid.
  let fromStep: number | undefined
  let bank: HTMLElement | null = null
  const endCapture = () => {
    if (bank) delete bank.dataset.capturing
    bank = null
    fromStep = undefined
  }
  document.addEventListener('dragstart', (event) => {
    endCapture()
    const cell = (event.target as Element).closest<HTMLElement>('[data-event]')
    const panel = document.querySelector<HTMLElement>('.stamp-palette')
    if (!cell || !panel || !event.dataTransfer?.types.includes('application/x-zaag-step')) return
    fromStep = Number(cell.dataset.event)
    bank = panel
    bank.dataset.capturing = 'ready'
    bank.querySelector<HTMLElement>('[data-stamp-drop]')!.textContent = 'Drop to save beat ' + pad(fromStep + 1)
  })
  document.addEventListener('dragover', (event) => {
    if (!bank || !event.dataTransfer) return
    const within = bank.contains(event.target as Node)
    bank.dataset.capturing = within ? 'over' : 'ready'
    if (within) {
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
    }
  })
  document.addEventListener('drop', (event) => {
    const i = fromStep
    const within = bank?.contains(event.target as Node)
    endCapture()
    if (within && i !== undefined) {
      event.preventDefault()
      save(i)
    }
  })
  document.addEventListener('dragend', endCapture)
  // Scrolling can move a sticky palette under a stationary cursor between
  // pressing a tile and the browser's native dragstart event.
  const tileAt = (target: EventTarget | null) =>
    target instanceof Element ? target.closest<HTMLButtonElement>('[data-palette-stamp]') : null
  document.addEventListener(
    'pointerdown',
    (event) => {
      pressed = event.button === 0 ? tileAt(event.target) : null
    },
    true,
  )
  document.addEventListener(
    'pointerup',
    () => {
      pressed = null
    },
    true,
  )
  document.addEventListener(
    'pointercancel',
    () => {
      pressed = null
    },
    true,
  )
  document.addEventListener(
    'dragstart',
    (event) => {
      const b = pressed ?? tileAt(event.target)
      clear()
      if (!b || b.disabled || !event.dataTransfer) return
      event.stopPropagation()
      if (b !== event.target) event.dataTransfer.setDragImage(b, b.offsetWidth / 2, b.offsetHeight / 2)
      dragged = source(b)
      event.dataTransfer.setData(mime, b.dataset.paletteStamp!)
      event.dataTransfer.effectAllowed = 'copy'
    },
    true,
  )
  document.addEventListener(
    'dragover',
    (event) => {
      if (!dragged || !event.dataTransfer?.types.includes(mime)) return
      const step = (event.target as Element).closest<HTMLElement>(
        dragged.mode === 'beat' ? '[data-event],[data-next-beat]' : '[data-event]',
      )
      hover(step ?? undefined)
      if (!step) return
      event.preventDefault()
      event.stopPropagation()
      const kind = step.dataset.paletteTarget
      event.dataTransfer.dropEffect = kind === 'locked' || kind === 'no synth' ? 'none' : 'copy'
    },
    true,
  )
  document.addEventListener(
    'drop',
    (event) => {
      if (!dragged || !event.dataTransfer?.types.includes(mime)) return
      event.preventDefault()
      event.stopPropagation()
      const step = (event.target as Element).closest<HTMLElement>(
        dragged.mode === 'beat' ? '[data-event],[data-next-beat]' : '[data-event]',
      )
      const x = dragged
      clear()
      if (step) apply(x, Number(step.dataset.event ?? step.dataset.nextBeat))
    },
    true,
  )
  document.addEventListener('dragend', clear, true)
}
