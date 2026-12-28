// Exercise the shipped launcher, worker, Web Audio buffers and file downloads offline.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

const frames = 2764800
const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const p = await browser.newPage({
    offline: true,
    acceptDownloads: true,
    viewport: { width: 1440, height: 960 },
  })
  p.setDefaultTimeout(60000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  await p.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start
    window.sources = []
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.latest = this.buffer
      window.sources.push({
        channels: this.buffer.numberOfChannels,
        frames: this.buffer.length,
        offset: Math.round((args[1] || 0) * this.buffer.sampleRate),
      })
      return start.apply(this, args)
    }
  })
  const act = (id) => p.click('[data-arr="' + id + '"]')
  async function download(id) {
    const [file] = await Promise.all([p.waitForEvent('download'), act(id)])
    assert.equal(await file.failure(), null)
    return readFile(await file.path())
  }
  const rowPower = () =>
    p.evaluate(() => {
      const l = window.latest.getChannelData(0),
        r = window.latest.getChannelData(1)
      let power = 0
      for (let i = (l.length * 8) / 12; i < (l.length * 9) / 12; i++) power += (l[i] - r[i]) ** 2
      return power
    })
  await p.goto(pathToFileURL('Open Breakwater.html').href)
  await p.locator('#arrange[open]').waitFor()
  assert.equal(await p.inputValue('#chainName'), 'Breakwater')
  assert.equal(await p.locator('#chainRows .chainRow').count(), 12)
  await act('play')
  await act('width')
  await p.selectOption('#widthRow', '8')
  const original = JSON.parse(await download('save'))
  await p.waitForFunction((n) => window.latest?.length === n, frames)
  const sources = await p.evaluate(() => window.sources)
  assert.ok(sources[0].frames < frames, 'playback should begin during render')
  assert.ok(
    sources.every((s) => s.channels === 2),
    'all progressive buffers should be stereo',
  )
  await p.locator('#width0:enabled').waitFor({ timeout: 4000 })
  await act('widthCue')
  assert.equal(await p.evaluate(() => window.sources.at(-1).offset), (frames * 8) / 12)
  if (process.env.SCREEN09) await p.screenshot({ path: 'renders/width09.png' })
  const before = await rowPower()
  await act('fold')
  assert.equal(await p.evaluate(() => window.latest.numberOfChannels), 1)
  await p.evaluate(() => {
    window.initialFold = window.latest.getChannelData(0)
  })
  await act('fold')
  await p.fill('#width0', '0.17')
  await p.fill('#width1', '0.38')
  assert.equal(await p.inputValue('#widthRow'), '8')
  const after = await rowPower()
  assert.ok(after > 0 && after < before * 0.25, 'edited width should narrow the playing return')
  await act('fold')
  assert.equal(await p.getAttribute('[data-arr=fold]', 'aria-pressed'), 'true')
  assert.equal(await p.evaluate(() => window.latest.numberOfChannels), 1)
  const mono = await p.evaluate(() => {
    const x = window.latest.getChannelData(0)
    if (!x.every((v, i) => v === window.initialFold[i])) throw Error('width changed the mono signal')
    return Array.from({ length: Math.ceil(x.length / 97) }, (_, i) => x[i * 97])
  })
  const saved = await download('save')
  original.scenes[8].width = [0.17, 0.38]
  assert.deepEqual(JSON.parse(saved), original)
  const wav = await download('wav')
  assert.equal(wav.readUInt16LE(20), 3)
  assert.equal(wav.readUInt16LE(22), 2)
  assert.equal(wav.readUInt32LE(24), 48000)
  const pcm = wav.length - 8 * frames
  assert.equal(wav.toString('ascii', pcm - 8, pcm - 4), 'data')
  let error = 0,
    power = 0
  for (let i = 0; i < frames; i++) {
    const l = wav.readFloatLE(pcm + i * 8),
      r = wav.readFloatLE(pcm + i * 8 + 4)
    if (i >= (frames * 8) / 12 && i < (frames * 9) / 12) power += (l - r) ** 2
    if (i % 97 === 0) error = Math.max(error, Math.abs((l + r) / 2 - mono[i / 97]))
  }
  assert.equal(power, after)
  assert.ok(error < 1e-7)
  await act('fold')
  assert.ok(wav.equals(await download('wav')), 'monitoring must leave the exported stereo WAV unchanged')
  await act('stop')
  await act('new')
  await p.setInputFiles('#chainFile', {
    name: 'Breakwater.chain.json',
    mimeType: 'application/json',
    buffer: saved,
  })
  await p.waitForFunction(() => document.querySelector('#chainName').value === 'Breakwater')
  assert.ok(saved.equals(await download('save')), 'width edit must survive a reopen')
  assert.deepEqual(errors, [])
  console.log({ progressive: sources.length, frames, before, after, error, errors })
} finally {
  await browser.close()
}
