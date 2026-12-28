// Exercise the launcher and the editable, held passage in the bundled app.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { renderChain } from '../src/chain.ts'

const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const page = await browser.newPage({
    offline: true,
    acceptDownloads: true,
    viewport: { width: 1440, height: 1080 },
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const ready = () =>
    page.waitForFunction(() => document.querySelector('#status').textContent.includes('Ready'))
  const edit = (id) => page.click('[data-do="' + id + '"]')
  const arr = (id) => page.click('[data-arr="' + id + '"]')
  const param = (key) => page.locator('[data-key="' + key + '"]')
  const download = async (id) => {
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), arr(id)])
    assert.equal(await file.failure(), null)
    return readFile(await file.path())
  }
  const capture = async (tab) => {
    if (process.env.SCREEN08)
      await page.screenshot({ path: 'renders/crosscurrent-' + tab + '.png', fullPage: true })
  }
  await page.goto(pathToFileURL('Open Crosscurrent.html').href)
  await page.locator('#arrange[open]').waitFor()
  assert.equal(await page.inputValue('#chainName'), 'Crosscurrent')
  const before = JSON.parse(await download('save'))
  const original = before.scenes[3].score
  assert.equal(original.hits[5].action, 'hold')
  await page.locator('[data-slot="3"] [data-arr="edit"]').click()
  await ready()
  await edit('event:5')
  await edit('play')
  await page.locator('#bindPlayhead').waitFor({ state: 'visible' })
  const lane = page.locator('#bindLane')
  await lane.scrollIntoViewIfNeeded()
  const box = await lane.boundingBox()
  const point = (beat, value) =>
    page.mouse.move(
      box.x + (beat * box.width) / original.hits.length,
      box.y + box.height * (0.95 - 0.9 * value),
    )
  await point(3, 0.22)
  await page.mouse.down()
  await point(4, 0.47)
  await point(5, 0.91)
  await point(6, 0.33)
  await page.mouse.up()
  await ready()
  assert.ok(Math.abs(+(await param('node').inputValue()) - 0.91) < 0.02)
  await param('voice.formant').fill('0.39')
  await ready()
  await capture('voice')
  await edit('tab:drive')
  await param('aux.harmony').fill('0.36')
  await ready()
  await param('aux.chorus').fill('0.44')
  await ready()
  await param('aux.interval').selectOption('-5')
  await ready()
  assert.ok(await page.isVisible('[data-do="play"].playing'))
  await capture('drive')
  await edit('chain')
  assert.deepEqual(JSON.parse(await download('save')), before)
  await arr('update')
  const json = await download('save')
  const chain = JSON.parse(json)
  const changed = chain.scenes[3].score
  assert.deepEqual(changed.hits, original.hits)
  for (const [beat, value] of [
    [3, 0.22],
    [4, 0.47],
    [5, 0.91],
    [6, 0.33],
  ])
    assert.ok(Math.abs(changed.bind.find((p) => p.beat === beat).value - value) < 0.02, 'Bind at beat ' + beat)
  assert.equal(changed.voice.formant, 0.39)
  assert.deepEqual(changed.aux, { ...original.aux, harmony: 0.36, chorus: 0.44, interval: -5 })
  await arr('new')
  await page.setInputFiles('#chainFile', {
    name: 'Crosscurrent.chain.json',
    mimeType: 'application/json',
    buffer: json,
  })
  await page.waitForFunction(() => document.querySelector('#chainName').value === 'Crosscurrent')
  assert.deepEqual(JSON.parse(await download('save')), chain)
  const wav = await download('wav')
  const { out, sr } = renderChain(chain)
  assert.equal(wav.readUInt32LE(24), sr)
  assert.ok(wav.subarray(-out.byteLength).equals(Buffer.from(out.buffer)), 'Edited WAV must match Node PCM')
  assert.deepEqual(errors, [])
  console.log(
    'Crosscurrent · edited held Bind, Formant and Upper FX in playback, reopened and matched',
    out.length,
    'frames',
  )
} finally {
  await browser.close()
}
