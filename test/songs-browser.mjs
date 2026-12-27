// Run against the built, standalone file. Browser downloads stay in the temporary context.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { songs, priorSongs } from '../src/songs.ts'

const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const page = await browser.newPage({
    offline: true,
    acceptDownloads: true,
    viewport: { width: 1440, height: 950 },
  })
  page.setDefaultTimeout(30000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const dialog = page.locator('#arrange')
  const rows = dialog.locator('.chainRow')
  const act = (action) => dialog.locator('[data-arr="' + action + '"]').click()
  const ready = () =>
    page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Ready'))
  async function open() {
    await ready()
    await page.click('[data-do="chain"]')
    await dialog.waitFor()
  }
  async function download(action) {
    const [file] = await Promise.all([page.waitForEvent('download'), act(action)])
    assert.equal(await file.failure(), null)
    return { name: file.suggestedFilename(), buffer: await readFile(await file.path()) }
  }
  async function checkWav(chain) {
    const { name, buffer } = await download('wav')
    const frames = chain.scenes.reduce(
      (n, { score, repeat }) => n + repeat * Math.round((score.hits.length * score.sr * 60) / score.bpm),
      0,
    )
    assert.equal(name, chain.name + '.wav')
    assert.equal(buffer.toString('ascii', 0, 4), 'RIFF')
    assert.equal(buffer.readUInt32LE(24), chain.scenes[0].score.sr)
    let pos = 12
    while (pos + 8 <= buffer.length && buffer.toString('ascii', pos, pos + 4) !== 'data') {
      const n = buffer.readUInt32LE(pos + 4)
      pos += 8 + n + (n & 1)
    }
    assert.ok(pos + 8 <= buffer.length, 'Missing WAV data')
    assert.equal(buffer.readUInt32LE(pos + 4), frames * 4)
    assert.equal(buffer.length, pos + 8 + frames * 4)
    console.log(name, frames, 'frames')
  }

  await page.goto(pathToFileURL('ZAAGDAW.html').href)
  await open()
  const bank = songs()
  assert.deepEqual(
    bank.map((c) => c.name),
    ['Velvet Teeth', 'Low Tide Radio'],
  )
  for (const i of [1, 0]) {
    await act('song' + i)
    assert.equal(await page.inputValue('#chainName'), bank[i].name)
    assert.equal(await rows.count(), bank[i].scenes.length)
    assert.deepEqual(JSON.parse((await download('save')).buffer), bank[i])
    await checkWav(bank[i])
    await page.waitForFunction(() => document.querySelector('#pairNote').textContent === 'LEVEL MATCHED')
    await rows.nth(1).locator('.chainTitle').click()
    await act('play')
    const position = () => page.locator('#chainNeedle').evaluate((x) => parseFloat(x.style.left))
    const t = await position()
    assert.ok(t > 10)
    await act('takeA')
    assert.ok((await position()) >= t - 0.1)
    const old = priorSongs()[i]
    old.name += ' · 0.3'
    assert.deepEqual(JSON.parse((await download('save')).buffer), old)
    await checkWav(old)
    await act('takeB')
    assert.ok((await position()) > t)
    assert.deepEqual(JSON.parse((await download('save')).buffer), bank[i])
    await act('stop')
  }

  // Edit a row that carries into its neighbour. Protect the whole
  // chain until Update, including the independent reprise of this scene.
  const expected = structuredClone(bank[0])
  const score = expected.scenes[1].score
  await rows.nth(1).locator('[data-arr="edit"]').click()
  await dialog.waitFor({ state: 'hidden' })
  await ready()
  const tempo = page.locator('[data-key="bpm"]')
  assert.equal(await tempo.inputValue(), String(score.bpm))
  score.bpm = 193
  score.revision++
  await tempo.fill(String(score.bpm))
  await tempo.press('Tab')
  await open()
  assert.deepEqual(JSON.parse((await download('save')).buffer), bank[0])
  await act('update')
  assert.equal(await page.locator('#chainPair').isVisible(), false)
  const saved = await download('save')
  assert.deepEqual(JSON.parse(saved.buffer), expected)
  await checkWav(expected)
  await page.reload()
  await open()
  assert.deepEqual(JSON.parse((await download('save')).buffer), expected)
  await act('song1')
  await page.setInputFiles('#chainFile', { ...saved, mimeType: 'application/json' })
  await page.waitForFunction((name) => document.querySelector('#chainName').value === name, expected.name)
  assert.deepEqual(JSON.parse((await download('save')).buffer), expected)
  assert.deepEqual(errors, [])
  console.log('Offline songs, matched A/B in place, row update, WAV length, autosave and JSON reload passed')
} finally {
  await browser.close()
}
