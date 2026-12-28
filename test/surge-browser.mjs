import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const p = await browser.newPage({
    offline: true,
    acceptDownloads: true,
    viewport: { width: 1440, height: 960 },
  })
  p.setDefaultTimeout(90000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  const arr = (id) => p.click('[data-arr="' + id + '"]')
  async function download(id) {
    const [file] = await Promise.all([p.waitForEvent('download'), arr(id)])
    assert.equal(await file.failure(), null)
    return readFile(await file.path())
  }
  await p.goto(pathToFileURL('Open Riptide.html').href)
  await p.locator('#arrange[open]').waitFor()
  assert.equal(await p.inputValue('#chainName'), 'Riptide')
  assert.equal(await p.locator('#chainRows .chainRow').count(), 8)
  await arr('play')
  await p.waitForFunction(() => document.querySelector('#chainTime').textContent.startsWith('0:01 '))
  const wav = await download('wav')
  assert.equal(wav.readUInt16LE(20), 3)
  assert.equal(wav.readUInt16LE(22), 2)
  assert.equal(wav.readUInt32LE(24), 48000)
  const bytes = 40 * 48000 * 2 * 4
  const pcm = wav.length - bytes
  assert.equal(wav.toString('ascii', pcm - 8, pcm - 4), 'data')
  assert.equal(wav.readUInt32LE(pcm - 4), bytes)
  let difference = 0
  for (let i = pcm; i < wav.length; i += 8) difference += (wav.readFloatLE(i) - wav.readFloatLE(i + 4)) ** 2
  assert.ok(Number.isFinite(difference) && difference > 0, 'Expected a finite stereo field')
  await arr('stop')
  await p.click('[data-slot="0"] [data-arr="edit"]')
  const surge = p.locator('[data-key="voice.surge"]')
  assert.notEqual(await surge.inputValue(), '0.42')
  await surge.fill('0.42')
  await p.waitForFunction(() => document.querySelector('#status').textContent.includes('Ready'))
  await p.click('[data-do="chain"]')
  await arr('update')
  const buffer = await download('save')
  const chain = JSON.parse(buffer)
  assert.ok(chain.scenes.every(({ score }) => score.bpm === 192))
  assert.equal(chain.scenes[0].score.voice.surge, 0.42)
  await arr('new')
  await p.setInputFiles('#chainFile', { name: 'Riptide.chain.json', mimeType: 'application/json', buffer })
  await p.waitForFunction(() => document.querySelector('#chainName').value === 'Riptide')
  assert.deepEqual(JSON.parse(await download('save')), chain)
  await arr('backwash')
  assert.equal(await p.inputValue('#chainName'), 'Backwash')
  await p.selectOption('#makePair', 'piep')
  await p.locator('#chainPair:not([hidden]) [data-arr="takeA"]:enabled').waitFor()
  await p.selectOption('#pairRange', '1')
  await arr('play')
  await p.waitForFunction(() => document.querySelector('#chainTime').textContent.startsWith('0:01 '))
  await arr('takeA')
  await arr('takeB')
  await arr('stop')
  const pair = JSON.parse(await download('savePair'))
  assert.equal(pair.b.name, 'Backwash')
  assert.ok(pair.a.scenes.every(({ score }) => score.voice.whistle === 0))
  assert.ok(pair.b.scenes.every(({ score }) => score.voice.whistle > 0))
  await p.goto(pathToFileURL('Open Backwash.html').href)
  await p.locator('#arrange[open]').waitFor()
  assert.deepEqual(JSON.parse(await download('save')), pair.b)
  await p.click('[data-slot="0"] [data-arr="edit"]')
  await p.click('[data-do="event:7"]')
  const send = p.locator('[data-key="hits.7.diction"]')
  assert.equal(await send.inputValue(), '0.8')
  await send.fill('0')
  await p.waitForFunction(() => document.querySelector('#status').textContent.includes('Ready'))
  await p.setViewportSize({ width: 393, height: 852 })
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  await p.click('[data-do="chain"]')
  await arr('update')
  assert.equal(JSON.parse(await download('save')).scenes[0].score.hits[7].diction, 0)
  assert.deepEqual(errors, [])
  console.log(
    'Riptide · offline playback, 40 s stereo WAV, Surge edit, save, reopen, Backwash Piep A/B and edit passed',
  )
} finally {
  await browser.close()
}
