import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { compare } from '../src/variations.ts'
import { validateTakebook } from '../src/takebook.ts'

const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const p = await browser.newPage({
    offline: true,
    acceptDownloads: true,
    viewport: { width: 1360, height: 880 },
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  const action = (id) => p.click('[data-do="' + id + '"]')
  const arr = (id) => p.click('[data-arr="' + id + '"]')
  const ready = () => p.waitForFunction(() => document.querySelector('#status').textContent.includes('Ready'))
  async function save(id = 'save') {
    const [file] = await Promise.all([p.waitForEvent('download'), arr(id)])
    return readFile(await file.path())
  }
  await p.goto(pathToFileURL('Open Breakwater.html').href)
  await p.locator('#arrange[open]').waitFor()
  const original = JSON.parse(await save())
  await arr('edit')
  await ready()
  await action('event:7')
  await action('scope:resonance')
  await action('scope:pitch')
  const readout = async () => (await p.innerText('#pitchReadout')).replace(/\s+/g, ' ')
  assert.equal(await readout(), '0 / 0 / +5 / +1 st')
  await action('play')
  await p.locator('[data-point="2"]').press('ArrowDown')
  await ready()
  assert.equal(await readout(), '0 / 0 / +4 / +1 st')
  assert.ok(await p.isVisible('[data-do="play"].playing'))
  await p.setViewportSize({ width: 393, height: 852 })
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  await p.setViewportSize({ width: 1360, height: 880 })
  await action('chain')
  await arr('update')
  const data = await save()
  original.scenes[0].score.hits[7].gesture.pitch[2] = 4
  original.scenes[0].score.revision++
  assert.deepEqual(JSON.parse(data), original)
  await arr('new')
  await p.setInputFiles('#chainFile', { name: 'Edited.chain.json', mimeType: 'application/json', buffer: data })
  await p.waitForFunction(() => document.querySelector('#chainName').value === 'Breakwater')
  assert.deepEqual(JSON.parse(await save()), original)
  await p.selectOption('#makePair', 'bends')
  await p.locator('#chainPair:not([hidden]) [data-arr="takeA"]:enabled').waitFor({ timeout: 120000 })
  await arr('takeA')
  await arr('takeB')
  assert.deepEqual(validateTakebook(JSON.parse(await save('savePair'))), compare(original, 'bends'))
  assert.deepEqual(errors, [])
  console.log('Pitch edit during playback, narrow display, save, reopen, matched A/B and pair export passed')
} finally {
  await browser.close()
}
