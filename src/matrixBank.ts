import factory from '../examples/Matrix Lights.matrix.json' with { type: 'json' }
import { matrixFx } from './matrixFx.ts'

export type Patch = (typeof factory.slots)[number]
export function matrixBank(data: unknown = factory) {
  const invalid = () => {
    throw Error('Choose a version 1 Matrix bank with eight valid presets.')
  }
  if (
    !data ||
    typeof data !== 'object' ||
    !('version' in data) ||
    data.version !== 1 ||
    !('slots' in data) ||
    !Array.isArray(data.slots) ||
    data.slots.length !== factory.slots.length
  )
    return invalid()
  const valid = (n: unknown, lo: number, hi: number) => typeof n === 'number' && n >= lo && n <= hi
  // Copy only the visual fields. Output enable, power, board wiring and network
  // settings are never imported, stored or exported as part of a patch.
  const slots = data.slots.map((value: unknown): Patch => {
    if (!value || typeof value !== 'object') return invalid()
    const { name, a, b, mix, speed, amount, gain, colors } = value as Patch
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      name.length > 28 ||
      /[\u0000-\u001f]/.test(name) ||
      ![a, b].every((n) => Number.isInteger(n) && !!matrixFx[n]) ||
      !valid(mix, 0, 100) ||
      !valid(speed, 0.25, 2) ||
      !valid(amount, 0, 1) ||
      !valid(gain, 0.25, 4) ||
      !Array.isArray(colors) ||
      colors.length !== 5 ||
      !colors.every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c))
    )
      return invalid()
    return { name: name.trim(), a, b, mix, speed, amount, gain, colors: [...colors] }
  })
  return { version: 1, slots }
}
