// Exercise the long-song path in the actual offline build, including a
// pending seek and an export requested while later scenes are still rendering.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { unzipSync, strFromU8 } from 'fflate'
import { validateChain } from '../src/chain.ts'
import { undertongue } from '../src/undertongue.ts'

const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const p = await browser.newPage({ offline: true, acceptDownloads: true })
  p.setDefaultTimeout(100000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  const act = (name) => p.click('[data-arr="' + name + '"]')
  async function download(name) {
    const [dl] = await Promise.all([p.waitForEvent('download'), act(name)])
    assert.equal(await dl.failure(), null)
    return readFile(await dl.path())
  }
  const expected = undertongue()
  assert.deepEqual(validateChain(JSON.parse(await readFile('examples/Undertongue.chain.json', 'utf8'))), expected)
  await p.goto(pathToFileURL('Open Undertongue.html').href)
  await p.locator('#arrange[open]').waitFor()
  assert.equal(await p.inputValue('#chainName'), expected.name)
  const file = await download('save')
  assert.deepEqual(JSON.parse(file), expected)
  await act('new')
  await p.setInputFiles('#chainFile', {
    name: 'Undertongue.chain.json',
    mimeType: 'application/json',
    buffer: file,
  })
  await p.waitForFunction(() => document.querySelector('#chainName').value === 'Undertongue')
  await act('play')
  await p.waitForFunction(() => document.querySelector('#chainTime').innerText.includes('0:01 / 2:00'))
  assert.match(await p.innerText('#chainStatus'), /Rendering/)
  await p.locator('.chainTitle').nth(6).click()
  const wav = await download('wav')
  assert.ok((await p.innerText('#chainTime')).startsWith('1:'))
  await act('stop')
  const files = unzipSync(await download('zip'))
  const m = JSON.parse(strFromU8(files['manifest.json']))
  assert.equal(m.bars, 84)
  assert.equal(m.frames, 5759996)
  assert.deepEqual(JSON.parse(strFromU8(files['chain.json'])), expected)
  const pcm = (x) => Buffer.from(x.buffer, x.byteOffset + x.byteLength - m.frames * 4, m.frames * 4)
  const out = pcm(wav)
  assert.ok(out.equals(pcm(files[m.master.file])))
  const mix = new Float32Array(m.frames)
  for (const name of m.sumOrder) {
    const stem = pcm(files[name])
    for (let k = 0; k < mix.length; k++) mix[k] += stem.readFloatLE(4 * k)
  }
  let peak = 0
  for (let k = 0; k < mix.length; k++) peak = Math.max(peak, Math.abs(mix[k] - out.readFloatLE(4 * k)))
  assert.ok(peak <= 2e-6)
  assert.deepEqual(errors, [])
  console.log(
    expected.name,
    '· reopened, played and cued while rendering, full WAV and',
    m.sumOrder.length,
    'aligned stems · max error',
    peak,
  )
} finally {
  await browser.close()
}
