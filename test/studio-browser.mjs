import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { render } from '../src/engine.ts'
import { validate } from '../src/score.ts'
import { unzipSync } from 'fflate'
const [entry = 'ZAAGDAW.html', original] = process.argv.slice(2)
const chrome = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const p = await chrome.newPage({
    offline: true,
    viewport: { width: 1440, height: 940 },
    acceptDownloads: true,
  })
  p.setDefaultTimeout(30000)
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  const click = (key) => p.click('[data-do="' + key + '"]')
  const ready = () => p.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Ready'))
  const download = async (key) => {
    const [f] = await Promise.all([p.waitForEvent('download'), click(key)])
    return readFile(await f.path())
  }
  const save = async () => {
    await click('save')
    return validate(JSON.parse(await download('writeScore')))
  }
  const print = async (type = 'wav') => {
    await ready()
    await click('export')
    return download(type)
  }
  const step = (i) => p.locator('[data-event="' + i + '"]')
  const open = async (s) => {
    const [file] = await Promise.all([p.waitForEvent('filechooser'), click('open')])
    await file.setFiles({
      name: 'score.zaag.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(s)),
    })
    await p.waitForFunction(() => document.querySelector('#toast')?.textContent.includes('Opened'))
    await ready()
  }
  await p.goto(pathToFileURL(entry).href)
  await ready()
  const baseline = await save()
  if (original) {
    const orig = await readFile(original),
      wav = await print()
    const bytes = render(baseline).out.byteLength
    assert.ok(wav.subarray(-bytes).equals(orig.subarray(-bytes)), 'Original PCM changed on import')
    console.log('Original WAV matched', bytes / 4, 'float samples')
  }
  assert.equal(await p.locator('nav [data-do^="tab:"]:visible').count(), 8)
  assert.equal(await p.locator('[data-do="focus"]').count(), 0)
  assert.equal(await p.locator('.rack-module:visible').count(), 2)
  assert.ok(await p.isVisible('[data-ink-plot]'))
  assert.ok(await p.isVisible('[data-key="aux.chorus"]'))
  await click('tab:drive')
  await p
    .locator('.knob')
    .filter({ has: p.locator('[data-key="voice.drive"]') })
    .locator('output')
    .click()
  await p.locator('.precise').fill('67')
  await p.locator('.precise').press('Enter')
  assert.equal(await p.inputValue('[data-key="voice.drive"]'), '0.67')
  await click('undo')
  await click('editLane:drive')
  await ready()
  await click('play')
  const plot = p.locator('[data-ink-plot]')
  await plot.scrollIntoViewIfNeeded()
  const box = await plot.boundingBox()
  const at = (x, y, steps = 1) => p.mouse.move(box.x + x * box.width, box.y + y * box.height, { steps })
  await at(0.01, 0.8)
  await p.mouse.down()
  await at(0.4, 0.04, 13)
  await at(0.95, 0.74, 14)
  await p.mouse.up()
  await ready()
  await click('stop')
  const drawn = await save()
  assert.ok(drawn.hits[0].lanes.drive.points.length >= 64)
  assert.deepEqual(drawn.voice, baseline.voice)
  await click('moveMode:copy')
  await p.locator('[data-ink-lane="drive"]').dragTo(step(3))
  const copiedLane = (await save()).hits[3]
  assert.deepEqual(copiedLane.lanes.drive, drawn.hits[0].lanes.drive)
  assert.equal(copiedLane.action, baseline.hits[3].action)
  await step(0).dragTo(step(2))
  assert.deepEqual((await save()).hits[2].lanes, drawn.hits[0].lanes)
  await p.locator('[data-ink-fade]').fill('39')
  await p.fill('[data-palette-name]', 'Arc')
  await p.click('[data-palette-save] button')
  await p.locator('[data-palette-stamp="s0"]').dragTo(step(4))
  assert.equal((await save()).hits[4].lanes.drive.fade, 39)
  await click('moveMode:overwrite')
  await step(4).dragTo(step(5))
  assert.equal((await save()).hits[4].action, 'rest')
  await click('moveMode:swap')
  await step(4).dragTo(step(5))
  assert.equal((await save()).hits[5].action, 'rest')
  await p.click('[data-ink-lane="grit"]')
  const strip = p.locator('[data-motion]')
  await strip.scrollIntoViewIfNeeded()
  const b = await strip.boundingBox()
  await p.keyboard.down('Shift')
  await p.mouse.move(b.x + 2, b.y + b.height - 5)
  await p.mouse.down()
  await p.mouse.move(b.x + b.width * 0.245, b.y + 5, { steps: 22 })
  await p.mouse.up()
  await p.keyboard.up('Shift')
  const altered = await save()
  assert.equal(altered.hits[1].lanes.grit.points.at(-1), altered.hits[2].lanes.grit.points[0])
  await click('block:duplicate:0')
  let copy = await save()
  assert.equal(copy.hits.length, 32)
  assert.deepEqual(copy.hits[16].lanes, altered.hits[0].lanes)
  await click('block:add')
  assert.equal(await p.locator('.track-row:visible').count(), 3)
  assert.equal(await p.locator('.step:visible').count(), 48)
  const bounds = await p
    .locator('.track-row')
    .evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().top))
  assert.ok(bounds[2] > bounds[1] && bounds[1] > bounds[0])
  await p.locator('[data-block="1"]').dragTo(p.locator('[data-block="2"]'))
  const arranged = await save()
  assert.equal(arranged.hits.length, 48)
  assert.equal(arranged.hits[16].action, 'rest')
  assert.deepEqual(arranged.hits[32].lanes, copy.hits[16].lanes)
  await click('moveMode:copy')
  await step(2).dragTo(step(19))
  assert.deepEqual((await save()).hits[19].lanes, arranged.hits[2].lanes)
  await click('block:remove:1')
  assert.equal(await p.locator('.step').count(), 32)
  await click('undo')
  assert.equal(await p.locator('.step').count(), 48)
  await open(arranged)
  assert.deepEqual(await save(), arranged)
  const printed = await print()
  const out = render(arranged).out
  assert.ok(Buffer.from(out.buffer).equals(printed.subarray(-out.byteLength)), 'Playback/export mismatch')
  const files = unzipSync(await print('zip'))
  assert.ok(Object.keys(files).some((k) => k.endsWith('.json')))
  console.log(
    'Drive, freehand, handover, palette, three drag modes, multi-beat ramp, arrangement, reopen, WAV and ZIP passed',
  )
  await p.selectOption('#bars', '64')
  await p.waitForFunction(() => document.querySelectorAll('[data-block]').length === 16)
  assert.equal(await p.locator('.step:visible').count(), 256)
  assert.equal(await p.locator('.motion-row').count(), 16)
  await step(240).click()
  assert.ok(await p.locator('.step.selected[data-event="240"]').isVisible())
  await click('editBeat')
  assert.ok(await p.locator('[data-ink-index="240"]').isVisible())
  assert.equal(await step(240).getAttribute('data-event'), '240')
  await click('range:block')
  await ready()
  const long = await print()
  assert.equal(
    long.readUInt32LE(long.length - Math.round((256 * 60 * baseline.sr) / baseline.bpm) * 4 - 4),
    Math.round((256 * 60 * baseline.sr) / baseline.bpm) * 4,
  )
  assert.deepEqual(errors, [])
  console.log('64-bar render, all 16 rows and full WAV passed')
} finally {
  await chrome.close()
}
