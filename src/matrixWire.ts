import type { LightFrame } from './motionSerial.ts'
const octets = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))
const hex = (bytes: Uint8Array) => {
  let s = ''
  for (const v of bytes) s += octets[v]
  return s
}
export function lightFrame(
  rgb: Uint8Array,
  limit: number,
  grb: boolean,
  signal: Omit<LightFrame, 'limit' | 'grb' | 'fft' | 'rgb'> & { bands: Uint8Array },
): LightFrame {
  const { raw, smooth, peak, hz, mag, bands } = signal
  return { rgb: limit ? hex(rgb) : '', limit, grb, fft: hex(bands), raw, smooth, peak, hz, mag }
}
export function blendPixels(a: Uint8Array, b: Uint8Array, mix: number, turn: number, zigzag: boolean) {
  const out = new Uint8Array(192)
  for (let i = 0; i < 64; i++) {
    let x = i & 7,
      y = i >> 3
    for (let k = 0; k < turn; k++) [x, y] = [7 - y, x]
    if (zigzag && y & 1) x = 7 - x
    for (let j = 0; j < 3; j++)
      out[(y * 8 + x) * 3 + j] = Math.round(a[i * 3 + j] * (1 - mix) + b[i * 3 + j] * mix)
  }
  return out
}
export function wifiConfig(ssid: string, key: string, port: number) {
  const bytes = (s: string) => new TextEncoder().encode(s).byteLength
  if (!ssid || bytes(ssid) > 32 || /[\x00-\x1f]/.test(ssid))
    throw Error('Enter a network name of up to 32 bytes.')
  if (key && (bytes(key) < 8 || bytes(key) > 63 || /[\x00-\x1f]/.test(key)))
    throw Error('Use 8–63 bytes for the Wi-Fi key or leave blank for an open network.')
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Choose a UDP port from 1 to 65535.')
  return { ssid, key, port }
}

// Same cumulative rounding and order as R3 matrix_pixels.h. Budget the
// physical row order before mapping alternate rows back to the visible grid.
// A GRB board decodes the swapped wire bytes to the same RGB colours.
export function previewPixels(rgb: Uint8Array, limit: number, zigzag = false) {
  const out = rgb.slice()
  const gain = Math.min(64, Math.max(0, Math.floor(limit)))
  function scale(start: number, count: number, num: number, den: number) {
    let acc = Math.floor(den / 2),
      prev = 0
    for (let i = start; i < start + count; i++) {
      acc += out[i] * num
      const next = Math.floor(acc / den)
      out[i] = next - prev
      prev = next
    }
    return prev
  }
  let sum = 0
  for (let i = 0; i < 192; i += 3) {
    const s = out[i] + out[i + 1] + out[i + 2]
    sum += s * gain > 64 * 255 ? scale(i, 3, 64, s) : scale(i, 3, gain, 255)
  }
  if (sum > 768) sum = scale(0, 192, 768, sum)
  const pixels = zigzag ? blendPixels(out, out, 0, 0, true) : out
  return { pixels, sum, max: Math.max(...pixels) }
}
