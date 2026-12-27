// Run against the built, standalone file. Browser downloads stay in the temporary context.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { chromium } from 'playwright-core'
import { songs, songs04, voiceOn04 } from '../src/songs.ts'

// Same 0.4 float PCM references as test/legacy.test.ts.
const hashes = [
  'd260bbe77406da0cc1c336697d860970fc2207cad0ddd31f2d10ec42164688f9',
  '71b41a5b513cfd086061c6c4e92f86f8d5345f672fd58946178b4981ee60bc07',
]

// Original 0.5 performance and voice-only controls, measured from the shipped WAVs.
const performanceHashes = [
  '63c696beb358871ad49eca360272d76916d89d746ccc3c5b279069a0452e8a2a',
  'a56f3fd69230c375d8747744313ea4f269c6719eb406531dcb8c4d66021d702a',
]
const voiceHashes = [
  '6a5dc917207d252c93c3999c07208866ec77b5cbbacdcd4c27bd0e5da0bce8c8',
  'd688ac2af87c1d0b0522589937ac9ef04633f4a9e9809b07629c304c9727e40f',
]
const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const page = await browser.newPage({
    offline: true,
    acceptDownloads: true,
    viewport: { width: 1440, height: 950 },
  })
  page.setDefaultTimeout(90000)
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
  async function checkScore(chain, file) {
    const actual = JSON.parse((file || (await download('save'))).buffer)
    assert.ok(isDeepStrictEqual(actual, chain), 'Different score for ' + chain.name)
  }
  async function checkWav(chain, expectedHash) {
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
    if (expectedHash) {
      const hash = createHash('sha256')
        .update(buffer.subarray(pos + 8))
        .digest('hex')
      assert.equal(hash, expectedHash, name + ' differs from its original PCM')
    }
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
    await checkScore(bank[i])
    await checkWav(bank[i], performanceHashes[i])
    await page.waitForFunction(() => document.querySelector('#pairNote').textContent === 'LEVEL MATCHED')
    const range = page.locator('#pairRange')
    const position = () => page.locator('#chainNeedle').evaluate((x) => parseFloat(x.style.left))
    const lengths = bank[i].scenes.map(
      ({ score, repeat }) => repeat * Math.round((score.hits.length * score.sr * 60) / score.bpm),
    )
    const total = lengths.reduce((a, b) => a + b)
    const home = bank[i].scenes.at(-1).score
    const starts = [
      0,
      0,
      lengths[0] + lengths[1],
      total - lengths.at(-1) - Math.round((8 * 60 * home.sr) / home.bpm),
    ]
    for (const id of [1, 2, 3, 0]) {
      await range.selectOption(String(id))
      assert.equal(await range.inputValue(), String(id))
      const percent = (100 * starts[id]) / total
      assert.ok(Math.abs((await position()) - percent) < 0.01, bank[i].name + ' loop ' + id + ' start')
    }
    await rows.nth(1).locator('.chainTitle').click()
    await act('play')
    const t = await position()
    assert.ok(t > 10)
    await act('takeA')
    assert.ok((await position()) >= t - 0.1)
    const old = songs04()[i]
    old.name += ' · 0.4'
    await checkScore(old)
    await checkWav(old, hashes[i])
    await act('takeC')
    assert.ok((await position()) > t)
    const control = voiceOn04(i)
    await checkScore(control)
    await checkWav(control, voiceHashes[i])
    await act('takeB')
    assert.ok((await position()) > t)
    await checkScore(bank[i])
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
  await checkScore(bank[0])
  await act('update')
  assert.equal(await page.locator('#chainPair').isVisible(), false)
  const saved = await download('save')
  await checkScore(expected, saved)
  await checkWav(expected)
  await page.reload()
  await open()
  await checkScore(expected)
  await act('song1')
  await page.setInputFiles('#chainFile', { ...saved, mimeType: 'application/json' })
  await page.waitForFunction((name) => document.querySelector('#chainName').value === name, expected.name)
  await checkScore(expected)
  assert.deepEqual(errors, [])
  console.log(
    'Offline songs, matched A/B/C, four ranges, exact 0.4 and 0.5 audio, row update, autosave and JSON reload passed',
  )
} finally {
  await browser.close()
}
