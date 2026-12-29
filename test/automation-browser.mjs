import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { render } from '../src/engine.ts'
import { validate } from '../src/score.ts'
import { keys } from '../src/parameters.ts'
import { midiFile } from '../src/midiFile.ts'

const chrome = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const p = await chrome.newPage({
    viewport: { width: 1440, height: 960 },
    offline: true,
    acceptDownloads: true,
  })
  p.setDefaultTimeout(15000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript(() => {
    const input = { id: 'in', name: 'Pad', state: 'connected', open: async () => {}, close: async () => {} }
    const output = { ...input, id: 'out', name: 'Rack', send: (data) => window.sent.push(data) }
    window.sent = []
    window.connected = 0
    window.receive = (data) => input.onmidimessage({ data: Uint8Array.from(data) })
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      value: async ({ sysex }) => {
        if (sysex) throw new Error('Unnecessary SysEx')
        window.connected++
        return { inputs: new Map([['in', input]]), outputs: new Map([['out', output]]) }
      },
    })
  })
  const click = (key) => p.click('[data-do="' + key + '"]')
  const ready = () => p.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Ready'))
  async function download(id) {
    const [file] = await Promise.all([p.waitForEvent('download'), click(id)])
    return readFile(await file.path())
  }
  async function save() {
    await click('save')
    return validate(JSON.parse(await download('writeScore')))
  }
  await p.goto(pathToFileURL(process.argv[2] || 'ZAAGDAW.html').href)
  await ready()
  const initial = await save(),
    printed = render(initial)
  assert.deepEqual(await p.locator('#inkPick option').evaluateAll((opts) => opts.map((o) => o.value)), keys)
  await click('tab:support')
  for (const key of ['pluck', 'pad', 'sub', 'tick']) {
    const wav = await download('stemWav:' + key)
    const data = printed.stems[key]
    assert.ok(wav.subarray(-data.byteLength).equals(Buffer.from(data.buffer)), key)
  }
  await click('export')
  const mid = await download('midiFile')
  assert.ok(mid.equals(midiFile(initial)) && mid.readUInt16BE(10) === 5)
  console.log('Four individual Support downloads equal the rendered stems, MIDI file matches all five tracks')
  await click('tab:voice')
  await click('details')
  await click('editLane:pulseRatio')
  assert.equal(await p.inputValue('#inkPick'), 'pulseRatio')
  assert.equal(await p.locator('dialog:visible').count(), 0)
  await click('editLane:grain')
  assert.equal(await p.inputValue('#inkPick'), 'grain')
  await click('keepLane:grain')
  await p.selectOption('#pinLane', 'pressure')
  await click('editLane:chorusRate')
  await p.fill('[data-ink-end="1"]', '4.5')
  await p.press('[data-ink-end="1"]', 'Enter')
  await p.waitForFunction(() => document.querySelector('[data-ink-key="chorusRate"] .ink-chip.ink-local'))
  await p.selectOption('#inkPick', 'whistle')
  await p.selectOption('[data-ink-shape]', 'flick')
  await click('pinDrawn')
  const lane = (key) => p.locator('[data-motion="' + key + '"] [data-motion-at="0"]')
  const height = () => lane('grain').evaluate((el) => el.getBoundingClientRect().height)
  const grip = p.locator('[data-size-lane=grain]').first()
  await click('locate')
  await grip.click()
  assert.equal(await height(), 76)
  await grip.press('ArrowDown')
  assert.equal(await height(), 84)
  const prefix = await save()
  assert.ok(Math.abs(0.1 + 5.9 * prefix.hits[0].lanes.chorusRate.points.at(-1) - 4.5) < 1e-6)
  assert.ok(Math.max(...prefix.hits[0].lanes.whistle.points) < 0.34)
  await click('locate')
  for (const key of ['grain', 'pressure']) {
    const el = lane(key)
    await el.scrollIntoViewIfNeeded()
    const b = await el.boundingBox()
    await p.mouse.move(b.x + 5, b.y + b.height - 5)
    await p.mouse.down()
    await p.mouse.move(b.x + b.width - 4, b.y + 5, { steps: 9 })
    await p.mouse.up()
  }
  const drawn = await save()
  for (const key of ['grain', 'pressure']) assert.ok(drawn.hits[0].lanes[key].points.length >= 64)
  assert.deepEqual(drawn.voice, initial.voice)
  await p.locator('.lead-moves button').filter({ hasText: 'Krach roll' }).click()
  const roll = await save()
  for (const key of ['rate', 'grain', 'flutter']) assert.ok(roll.hits[0].lanes[key].points.length)
  assert.deepEqual(roll.hits[0].lanes.pressure, drawn.hits[0].lanes.pressure)
  await click('undo')
  assert.deepEqual(await save(), drawn)
  await ready()
  await click('export')
  const wav = await download('wav'),
    pcm = render(drawn).out
  assert.ok(wav.subarray(-pcm.byteLength).equals(Buffer.from(pcm.buffer)))
  await p.reload()
  await ready()
  for (const key of ['grain', 'pressure', 'whistle', 'chorusRate']) assert.equal(await lane(key).count(), 1)
  assert.equal(await height(), 84)
  await click('locate')
  await lane('grain').click({ button: 'right' })
  const cleared = await save()
  assert.equal(cleared.hits[0].lanes.grain, undefined)
  assert.deepEqual(cleared.hits[0].lanes.pressure, drawn.hits[0].lanes.pressure)
  await click('undo')
  await click('pinLane:pressure')
  assert.equal(await lane('pressure').count(), 0)
  assert.deepEqual(await save(), drawn)
  console.log(
    'Lane stacks, units, coordinated overlays, undo, scene PCM, saved drawings and pin preferences passed',
  )
  await click('midi')
  assert.equal(await p.evaluate(() => window.connected), 0)
  await p.click('#midiConnect')
  await p.selectOption('#midiInputMode', 'pads')
  await p.selectOption('#midiInput', 'in')
  await p.selectOption('#midiOutput', 'out')
  await p.selectOption('#midiTarget', 'tilt')
  await p.click('#midiLearn')
  await p.evaluate(() => window.receive([0xb0, 24, 11]))
  await p.selectOption('#midiMode', 'hits')
  await p.selectOption('#midiLane', 'whistle')
  await p.click('#midiDone')
  await p.evaluate(() => window.receive([0xb0, 24, 91]))
  await p.waitForFunction(
    () => Math.abs(document.querySelector('[data-key="voice.tilt"]').valueAsNumber - 91 / 127) < 0.005,
  )
  await ready()
  await p.evaluate(() => window.receive([0x90, 38, 100]))
  await p.waitForSelector('[data-event="2"].selected')
  await click('stop')
  await click('play')
  await p.waitForFunction(
    () => window.sent.some((m) => m[0] === 144) && window.sent.some((m) => m[0] === 176 && m[1] === 74),
  )
  await p.waitForSelector('.mini-lane.tracing')
  await click('stop')
  await p.waitForFunction(() => window.sent.some((m) => m[0] === 128))
  await click('midi')
  await p.click('#midiPanic')
  assert.equal(await p.inputValue('#midiOutput'), '')
  await p.click('#midiConnect')
  assert.equal(await p.locator('body.midi-active').count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'Simulated Web MIDI permission, pad trigger, learned dial, note on/off, CC output and disconnect passed',
  )
} finally {
  await chrome.close()
}
