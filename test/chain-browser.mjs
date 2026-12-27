// Run after npm run build. Uses the offline HTML and ephemeral browser downloads.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { unzipSync } from 'fflate'
import { renderChain, validateChain } from '../src/chain.ts'

const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const p = await browser.newPage({
    offline: true,
    acceptDownloads: true,
    viewport: { width: 1440, height: 950 },
  })
  p.setDefaultTimeout(60000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  // Observe real audio at the destination even when system output is muted.
  await p.addInitScript(() => {
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (to, ...args) {
      const result = connect.call(this, to, ...args)
      if (to === this.context.destination && this.context instanceof AudioContext) {
        const tap = this.context.createAnalyser()
        connect.call(this, tap)
        const data = new Float32Array(tap.fftSize)
        window.chainAudible = () => {
          tap.getFloatTimeDomainData(data)
          return data.some((v) => Math.abs(v) > 0.0001)
        }
      }
      return result
    }
  })
  const ready = () => p.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Ready'))
  const dialog = p.locator('#arrange')
  const rows = dialog.locator('.chainRow')
  const act = (name, index) =>
    (index == null ? dialog : rows.nth(index)).locator('[data-arr="' + name + '"]').click()
  const open = async () => {
    await p.click('[data-do="chain"]')
    await dialog.waitFor()
  }
  const field = (i, key) => rows.nth(i).locator('select.' + key)
  async function download(action) {
    const [file] = await Promise.all([p.waitForEvent('download'), act(action)])
    assert.equal(await file.failure(), null)
    return { name: file.suggestedFilename(), buffer: await readFile(await file.path()) }
  }

  await p.goto(pathToFileURL('ZAAGDAW.html').href)
  await ready()
  await p.click('[data-event="15"]')
  await p.selectOption('[data-key="hits.15.action"]', 'drag')
  await ready()
  await open()
  assert.equal(await rows.count(), 1)
  await act('add')
  assert.equal(await rows.count(), 2)
  await field(0, 'repeat').selectOption('2')
  await field(0, 'transition').selectOption('carry')
  await field(1, 'transition').selectOption('cut')
  await act('down', 0)
  assert.equal(await field(1, 'repeat').inputValue(), '2')
  await act('up', 1)
  await act('copy', 1)
  assert.equal(await rows.count(), 3)
  await act('remove', 2)
  const file = await download('save')
  const chain = validateChain(JSON.parse(file.buffer.toString()))
  assert.deepEqual(
    chain.scenes.map((e) => [e.repeat, e.transition]),
    [
      [2, 'carry'],
      [1, 'cut'],
    ],
  )
  assert.equal(chain.scenes[0].score.hits.at(-1).action, 'drag')

  await act('play')
  await p.waitForFunction(
    () =>
      window.chainAudible?.() ||
      Array.from(document.querySelectorAll('audio')).some((a) => !a.paused && a.currentTime > 0.05),
  )
  await act('close')
  await dialog.waitFor({ state: 'hidden' })
  await open()
  await act('remove', 1)
  assert.equal(await rows.count(), 1)
  await p.setInputFiles('#chainFile', { ...file, mimeType: 'application/json' })
  await rows.nth(1).waitFor()
  assert.ok(
    isDeepStrictEqual(JSON.parse((await download('save')).buffer.toString()), chain),
    'JSON reload changed the chain',
  )

  const { buffer: wav } = await download('wav')
  const { out, sr } = renderChain(chain)
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE')
  assert.equal(wav.readUInt32LE(4) + 8, wav.length)
  assert.equal(wav.readUInt32LE(24), sr)
  let pos = 12
  while (pos + 8 <= wav.length && wav.toString('ascii', pos, pos + 4) !== 'data') {
    const size = wav.readUInt32LE(pos + 4)
    pos += 8 + size + (size & 1)
  }
  assert.ok(pos + 8 <= wav.length, 'Missing WAV data')
  assert.equal(wav.readUInt32LE(pos + 4), out.byteLength)
  let delta = 0
  for (let i = 0; i < out.length; i++)
    delta = Math.max(delta, Math.abs(wav.readFloatLE(pos + 8 + i * 4) - out[i]))
  assert.ok(delta <= 2e-6, 'Maximum difference vs Node ' + delta)
  const files = unzipSync((await download('zip')).buffer)
  const parse = (key) => JSON.parse(new TextDecoder().decode(files[key]))
  assert.ok(isDeepStrictEqual(parse('chain.json'), chain), 'ZIP contained a different chain')
  const manifest = parse('manifest.json')
  assert.equal(manifest.frames, out.length)
  assert.ok(manifest.maxFloat32NullError < 2e-6)
  assert.ok(manifest.sumOrder.length >= 4)
  for (const path of manifest.sumOrder) assert.ok(files[path].length > out.byteLength)
  await act('song0')
  await field(0, 'transition').selectOption('drag')
  const revised = JSON.parse((await download('save')).buffer)
  assert.equal(revised.scenes[0].score.hits.at(-1).action, 'drag')
  assert.equal(revised.scenes[0].transition, 'carry')
  // Trigger a join during rendering. The cue must survive the worker round trip.
  await act('join', 0)
  await p.waitForFunction(() => window.chainAudible?.())
  await p.waitForFunction(() => document.querySelector('.chainRow.current')?.dataset.slot === '1', null, {
    timeout: 2500,
  })
  await act('stop')
  await act('undo')
  const restored = JSON.parse((await download('save')).buffer)
  assert.equal(restored.scenes[0].score.hits.at(-1).action, 'rest')
  assert.equal(restored.scenes[0].transition, 'cut')
  console.log(
    'Whole chain ZIP ·',
    manifest.sumOrder.length,
    'aligned WAV stems · maximum error',
    manifest.maxFloat32NullError,
  )
  assert.deepEqual(errors, [])
  console.log(
    'Chain editing, playback, JSON round trip and WAV passed ·',
    out.length,
    'frames · maximum difference',
    delta,
  )
} finally {
  await browser.close()
}
