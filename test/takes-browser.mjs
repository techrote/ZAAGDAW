import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { crosscurrent } from '../src/crosscurrent.ts'
import { validateTakebook } from '../src/takebook.ts'
import { compare } from '../src/variations.ts'
const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const p = await browser.newPage({
    offline: true,
    acceptDownloads: true,
    viewport: { width: 1320, height: 864 },
  })
  p.setDefaultTimeout(95000)
  const errors = []
  p.on('pageerror', (err) => errors.push(err.message))
  const click = (action) => p.click('[data-arr="' + action + '"]')
  const save = async (name = 'savePair') => {
    const [file] = await Promise.all([p.waitForEvent('download'), click(name)])
    return readFile(await file.path())
  }
  const match = () => p.waitForSelector('#chainPair:not([hidden]) [data-arr="takeA"]:enabled')
  await p.goto(pathToFileURL('Open Crosscurrent.html').href)
  await p.selectOption('#makePair', 'effects')
  await match()
  await p.selectOption('#pairRange', '4')
  await click('play')
  await p.waitForFunction(() => document.getElementById('chainTime').textContent.startsWith('0:16 '))
  await click('mark')
  await click('takeA')
  await click('play')
  assert.equal(await p.inputValue('#pairRange'), '4')
  assert.match(await p.innerText('[data-arr="recall"]'), /Bar 1[3-6]/)
  await p.selectOption('#favouriteTake', '1')
  await click('notes')
  await p.fill('#pairReason', 'Kept the pitch on the hold')
  await p.fill('#pairObjection', 'Try the last bar shorter')
  const saved = await save()
  const book = validateTakebook(JSON.parse(saved))
  assert.equal(book.favourite, 1)
  assert.equal(book.selected, 0)
  assert.equal(book.reason, 'Kept the pitch on the hold')
  assert.equal(book.objection, 'Try the last bar shorter')
  assert.ok(book.beat >= 48 && book.beat < 64)
  assert.deepEqual(book.a, compare(crosscurrent(), 'effects').a)
  assert.deepEqual(book.b, crosscurrent())
  assert.deepEqual(JSON.parse(await save('save')), book.a)
  if (process.env.SCREEN08) await p.screenshot({ path: 'renders/pair08.png' })
  await click('finishPair')
  assert.ok(await p.isHidden('#myPair'))
  await p.setInputFiles('#chainFile', {
    name: 'Crosscurrent.takes.json',
    mimeType: 'application/json',
    buffer: saved,
  })
  await p.waitForSelector('#myPair:not([hidden])')
  assert.deepEqual(JSON.parse(await save()), book)
  await p.reload()
  await p.waitForSelector('#myPair:not([hidden])')
  assert.deepEqual(JSON.parse(await save()), book)
  await match()
  await click('takeB')
  await click('recall')
  assert.match(await p.innerText('#chainTime'), /^0:1[5-9] /)
  await p.selectOption('.chainRow .repeat', '2')
  assert.match(await p.innerText('#chainStatus'), /Keep selected/)
  await click('edit')
  await p.locator('[data-key="voice.formant"]').press('ArrowLeft')
  await p.click('[data-do="chain"]')
  await click('update')
  const edit = JSON.parse(await save())
  assert.deepEqual(edit.a, book.a)
  assert.equal(edit.b.scenes[0].score.voice.formant, 0.28)
  assert.equal(edit.selected, 1)
  assert.equal(edit.favourite, 1)
  await click('undo')
  assert.deepEqual(JSON.parse(await save()), { ...book, selected: 1 })
  await click('finishPair')
  await click('undertongue')
  await p.selectOption('#makePair', 'vowel')
  const vowel = JSON.parse(await save())
  assert.equal(vowel.a.scenes[0].score.voice.formant, 1)
  assert.equal(vowel.b.scenes[0].score.voice.formant, 0.29)
  await click('finishPair')
  await click('undertongue')
  await p.selectOption('#makePair', 'tight')
  const tight = JSON.parse(await save())
  assert.deepEqual(tight.a, vowel.a)
  assert.ok(tight.b.scenes[0].score.aux.chorus > 0)
  assert.deepEqual(errors, [])
  console.log(
    'Personal A/B · compared FX in playback, marked beat, restored both takes and notes, edited B, undid, checked Undertongue variants',
  )
} finally {
  await browser.close()
}
