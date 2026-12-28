/** IEEE float WAVE with an explicit frame count, RIFF INFO and ID3v2.4.
 * The stream is never clipped, dithered or normalised. Sample 0 stays at 0.
 * https://www.mmsp.ece.mcgill.ca/Documents/AudioFormats/WAVE/WAVE.html
 */
export type WavMeta = {
  title: string
  artist: string
  album: string
  track: number
  preset: string
}

const utf8 = new TextEncoder()
const bytes = (s: string) => utf8.encode(s)
const littleEndian = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1

function join(...pieces: Uint8Array[]) {
  const out = new Uint8Array(pieces.reduce((s, p) => s + p.length, 0))
  let next = 0
  for (const p of pieces) {
    out.set(p, next)
    next += p.length
  }
  return out
}

function chunk(id: string, data: Uint8Array) {
  // RIFF pads odd sizes but excludes the padding byte in the child length.
  const out = new Uint8Array(8 + data.length + (data.length & 1))
  out.set(bytes(id))
  new DataView(out.buffer).setUint32(4, data.length, true)
  out.set(data, 8)
  return out
}

function syncsafe(n: number) {
  if (n >= 0x10000000) throw new RangeError('ID3 tag too large')
  return Uint8Array.of(n >>> 21, (n >>> 14) & 127, (n >>> 7) & 127, n & 127)
}

function metadata(meta: WavMeta) {
  const clean = (s: string) => s.replaceAll('\0', '')
  const title = clean(meta.title),
    artist = clean(meta.artist),
    album = clean(meta.album)
  const preset = clean(meta.preset),
    track = String(meta.track)
  const info = (id: string, s: string) => chunk(id, bytes(s + '\0'))
  const list = chunk(
    'LIST',
    join(
      bytes('INFO'),
      info('INAM', title),
      info('IART', artist),
      info('IPRD', album),
      info('ITRK', track),
      info('ICMT', 'Preset ID: ' + preset),
      info('ISFT', 'ZAAGDAW'),
    ),
  )

  // UTF-8 is encoding byte 3. Both ID3v2.4 frame and tag lengths use
  // syncsafe integers, and exclude their respective 10-byte headers.
  const text = (id: string, s: string) => {
    const data = bytes(s)
    return join(bytes(id), syncsafe(1 + data.length), Uint8Array.of(0, 0, 3), data)
  }
  const frames = join(
    text('TIT2', title),
    text('TPE1', artist),
    text('TALB', album),
    text('TRCK', track),
    text('TXXX', 'PRESET_ID\0' + preset),
  )
  const tag = chunk('id3 ', join(bytes('ID3'), Uint8Array.of(4, 0, 0), syncsafe(frames.length), frames))
  return join(list, tag)
}

// The archive renders directly into these views. Reserve room for a RIFF
// header so wrapping long stems does not duplicate their PCM before ZIP.
export function wavBuffer(frames: number) {
  const prefix = 2048
  return new Float32Array(new ArrayBuffer(prefix + frames * 4), prefix, frames)
}

function waveHeader(frames: number, channels: 1 | 2, sr: number, meta: WavMeta) {
  if (!Number.isInteger(sr) || sr < 8000 || sr > 384000) throw new RangeError('Invalid WAV sample rate')
  const stride = channels * 4
  const fmt = new Uint8Array(18)
  const format = new DataView(fmt.buffer)
  format.setUint16(0, 3, true) // WAVE_FORMAT_IEEE_FLOAT
  format.setUint16(2, channels, true)
  format.setUint32(4, sr, true)
  format.setUint32(8, sr * stride, true)
  format.setUint16(12, stride, true)
  format.setUint16(14, 32, true)
  format.setUint16(16, 0, true)
  const count = new Uint8Array(4)
  new DataView(count.buffer).setUint32(0, frames, true)
  const header = join(
    bytes('RIFF'),
    new Uint8Array(4),
    bytes('WAVE'),
    chunk('fmt ', fmt),
    chunk('fact', count),
    metadata(meta),
    bytes('data'),
    new Uint8Array(4),
  )
  const total = header.length + frames * stride
  if (total - 8 > 0xffffffff) throw new RangeError('WAV exceeds the RIFF size limit')
  const view = new DataView(header.buffer)
  view.setUint32(4, total - 8, true)
  view.setUint32(header.length - 4, frames * stride, true)
  return header
}

export function encodeWav(x: Float32Array, sr: number, meta: WavMeta, reusePrefix = false) {
  const header = waveHeader(x.length, 1, sr, meta)
  const total = header.length + x.byteLength
  const reuse = reusePrefix && littleEndian && x.byteOffset >= header.length
  const out = reuse ? new Uint8Array(x.buffer, x.byteOffset - header.length, total) : new Uint8Array(total)
  const v = new DataView(out.buffer, out.byteOffset, out.byteLength)
  out.set(header)
  if (reuse) return out
  if (littleEndian) out.set(new Uint8Array(x.buffer, x.byteOffset, x.byteLength), header.length)
  else for (let i = 0; i < x.length; i++) v.setFloat32(header.length + i * 4, x[i], true)
  return out
}

/** Write interleaved L/R directly into the WAV, keeping both source lanes unchanged. */
export function encodeStereo(mid: Float32Array, side: Float32Array, sr: number, meta: WavMeta): Uint8Array {
  if (side.length !== mid.length) throw new RangeError('Mid and side must have equal frame counts')
  const header = waveHeader(mid.length, 2, sr, meta)
  const out = new Uint8Array(header.length + mid.length * 8)
  out.set(header)
  const pcm = new DataView(out.buffer, header.length)
  for (let i = 0; i < mid.length; i++) {
    pcm.setFloat32(i * 8, mid[i] + side[i], true)
    pcm.setFloat32(i * 8 + 4, mid[i] - side[i], true)
  }
  return out
}
