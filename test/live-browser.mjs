import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { render } from '../src/engine.ts'
import { validate } from '../src/score.ts'

const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const p = await browser.newPage({
    viewport: { width: 1450, height: 960 },
    offline: true,
    acceptDownloads: true,
  })
  p.setDefaultTimeout(16000)
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 180))
  })
  await p.addInitScript(() => {
    window.prints = 0
    const post = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (...args) {
      if (args[0].score) window.prints++
      return post.apply(this, args)
    }
    const connect = AudioWorkletNode.prototype.connect
    AudioWorkletNode.prototype.connect = function (...args) {
      const meter = this.context.createAnalyser()
      meter.fftSize = 4096
      connect.call(this, meter)
      const x = new Float32Array(meter.fftSize)
      window.level = () => {
        meter.getFloatTimeDomainData(x)
        return x.reduce((a, b) => Math.max(a, Math.abs(b)), 0)
      }
      return connect.apply(this, args)
    }
    const input = { id: 'in', name: 'Keys', state: 'connected', open: async () => {}, close: async () => {} }
    window.receive = (...data) => input.onmidimessage({ data: Uint8Array.from(data) })
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      value: async () => ({ inputs: new Map([['in', input]]), outputs: new Map() }),
    })
  })
  const click = (k) => p.click('[data-do="' + k + '"]')
  const ready = () => p.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Ready'))
  async function download(k) {
    const [file] = await Promise.all([p.waitForEvent('download'), click(k)])
    return readFile(await file.path())
  }
  async function save() {
    await click('save')
    return validate(JSON.parse(await download('writeScore')))
  }
  const prints = () => p.evaluate(() => window.prints)
  const sounding = () => p.waitForFunction(() => window.level?.() > 0.005)
  const silent = () => p.waitForFunction(() => window.level?.() === 0)
  await p.goto(pathToFileURL(process.argv[2] || 'ZAAGDAW.html').href)
  await ready()
  const before = await save()
  await click('midi')
  await p.click('#midiConnect')
  await p.selectOption('#midiInput', 'in')
  await p.selectOption('#midiTarget', 'drive')
  await p.click('#midiLearn')
  await p.evaluate(() => window.receive(176, 21, 11))
  await p.click('#midiDone')
  await p.evaluate(() => window.receive(144, 36, 109))
  await sounding()
  await p.evaluate(() => {
    window.receive(176, 64, 127)
    window.receive(128, 36, 0)
  })
  await p.waitForTimeout(210)
  assert.ok(await p.evaluate(() => window.level() > 0.001))
  await p.evaluate(() => window.receive(176, 64, 0))
  await silent()
  await p.keyboard.down('s')
  await sounding()
  await p.keyboard.up('s')
  await silent()
  console.log('Real offline AudioWorklet output on MIDI, sustain, release and typing keyboard passed')
  await click('live')
  await click('midi')
  await p.selectOption('#midiInputMode', 'cc')
  await p.click('#midiDone')
  assert.equal(await p.locator('[data-do="live"]').getAttribute('aria-pressed'), 'true')
  await p.evaluate(() => window.receive(144, 36, 109))
  await p.waitForTimeout(110)
  assert.equal(await p.evaluate(() => window.level()), 0)
  const count = await prints()
  await click('liveWrite')
  await sounding()
  await p.waitForFunction(() => document.querySelector('.mini-lane.tracing'))
  await p.evaluate(async () => {
    for (let i = 0; i < 18; i++) {
      window.receive(176, 21, 10 + i * 6)
      await new Promise((resolve) => setTimeout(resolve, 29))
    }
  })
  const dial = p.locator('.dial input[data-key="voice.grain"]')
  const box = await dial.boundingBox()
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await p.mouse.down()
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 75, { steps: 14 })
  await p.mouse.up()
  await p.waitForSelector('[data-motion="grain"] .mini-lane.writing-cell')
  assert.equal(await prints(), count)
  await click('stop')
  await ready()
  assert.equal(await prints(), count + 1)
  const written = await save()
  assert.deepEqual(written.voice, before.voice)
  assert.ok(written.hits.some((h) => h.lanes?.grain))
  assert.ok(written.hits.filter((h) => h.lanes?.drive).length > 1)
  assert.equal(written.revision, before.revision + 1)
  await click('export')
  const out = render(written).out,
    wav = await download('wav')
  assert.ok(Buffer.from(out.buffer).equals(wav.subarray(-out.byteLength)))
  await click('undo')
  assert.deepEqual(await save(), before)
  await ready()
  console.log('CC and mouse recorded in one pass without worker submissions, one undo and exact final WAV')
  await p.selectOption('#liveStyle', 'latch')
  await click('cyd')
  await p.click('#cydPanel [data-do=liveWrite]')
  const pad = await p.locator('#cydPad').boundingBox()
  await p.mouse.move(pad.x + pad.width * 0.1, pad.y + pad.height * 0.2)
  await p.mouse.down()
  await p.mouse.move(pad.x + pad.width * 0.88, pad.y + pad.height * 0.76, { steps: 14 })
  await p.mouse.up()
  await p.waitForTimeout(630)
  await p.click('#cydPanel [data-do=liveWrite]')
  await p.click('#cydDone')
  await click('stop')
  await ready()
  const xy = await save()
  assert.ok(xy.hits.filter((h) => Object.keys(h.lanes || {}).length >= 2).length >= 2)
  assert.deepEqual(xy.voice, before.voice)
  await click('liveHold')
  await sounding()
  const n = await prints()
  await p.evaluate(() => {
    window.receive(176, 21, 76)
    window.receive(176, 21, 71)
  })
  await p.waitForTimeout(340)
  assert.equal(await prints(), n)
  await click('livePanic')
  await silent()
  await ready()
  const patch = await save()
  assert.ok(Math.abs(patch.voice.drive - 71 / 127) < 0.002)
  await click('live')
  await p.reload()
  await ready()
  assert.deepEqual(await save(), patch)
  assert.deepEqual(errors, [])
  console.log('Latched XY, live shared patch edits, panic and reopen passed')
} finally {
  await browser.close()
}
