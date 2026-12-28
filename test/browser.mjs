// npm run build && npm run ui:test. Point BROWSER at a Playwright Chromium
// channel (e.g. msedge) to use a different installed browser. No local server.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { strFromU8, unzipSync } from 'fflate'
import { create, curves, lanes, validate } from '../src/score.ts'
import { render, printRange, slice } from '../src/engine.ts'

function pcm(bytes, sr) {
  const file = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  assert.equal(file.toString('ascii', 0, 4), 'RIFF')
  assert.equal(file.readUInt32LE(4) + 8, file.length)
  assert.equal(file.toString('ascii', 8, 12), 'WAVE')
  const chunks = new Map()
  for (let i = 12; i < file.length;) {
    const size = file.readUInt32LE(i + 4)
    chunks.set(file.toString('ascii', i, i + 4), file.subarray(i + 8, i + 8 + size))
    i += 8 + size + (size & 1)
  }
  const fmt = chunks.get('fmt '),
    raw = chunks.get('data')
  assert.equal(fmt.readUInt16LE(0), 3)
  assert.equal(fmt.readUInt16LE(2), 1)
  assert.equal(fmt.readUInt32LE(4), sr)
  assert.equal(fmt.readUInt16LE(14), 32)
  assert.ok(chunks.has('id3 ') && chunks.has('LIST'))
  assert.equal(chunks.get('fact').readUInt32LE() * 4, raw.length)
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
}
function compare(label, actual, expected, tolerance = 2e-6) {
  assert.equal(actual.length, expected.length, label + ' frame count')
  let peak = 0
  for (let i = 0; i < actual.length; i++) peak = Math.max(peak, Math.abs(actual[i] - expected[i]))
  assert.ok(peak <= tolerance, label + ' peak difference ' + peak)
  return peak
}
function checkPack(bytes, score, r, mix) {
  const files = unzipSync(bytes)
  const m = JSON.parse(strFromU8(files['manifest.json']))
  assert.deepEqual(JSON.parse(strFromU8(files[m.score])), score)
  assert.ok(m.returnBar && m.frames === mix.length && m.loopFrames === r.out.length)
  assert.equal(m.sampleRate, score.sr)
  assert.match(strFromU8(files['Read me.txt']), /pre-master/i)
  const read = (path) => pcm(files[path], score.sr)
  compare('ZIP vs scene WAV', read(m.master.file), mix, 0)
  const sum = new Float32Array(m.frames)
  for (const lane of lanes) {
    const { stem, gain } = m.stems[lane]
    assert.equal(gain, score.levels[lane])
    if (!stem) {
      assert.ok(r.stems[lane].every((v) => !v))
      continue
    }
    const x = read(stem)
    compare(lane, x, printRange(r.stems[lane], score, true))
    for (let i = 0; i < sum.length; i++) sum[i] += gain * x[i]
  }
  compare('ZIP stem sum', sum, read(m.preMaster.file), 0)
}

const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const page = await browser.newPage({
    offline: true,
    acceptDownloads: true,
    viewport: { width: 1440, height: 950 },
  })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push('Network request ' + r.url())
  })

  // Tap the actual output in parallel. Muted Chromium still runs the audio
  // graph. A moving cursor or a meter drawn from cached PCM cannot pass.
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (to, ...args) {
      const link = connect.call(this, to, ...args)
      if (to === this.context.destination && this.context instanceof AudioContext) {
        const tap = this.context.createAnalyser()
        connect.call(this, tap)
        const buffer = new Float32Array(tap.fftSize)
        window.outputActive = () => {
          tap.getFloatTimeDomainData(buffer)
          return buffer.some((x) => Math.abs(x) > 0.0001)
        }
      }
      return link
    }
  })
  const cmd = (name) => page.locator('[data-do="' + name + '"]')
  const click = (name) => cmd(name).click()
  const key = (name) => page.locator('[data-key="' + name + '"]')
  const ready = () =>
    page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Ready'))
  const output = (active) =>
    page.waitForFunction((x) => window.outputActive?.() === x, active, { timeout: 3000 })
  const seeked = (position) =>
    page.waitForFunction((x) => document.querySelector('#position').textContent === x, position, {
      timeout: 2000,
    })
  async function download(name) {
    const [file] = await Promise.all([page.waitForEvent('download'), click(name)])
    assert.equal(await file.failure(), null)
    return { name: file.suggestedFilename(), buffer: await readFile(await file.path()) }
  }
  async function load(name, file, mimeType) {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click(name)])
    await chooser.setFiles({ ...file, mimeType })
  }
  async function print(name, extra = false) {
    await ready()
    await click('export')
    if (extra) await page.check('#extra')
    return download(name)
  }
  await page.goto(pathToFileURL('ZAAGDAW.html').href)
  await ready()
  await page.evaluate(() => document.fonts.ready.then(() => true))
  assert.equal(await page.locator('[data-event]').count(), 16)
  const original = create()
  const baseline = compare('48 kHz mix', pcm((await print('wav')).buffer, original.sr), render(original).out)
  console.log('48 kHz offline scene vs Node · maximum absolute difference', baseline)

  await click('capture')
  const dial = key('voice.sweep')
  const before = Number(await dial.inputValue())
  const { x, y, width, height } = await dial.boundingBox()
  await page.mouse.move(x + width / 2, y + height / 2)
  await page.mouse.down()
  await page.mouse.move(x + width / 2, y + height / 2 + 56, { steps: 9 })
  await page.mouse.up()
  await ready()
  const punch = Number(await dial.inputValue())
  assert.ok(punch < before - 0.1, 'Vertical dial drag should lower Punch')
  await page.locator('[data-event="1"]').dblclick()
  await output(true)
  await output(false)
  console.log('Vertical dial drag and double-click hit audition passed')

  await click('scope:hit')
  await click('curve:open')
  await click('curve:dip')
  await ready()
  await click('event:2')
  const action = key('hits.2.action')
  await action.selectOption('upper')
  await click('undo')
  assert.equal(await action.inputValue(), original.hits[2].action)
  await click('redo')
  assert.equal(await action.inputValue(), 'upper')
  await click('hitEdit')
  await key('hits.2.repeats').selectOption('6')
  await click('close')
  await ready()

  await click('play')
  await output(true)
  await page.waitForFunction(() => document.querySelector('#position').textContent !== '01.1.00')
  await key('bpm').fill('193')
  await key('bpm').press('Tab')
  await ready()
  await click('export')
  await key('sr').selectOption('44100')
  await click('close')
  await ready()
  for (const name of ['a', 'b', 'a', 'b']) await click(name)
  await output(true)
  await click('play')
  await output(false)
  await click('bar:1')
  await seeked('02.1.00')
  await click('restart')
  await seeked('01.1.00')
  await click('range:hit')
  await click('loop')
  await click('play')
  await output(true)
  await page.waitForSelector('[data-do="play"].playing', { state: 'detached' })
  await output(false)
  await click('loop')
  await click('range:scene')
  await click('play')
  await output(true)
  await click('stop')
  await output(false)
  await seeked('01.1.00')
  console.log('Transport, tempo, sample rate, A/B, seek and single-pass playback passed')

  await click('save')
  await page.fill('#name', 'QA phrase · 193')
  const saved = await download('writeScore')
  const score = validate(JSON.parse(saved.buffer.toString()))
  assert.equal(score.voice.sweep, punch)
  assert.deepEqual(score.hits[1].curve, curves.dip)
  assert.equal(score.hits[2].action, 'upper')
  assert.equal(score.hits[2].repeats, 6)
  assert.equal(score.sr, 44100)
  assert.equal(score.bpm, 193)
  await page.selectOption('#preset', create(2).name)
  await ready()
  assert.equal(await key('bpm').inputValue(), String(create(2).bpm))
  await load('open', saved, 'application/json')
  await page.waitForFunction(
    (name) => document.querySelector('.session strong').textContent === name,
    score.name,
  )
  await ready()
  await click('save')
  assert.deepEqual(JSON.parse((await download('writeScore')).buffer.toString()), score)
  const r = render(score)
  await click('event:2')
  await click('a') // A is still the 48 kHz snapshot. Downloads must stay on B.
  const hit = await print('hitWav')
  compare('single hit', pcm(hit.buffer, score.sr), slice(r.out, score, 2, 3))
  await click('tab:mixer')
  await click('solo:front')
  const mix = pcm((await print('wav', true)).buffer, score.sr)
  const delta = compare('44.1 kHz mix with return', mix, printRange(r.out, score, true))
  checkPack((await print('zip', true)).buffer, score, r, mix)
  console.log(
    'JSON round trip, selected hit, ZIP reconstruction and 44.1 kHz return vs Node · maximum absolute difference',
    delta,
  )
  await click('solo:front')
  await click('b')
  await load('sample', hit, 'audio/wav')
  await page.waitForFunction(() => document.querySelector('[data-key="hits.2.source"]').value === 'sample')
  await ready()
  await click('save')
  const sampled = validate(JSON.parse((await download('writeScore')).buffer.toString()))
  assert.ok(sampled.clip?.data && sampled.hits[2].source === 'sample')
  console.log('Local WAV re-import and embedded sample passed')

  await page.selectOption('#bars', '16')
  await ready()
  assert.equal(await page.locator('.track-row').count(), 4)
  assert.equal(await page.locator('.step').count(), 64)
  await click('event:48')
  assert.equal(await page.locator('.step.selected').getAttribute('data-event'), '48')
  const tabs = ['voice', 'drive', 'chords', 'support', 'routes', 'mixer', 'fill', 'lab']
  for (const width of [1280, 393, 320]) {
    await page.setViewportSize({ width, height: 850 })
    for (const tab of tabs) {
      await click('tab:' + tab)
      assert.ok(await cmd('tab:' + tab).evaluate((el) => el.classList.contains('active')))
      assert.ok(await page.locator('#panel h2').first().isVisible())
      const size = await page.evaluate(() =>
        Math.max(document.body.scrollWidth, document.documentElement.scrollWidth),
      )
      assert.ok(size <= width, tab + ' overflowed ' + width + ' px viewport to ' + size + ' px')
    }
  }
  await page.setViewportSize({ width: 1280, height: 900 })
  await click('trial:handover')
  await ready()
  await click('blind')
  await ready()
  assert.equal(await page.locator('.step').count(), 0)
  await click('stimulus:1')
  await ready()
  await click('blind')
  assert.equal(await page.locator('.step').count(), 16)
  await click('favorite')
  await page.fill('#feedback', 'Give the reply a beat at the end')
  await click('keep')
  await page.locator('header [data-do="library"]').click()
  assert.match(await page.locator('.fav').textContent(), /Give the reply/)
  await click('recall:0')
  await ready()
  await click('tab:chords')
  await click('pin')
  await click('propose')
  await ready()
  assert.equal(await cmd('pin').textContent(), 'Unpin keys')
  await click('tab:routes')
  await click('solo:key1')
  await click('play')
  await output(true)
  await click('stop')
  await page.locator('#solo').click()
  await click('tab:fill')
  await click('trick:break')
  await ready()
  assert.equal(await page.locator('[data-event="15"] small').textContent(), 'Rest')
  console.log('Hidden take, favourite, chord pin, key solo and swerve passed')
  assert.deepEqual(errors, [])
  console.log('All eight tabs fit 1280, 393 and 320 px · no network requests or browser errors')
} finally {
  await browser.close()
}
