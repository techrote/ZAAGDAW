import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { strFromU8, unzipSync } from 'fflate'
import { reworkPair } from '../src/rework.ts'

const beat = process.argv.includes('--on-beat')
const version = beat ? '0.12.1' : '0.12'
const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const p = await browser.newPage({
    offline: true,
    acceptDownloads: true,
    viewport: { width: 1366, height: 820 },
  })
  p.setDefaultTimeout(60000)
  const errors = []
  p.on('pageerror', (err) => errors.push(err.message))
  const click = (action) => p.click('[data-arr="' + action + '"]')
  const download = async (action) => {
    const [file] = await Promise.all([p.waitForEvent('download'), click(action)])
    assert.equal(await file.failure(), null)
    return readFile(await file.path())
  }
  const ready = () => p.waitForFunction(() => document.querySelector('#status').textContent.includes('Ready'))
  const match = () => p.waitForSelector('#chainPair:not([hidden]) [data-arr="takeA"]:enabled')
  for (const song of ['Riptide', 'Backwash']) {
    await p.goto(pathToFileURL('Open ' + song + ' ' + version + '.html').href)
    await match()
    assert.equal(await p.inputValue('#chainName'), song + ' ' + version)
    const book = JSON.parse(await download('savePair'))
    assert.deepEqual(book.b, JSON.parse(JSON.stringify(reworkPair(song, beat).b)))
    await p.selectOption('#pairRange', '1')
    await click('play')
    await p.waitForFunction(() => document.getElementById('chainTime').textContent.startsWith('0:01 '))
    await click('takeA')
    assert.equal(await p.inputValue('#chainName'), song)
    await click('takeB')
    await click('stop')
  }
  await p.click('[data-slot="0"] [data-arr="edit"]')
  const low = p.locator('[data-key="voice.low"]')
  assert.equal(await low.inputValue(), beat ? 'classic' : 'follow')
  await low.selectOption('open')
  await ready()
  await p.locator('[data-key="voice.weave"]').fill('0.57')
  await ready()
  await p.click('[data-do="tab:support"]')
  const hats = p.locator('[data-key="support.air"]')
  assert.equal(await hats.inputValue(), beat ? 'beat' : 'air')
  await hats.selectOption('tick')
  await ready()
  await hats.selectOption(beat ? 'beat' : 'air')
  await p.locator('[data-key="support.tick"]').fill('0.64')
  await ready()
  await p.click('[data-do="chain"]')
  await click('update')
  const buffer = await download('savePair')
  const pair = JSON.parse(buffer)
  const score = pair.b.scenes[0].score
  assert.deepEqual(pair.a, JSON.parse(JSON.stringify(reworkPair('Backwash').a)))
  assert.equal(score.voice.low, 'open')
  assert.equal(score.voice.weave, 0.57)
  assert.equal(score.support.air, true)
  assert.equal(score.support.tick, 0.64)
  assert.equal(!!score.support.onBeat, beat)
  await click('finishPair')
  await p.setInputFiles('#chainFile', { name: 'Saved.takes.json', mimeType: 'application/json', buffer })
  await match()
  assert.deepEqual(JSON.parse(await download('savePair')), pair)
  await click('finishPair')
  await p.selectOption('#makePair', 'bass')
  await match()
  const bass = JSON.parse(await download('savePair'))
  assert.ok(bass.a.scenes.every((r) => r.score.voice.low === 'open'))
  assert.ok(bass.b.scenes.every((r) => r.score.voice.low === 'follow'))
  const files = unzipSync(await download('zip'))
  const m = JSON.parse(strFromU8(files['manifest.json']))
  assert.match(m.stems.tick.stem, /Hats and microperc/)
  assert.ok(files[m.residual.file] && m.residual.file.startsWith('reconstruction/'))
  assert.ok(m.maxFloat32NullError <= 2e-7)
  assert.deepEqual(errors, [])
  console.log(
    version + ' · Played both offline A/B pairs, edited low, Weave and hats, reopened and printed a stem ZIP',
  )
} finally {
  await browser.close()
}
