import { fieldScenes } from './cydFields.ts'
import { prismScenes } from './cydPrism.ts'
import { skyScenes } from './cydSky.ts'

type Preset = [name: string, speed: number, scale: number, bend: number, palette: number]
export type CydScene = { id: number; source: string; name: string; presets: [Preset, Preset, Preset] }
export type Layer = [id: number, variant: number, speed: number, scale: number, bend: number]
export type CydPatch = { a: Layer; b: Layer; mix: number; colors: string[] }
export const catalog = [fieldScenes, prismScenes, skyScenes].flatMap((group, section) =>
  group.flatMap(({ id, name: family, source, presets }) =>
    presets.map(([name, speed, scale, bend, palette], v) => ({
      family,
      source,
      name,
      palette,
      section,
      layer: [id, v, speed, scale, bend] as Layer,
    })),
  ),
)
export const indexOfLayer = ([id, v]: Layer) => (id - 1) * 3 + v

function inRange(v: unknown, low: number, high: number) {
  return typeof v === 'number' && Number.isInteger(v) && v >= low && v <= high
}
function isLayer(v: unknown): v is Layer {
  return (
    Array.isArray(v) &&
    v.length === 5 &&
    inRange(v[0], 1, 36) &&
    inRange(v[1], 0, 2) &&
    inRange(v[2], 1, 200) &&
    inRange(v[3], 1, 100) &&
    inRange(v[4], 0, 100)
  )
}
export function isPatch(v: unknown): v is CydPatch {
  if (typeof v !== 'object' || !v) return false
  const p = v as CydPatch
  return (
    isLayer(p.a) &&
    isLayer(p.b) &&
    inRange(p.mix, 0, 100) &&
    Array.isArray(p.colors) &&
    p.colors.length === 5 &&
    p.colors.every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c))
  )
}
export function parseBank(text: string) {
  const bank = JSON.parse(text)
  if (bank?.format !== 'zaagdaw-cyd-bank-1' || !Array.isArray(bank.slots) || bank.slots.length !== 8)
    throw Error('Expected an eight-slot CYD bank')
  return bank.slots.map((p: unknown) => {
    if (p === null) return null
    if (!isPatch(p)) throw Error('Invalid CYD scene')
    return { a: p.a, b: p.b, mix: p.mix, colors: p.colors }
  }) as (CydPatch | null)[]
}

// Never queue stale knob edits. Compare a fresh snapshot to the last
// acknowledged copy in each RAM slot. A scene recall is a single small packet.
export type CydDeck = {
  read(): { active: number; slots: (CydPatch | null)[] }
  status(
    state: 'ready' | 'loading' | 'offline' | 'rejected' | 'unsupported',
    active?: number,
    count?: number,
  ): void
}
export function slotSync(deck: CydDeck) {
  const keys = Array<string>(10).fill('')
  let active = -1,
    mask = 0
  let pending: { slot: number; key: string; play: boolean } | undefined
  return {
    next() {
      const state = deck.read()
      const k = state.active
      function update(slot: number, play: boolean) {
        const p = state.slots[slot]
        const key = p ? JSON.stringify(p) : ''
        if (keys[slot] === key && (!play || slot === active)) return
        pending = { slot, key, play }
        deck.status('loading')
        if (keys[slot] === key) return { slot }
        if (!p) return { slot, clear: true }
        return { slot, play, a: p.a, b: p.b, mix: p.mix, colors: p.colors }
      }
      const current = update(k, true)
      if (current) return current
      for (let i = 1; i <= 8; i++) {
        const changed = update(i, false)
        if (changed) return changed
      }
    },
    ack(data: Record<string, unknown>) {
      if (
        !pending ||
        pending.slot !== data.slot ||
        !inRange(data.active, 0, 9) ||
        !inRange(data.mask, 0, 255) ||
        (pending.play && data.active !== pending.slot)
      )
        return false
      const { slot, key } = pending
      active = Number(data.active)
      mask = Number(data.mask)
      if (slot >= 1 && slot <= 8 && Boolean(mask & (1 << (slot - 1))) !== Boolean(key)) return false
      keys[slot] = key
      pending = undefined
      deck.status('ready', active, mask.toString(2).replaceAll('0', '').length)
      return true
    },
  }
}
