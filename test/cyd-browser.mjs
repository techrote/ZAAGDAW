import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { validate } from '../src/score.ts'

// Only the USB boundary is simulated. The offline editor handles the actual
// AudioWorklet clock, Write pass, lane drawing, score download and undo.
const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 850 },
    offline: true,
    acceptDownloads: true,
  })
  page.setDefaultTimeout(20000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    const usb = (window.usb = { requests: [], opens: [], closes: [], choices: 0 })
    const encoder = new TextEncoder()
    const decoder = new TextDecoder()
    const identity = {
      version: 1,
      deviceId: 'zaagdaw-xy',
      name: 'ZAAGDAW XY',
      firmware: 'CYD-R1',
      protocol: { id: 'webrack-control', version: 1 },
      ports: [{ id: 'xy', kind: 'event', direction: 'output', channels: 2 }],
      parameters: [],
      transports: ['serial-control'],
      capabilities: { notes: false, presets: false, state: false, telemetry: true },
    }
    let current = { x: 0.5, y: 0.5, down: false }
    const port = {
      async open(options) {
        usb.opens.push(options)
        this.readable = new ReadableStream({
          start(controller) {
            usb.send = (line) => controller.enqueue(encoder.encode(line))
          },
        })
        this.writable = new WritableStream({
          write(bytes) {
            const req = JSON.parse(decoder.decode(bytes))
            usb.requests.push(req)
            const payload = {
              hello: { protocol: 'webrack-control', version: 1 },
              'manifest/get': identity,
              'zaagdaw/axes': req.payload,
              'telemetry/get': current,
            }[req.type]
            if (!payload) throw Error('Unexpected serial request')
            usb.send(JSON.stringify({ version: 1, id: req.id, ok: true, payload }) + '\n')
          },
        })
      },
      async close() {
        usb.closes.push(!this.readable.locked && !this.writable.locked)
      },
    }
    Object.defineProperty(navigator, 'serial', {
      value: {
        requestPort: async () => {
          usb.choices++
          return port
        },
      },
    })
    usb.stroke = async (v1) => {
      // Keep feeding the held touch, as the hardware does. Split the ZXY
      // packet so the browser has to reassemble data across serial reads.
      for (let i = 0; i <= 16; i++) {
        const f = Math.min(1, i / 15)
        current = { x: 0.08 + 0.84 * f, y: 0.87 - 0.74 * f, down: i < 16 }
        if (v1)
          usb.send(JSON.stringify({ version: 1, id: 0, type: 'telemetry', ok: true, payload: current }) + '\n')
        else {
          usb.send('ZX')
          usb.send(
            'Y ' +
              Math.round(current.x * 4095) +
              ' ' +
              Math.round(current.y * 4095) +
              ' ' +
              Number(current.down) +
              '\r\n',
          )
        }
        await new Promise((resolve) => setTimeout(resolve, 22))
      }
    }
  })
  const click = (k) => page.click('[data-do="' + k + '"]')
  const ready = () =>
    page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Ready'))
  async function save() {
    await click('save')
    const [file] = await Promise.all([page.waitForEvent('download'), click('writeScore')])
    return validate(JSON.parse(await readFile(await file.path())))
  }
  await page.goto(pathToFileURL(process.argv[2] || 'ZAAGDAW.html').href)
  await ready()
  const before = await save()
  await click('cyd')
  assert.equal(await page.evaluate(() => window.usb.choices), 0)
  assert.equal(await page.inputValue('#cydMode'), 'zxy')
  await page.click('#cydConnect')
  await page.waitForFunction(() => window.usb.opens.length === 1)
  await page.click('#cydPanel [data-do="liveWrite"]')
  await page.waitForSelector('body.writing .mini-lane.tracing')
  await page.evaluate(() => window.usb.stroke(false))
  for (const key of ['tilt', 'grain']) await page.waitForSelector('[data-motion="' + key + '"] .writing-cell')
  assert.equal(await page.evaluate(() => window.usb.requests.length), 0)
  await page.click('#cydConnect')
  await page.waitForFunction(() => window.usb.closes.length === 1)
  assert.equal(await page.evaluate(() => window.usb.closes[0]), true)
  console.log('Input-only ZXY → Tilt and Grain in live Write, with no outbound serial messages')

  await page.selectOption('#cydX', 'drive')
  await page.selectOption('#cydY', 'flutter')
  await page.click('#cydFlipX')
  await page.selectOption('#cydMode', 'v1')
  assert.equal(await page.isDisabled('#cydConnect'), true)
  await page.check('#cydAllow')
  await page.click('#cydConnect')
  await page.waitForFunction(() => window.usb.requests.length >= 3)
  const handshake = await page.evaluate(() => window.usb.requests.slice(0, 3))
  assert.deepEqual(
    handshake.map((r) => r.type),
    ['hello', 'manifest/get', 'zaagdaw/axes'],
  )
  assert.deepEqual(handshake[2].payload, { x: 'Drive', y: 'Flutter' })
  await page.click('#cydDone')
  await page.evaluate(() => window.usb.stroke(true))
  for (const key of ['drive', 'flutter'])
    await page.waitForSelector('[data-motion="' + key + '"] .writing-cell')
  await click('cyd')
  await page.click('#cydConnect')
  await page.waitForFunction(() => window.usb.closes.length === 2)
  assert.deepEqual(await page.evaluate(() => window.usb.closes), [true, true])
  assert.equal(await page.isChecked('#cydAllow'), false)
  await page.click('#cydDone')
  await click('stop')
  await ready()
  const after = await save()
  assert.equal(after.revision, before.revision + 1)
  assert.deepEqual(after.voice, before.voice)
  for (const key of ['tilt', 'grain', 'drive', 'flutter']) {
    const points = after.hits.flatMap((h) => h.lanes?.[key]?.points ?? [])
    assert.ok(points.length >= 64 && Math.max(...points) - Math.min(...points) > 0.2, key + ' automation')
  }
  await click('undo')
  assert.deepEqual(await save(), before)
  await ready()
  await click('cyd')
  await page.click('#cydDrawMode')
  await page.selectOption('#cydLane', 'split')
  await page.selectOption('#cydMode', 'zxy')
  await page.click('#cydConnect')
  await page.waitForFunction(() => window.usb.opens.length === 3)
  await page.evaluate(() => window.usb.stroke(false))
  await page.click('#cydConnect')
  await page.waitForFunction(() => window.usb.closes.length === 3)
  await page.click('#cydDone')
  await ready()
  const traced = await save()
  assert.equal(traced.revision, before.revision + 1)
  assert.deepEqual(traced.voice, before.voice)
  const line = traced.hits[0].lanes.split.points
  assert.ok(
    line[Math.round(0.1 * (line.length - 1))] > 0.75 && line[Math.round(0.9 * (line.length - 1))] < 0.25,
  )
  assert.equal(traced.hits[1].lanes?.split, undefined)
  console.log('Stopped transport, USB position mapped to beat time and height to Split passed')
  assert.deepEqual(errors, [])
  console.log('WebRACK v1 identity, axis echo, closed-panel telemetry, four saved lanes and one undo passed')
} finally {
  await browser.close()
}
