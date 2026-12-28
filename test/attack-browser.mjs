import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { breakwater } from '../src/breakwater.ts'
import { validateTakebook } from '../src/takebook.ts'

const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const p = await browser.newPage({
    offline: true,
    acceptDownloads: true,
    viewport: { width: 1440, height: 960 },
  })
  const errors = []
  p.on('pageerror', (err) => errors.push(err.message))
  const arr = (id) => p.click('[data-arr="' + id + '"]')
  const savePair = async () => {
    const [file] = await Promise.all([p.waitForEvent('download'), arr('savePair')])
    assert.equal(await file.failure(), null)
    return readFile(await file.path())
  }
  // Check the actual scheduled loop position, even if a switch lands across its wrap.
  await p.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start
    const buffers = []
    window.loops = []
    AudioBufferSourceNode.prototype.start = function (when, offset, ...args) {
      if (this.loop) {
        if (!buffers.includes(this.buffer)) buffers.push(this.buffer)
        window.loops.push({
          when,
          offset,
          start: this.loopStart,
          end: this.loopEnd,
          id: buffers.indexOf(this.buffer),
        })
      }
      return start.call(this, when, offset, ...args)
    }
  })
  await p.goto(pathToFileURL('Open Breakwater 0.10.html').href)
  await p.locator('#arrange[open]').waitFor()
  await p.locator('#chainPair:not([hidden]) [data-arr="takeA"]:enabled').waitFor({ timeout: 130000 })
  assert.equal(await p.inputValue('#chainName'), 'Breakwater 0.10')
  await p.selectOption('#pairRange', '1')
  await arr('play')
  await p.waitForFunction(() => document.querySelector('#chainTime').textContent.startsWith('0:01 '))
  await arr('takeA')
  assert.equal(await p.inputValue('#chainName'), 'Breakwater')
  assert.equal(await p.inputValue('#pairRange'), '1')
  await arr('takeB')
  assert.equal(await p.inputValue('#pairRange'), '1')
  const loops = await p.evaluate(() => window.loops)
  assert.deepEqual(
    loops.map((loop) => loop.id),
    [0, 1, 0],
  )
  for (const { when, offset, start, end } of loops) {
    assert.equal(start, 0)
    assert.equal(end, 4.8)
    const expected = (loops[0].offset + when - loops[0].when) % end
    assert.ok(Math.abs(offset - expected) < 1 / 48000, 'A/B must keep the playhead within one frame')
  }
  await arr('stop')
  const original = validateTakebook(JSON.parse(await savePair()))
  assert.deepEqual(original.a, breakwater())
  assert.equal(original.b.name, 'Breakwater 0.10')
  assert.equal(original.selected, 1)
  await p.click('[data-slot="0"] [data-arr="edit"]')
  const punch = p.locator('[data-key="voice.punch"]')
  assert.notEqual(await punch.inputValue(), '0.42')
  await punch.fill('0.42')
  await p.click('[data-do="chain"]')
  await arr('update')
  const saved = await savePair()
  const edited = validateTakebook(JSON.parse(saved))
  assert.deepEqual(edited.a, original.a)
  assert.equal(edited.b.scenes[0].score.voice.punch, 0.42)
  assert.equal(edited.selected, 1)
  await arr('finishPair')
  await p.setInputFiles('#chainFile', {
    name: 'Attack.takes.json',
    mimeType: 'application/json',
    buffer: saved,
  })
  await p.locator('#myPair:not([hidden])').waitFor()
  assert.deepEqual(validateTakebook(JSON.parse(await savePair())), edited)
  assert.deepEqual(errors, [])
  console.log(
    'Breakwater · matched loop, frame-aligned switches, edited Punch in B, preserved A and reopened pair',
  )
} finally {
  await browser.close()
}
