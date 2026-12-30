import assert from 'node:assert/strict'
import test from 'node:test'
import { matrixAudio, readSpectrum } from '../src/matrixAudio.ts'
import { matrixBank } from '../src/matrixBank.ts'
import { blendPixels, lightFrame, previewPixels, wifiConfig } from '../src/matrixWire.ts'

test('Preset banks are independent and cannot import power, network or malformed settings', () => {
  const defaults = matrixBank()
  assert.equal(defaults.slots.length, 8)
  const imported = structuredClone(defaults)
  Object.assign(imported.slots[0], { ssid: 'dummy', key: 'unused', limit: 64, power: true })
  const next = matrixBank(imported)
  assert.deepEqual(next, defaults)
  next.slots[0].colors[0] = '#123abc'
  assert.deepEqual(matrixBank(), defaults)
  for (const patch of [
    { a: -1 },
    { b: 24 },
    { mix: 101 },
    { gain: 0 },
    { name: ' ' },
    { colors: ['#123abc'] },
  ]) {
    const bank = matrixBank()
    Object.assign(bank.slots[7], patch)
    assert.throws(() => matrixBank(bank))
  }
  assert.throws(() => matrixBank({ version: 1, slots: [] }))
})

test('Preview applies the R3 pixel, aggregate and row-order limits before display', () => {
  const rgb = new Uint8Array(192)
  rgb.set([255, 255, 255], 3 * 8)
  // Cumulative rounding assigns the residual to green. Odd rows are reversed.
  const one = previewPixels(rgb, 64, true)
  assert.equal(one.sum, 64)
  assert.deepEqual(one.pixels.slice(45, 48), Uint8Array.of(21, 22, 21))
  assert.equal(previewPixels(rgb, 4).max, 4)
  rgb.fill(255)
  assert.deepEqual(previewPixels(rgb, 255), { pixels: new Uint8Array(192).fill(4), sum: 768, max: 4 })
  assert.deepEqual(previewPixels(rgb, 0), { pixels: new Uint8Array(192), sum: 0, max: 0 })
  assert.ok(rgb.every((x) => x === 255))
  for (let i = 0; i < rgb.length; i++) rgb[i] = (i * 51 + 93) % 256
  for (let i = 1; i <= 64; i++) {
    const { pixels, sum, max } = previewPixels(rgb, i)
    assert.equal(
      sum,
      pixels.reduce((a, b) => a + b, 0),
    )
    assert.ok(sum <= 768 && max <= i)
    for (let j = 0; j < pixels.length; j += 3) assert.ok(pixels[j] + pixels[j + 1] + pixels[j + 2] <= 64)
  }
})

test('Master FFT uses sixteen ordered WLED buckets on 44.1 and 48 kHz sound cards', () => {
  // Interior frequencies, independent of the analysis grid.
  const tones = [55, 98, 165, 245, 370, 500, 690, 950, 1250, 1660, 2180, 2750, 3300, 4120, 5700, 8500]
  for (const rate of [44100, 48000]) {
    const step = rate / 2048
    const db = new Float32Array(1024)
    for (const [band, tone] of tones.entries()) {
      const bin = Math.round(tone / step)
      db.fill(-Infinity)
      db[bin] = -12
      const a = readSpectrum(db, step, 1)
      assert.equal(a.bands.length, 16)
      assert.deepEqual(
        Array.from(a.bands, (x, i) => (x ? i : -1)).filter((x) => x >= 0),
        [band],
      )
      assert.equal(a.hz, Math.round(bin * step))
      assert.equal(a.mag, 257)
    }
    db.fill(0)
    assert.ok(readSpectrum(db, step, 4).bands.every((x) => x === 254))
    db.fill(-Infinity)
    db[0] = 0
    db[9] = NaN
    db[600] = 0
    assert.deepEqual(readSpectrum(db, step, 1), { bands: new Uint8Array(16), hz: 1, mag: 0 })
  }
})

test('The meter never resumes audio, retriggers on fresh peaks and releases only its own branch', () => {
  let level = 0.25
  const context = { state: 'suspended', sampleRate: 48000, createAnalyser: () => tap }
  const tap = {
    context,
    fftSize: 0,
    getFloatTimeDomainData(time: Float32Array) {
      time.fill(level)
    },
    getFloatFrequencyData(db: Float32Array) {
      db.fill(-Infinity)
      if (level) db[10] = -12
    },
  }
  const links: unknown[] = []
  const master = {
    context,
    connect: (node: unknown) => links.push(node),
    disconnect: (node: unknown) => links.push(node),
  } as unknown as AudioNode
  const monitor = matrixAudio()
  const idle = monitor.read(undefined, 0, 1)
  assert.deepEqual(monitor.read(master, 10, 1), idle)
  context.state = 'running'
  const hit = monitor.read(master, 20, 1)
  assert.equal(tap.fftSize, 2048)
  assert.equal(hit.raw, 128)
  assert.equal(hit.peak, true)
  assert.ok(hit.smooth > 0 && hit.smooth < hit.raw)
  assert.equal(monitor.read(master, 60, 1).peak, false)
  level = 0
  assert.equal(monitor.read(master, 100, 1).raw, 0)
  level = 1
  assert.equal(monitor.read(master, 150, 1).peak, true)
  assert.equal(monitor.read(master, 190, 1).raw, 255)
  assert.deepEqual(links, [tap])
  assert.deepEqual(monitor.read(undefined, 230, 1), idle)
  monitor.release()
  assert.deepEqual(links, [tap, tap])
})

test('Blend first, then rotate clockwise and apply row wiring without changing either layer', () => {
  const a = new Uint8Array(192),
    b = new Uint8Array(192)
  a.set([255, 12, 0])
  b.set([0, 32, 160])
  for (const [turn, i] of [0, 7, 63, 56].entries()) {
    const expected = new Uint8Array(192)
    expected.set([191, 17, 40], 3 * i)
    assert.deepEqual(blendPixels(a, b, 0.25, turn, false), expected)
  }
  assert.deepEqual(blendPixels(a, b, 0, 0, false), a)
  assert.deepEqual(blendPixels(a, b, 1, 0, false), b)
  assert.deepEqual(blendPixels(a, b, 1, 2, true), blendPixels(a, b, 1, 3, false))
  assert.deepEqual(a.slice(0, 3), Uint8Array.of(255, 12, 0))
  assert.deepEqual(b.slice(0, 3), Uint8Array.of(0, 32, 160))
})

test('Full RGB plus audio fits one CDC request and WLED-only sends all bands with LEDs dark', () => {
  const signal = {
    raw: 255,
    smooth: 255,
    peak: false,
    hz: 11025,
    mag: 65535,
    bands: Uint8Array.from({ length: 16 }, (_, i) => i * 16 + 1),
  }
  const rgb = Uint8Array.from({ length: 192 }, (_, i) => i + 1)
  const full = lightFrame(rgb, 64, false, signal)
  assert.equal(full.rgb, Buffer.from(rgb).toString('hex'))
  assert.equal(full.fft, '01112131415161718191a1b1c1d1e1f1')
  assert.ok(
    Buffer.byteLength(JSON.stringify({ version: 1, id: 0xffffffff, type: 'zaagdaw/lights', payload: full })) <
      768,
  )
  assert.deepEqual(lightFrame(rgb, 0, true, signal), { ...full, limit: 0, rgb: '', grb: true })
})

test('WLED enrollment validates UTF-8 byte counts and UDP limits without echoing rejected inputs', () => {
  const maxName = 'é'.repeat(16),
    maxKey = 'a'.repeat(63)
  assert.deepEqual(wifiConfig(maxName, maxKey, 65535), { ssid: maxName, key: maxKey, port: 65535 })
  assert.equal(wifiConfig(maxName, '', 11988).key, '')
  for (const ssid of ['', maxName + 'a', 'N\0']) assert.throws(() => wifiConfig(ssid, '', 1))
  for (const key of ['short', maxKey + 'a', 'x'.repeat(62) + 'é', 'hidden\nkey'])
    assert.throws(
      () => wifiConfig(maxName, key, 11988),
      (e: Error) => !e.message.includes(key) && !e.message.includes(maxName),
    )
  for (const port of [0, -1, 65536, 2.4, NaN]) assert.throws(() => wifiConfig(maxName, '', port))
})
