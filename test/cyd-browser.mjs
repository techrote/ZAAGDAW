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
      firmware: 'CYD-R2',
      extensions: ['zaagdaw/feedback', 'zaagdaw/appearance'],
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
              'manifest/get': usb.legacy ? { ...identity, firmware: 'CYD-R1', extensions: [] } : identity,
              'zaagdaw/axes': req.payload,
              'zaagdaw/feedback': { fps: 24, samples: 80 },
              'zaagdaw/appearance': { applied: true },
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
  const appearance = (colors, rotation = 0, invert = false) =>
    page.waitForFunction(
      (expected) => {
        const packet = window.usb.requests.findLast((r) => r.type === 'zaagdaw/appearance')
        return packet && JSON.stringify(packet.payload) === JSON.stringify(expected)
      },
      { rotation, invert, colors },
    )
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
  assert.equal(await page.isVisible('#cydFx'), false)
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
  assert.equal(await page.inputValue('#cydFx'), '0')
  assert.equal(await page.isChecked('#cydNative'), true)
  assert.equal(await page.isChecked('#cydInvert'), false)
  await page.selectOption('#cydFx', '3')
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
  await appearance(['#b7e9ff', '#455bda', '#060516', '#d74b18', '#ffec99'])
  await page.click('#cydDone')
  await page.evaluate(() => window.usb.stroke(true))
  for (const key of ['drive', 'flutter'])
    await page.waitForSelector('[data-motion="' + key + '"] .writing-cell')
  await page.waitForFunction(() => {
    const frames = window.usb.requests.filter((r) => r.type === 'zaagdaw/feedback').map((r) => r.payload)
    return (
      frames.some((f) => f.flags === 11 && f.fx === 3 && f.level > 0) &&
      new Set(frames.map((f) => f.phase)).size > 1
    )
  })
  await click('cyd')
  await page.selectOption('#cydFx', '2')
  await page.waitForFunction(() =>
    window.usb.requests.some((r) => r.type === 'zaagdaw/feedback' && r.payload.fx === 2),
  )
  await appearance(['#c1ffde', '#1ed398', '#050820', '#6331bb', '#f095ff'])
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
  assert.equal(await page.isVisible('#cydFx'), false)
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
  await click('cyd')
  await page.selectOption('#cydMode', 'v1')
  await page.click('#cydDrawMode')
  await page.check('#cydAllow')
  await page.click('#cydConnect')
  await page.waitForFunction(() =>
    window.usb.requests.some(
      (r) => r.type === 'zaagdaw/feedback' && (r.payload.flags & 7) === 4 && r.payload.phase === 0,
    ),
  )
  console.log('R2 visual feedback followed live Write, beat phase, meter, FX changes and stopped Draw beat')
  await page.selectOption('#cydFx', '0')
  await appearance([])
  await page.selectOption('#cydRotation', '1')
  await page.check('#cydInvert')
  await appearance([], 1, true)
  await page.click('[data-cyd-gradient="Ember"]')
  assert.equal(await page.isChecked('#cydNative'), false)
  await page.fill('#cydStop0', '#fedcba')
  await page.fill('#cydHex2', '11223F')
  const custom = ['#fedcba', '#ec7521', '#11223f', '#ce1849', '#ffb48a']
  await appearance(custom, 1, true)
  await page.fill('#cydHex2', 'broken')
  await page.press('#cydHex2', 'Enter')
  assert.equal(await page.inputValue('#cydHex2'), '#11223f')
  await page.click('#cydReverse')
  await appearance(custom.reverse(), 1, true)
  await page.click('#cydStore')
  await page.fill('#cydHue', '120')
  await appearance(
    custom.map((c) => '#' + c.slice(5) + c.slice(1, 5)),
    1,
    true,
  )
  await page.fill('#cydLight', '50')
  assert.equal(await page.inputValue('#cydHex2'), '#200911')
  await page.fill('#cydHue', '0')
  await page.fill('#cydLight', '100')
  await appearance(custom, 1, true)
  await page.click('[data-cyd-gradient="Polar"]')
  await page.click('#cydRecall')
  assert.equal(await page.inputValue('#cydHex0'), custom[0])
  await page.selectOption('#cydFx', '1')
  await appearance(['#a0ffff', '#16c9da', '#05081a', '#da2c81', '#ffc6ed'], 1, true)
  await page.selectOption('#cydFx', '0')
  await page.click('#cydShare')
  await page.selectOption('#cydFx', '3')
  assert.equal(await page.inputValue('#cydStop0'), custom[0])
  await page.click('#cydShare')
  assert.equal(await page.inputValue('#cydStop0'), '#b7e9ff')
  await page.selectOption('#cydFx', '0')
  await appearance(custom, 1, true)
  await page.click('#cydConnect')
  await page.waitForFunction(() => window.usb.closes.length === 4)
  await page.reload()
  await ready()
  await click('cyd')
  await page.selectOption('#cydMode', 'v1')
  assert.equal(await page.inputValue('#cydRotation'), '1')
  assert.equal(await page.isChecked('#cydInvert'), true)
  assert.equal(await page.inputValue('#cydHex0'), custom[0])
  assert.equal(await page.isEnabled('#cydRecall'), true)
  assert.equal(await page.isChecked('#cydAllow'), false)
  await page.evaluate(() => {
    window.usb.legacy = true
  })
  await page.check('#cydAllow')
  await page.click('#cydConnect')
  await page.waitForFunction(() => window.usb.requests.some((r) => r.type === 'telemetry/get'))
  assert.equal(await page.isDisabled('#cydFx'), true)
  assert.equal(await page.isDisabled('#cydRotation'), true)
  assert.equal(
    await page.evaluate(() => window.usb.requests.some((r) => r.type === 'zaagdaw/appearance')),
    false,
  )
  await page.click('#cydConnect')
  await page.waitForFunction(() => window.usb.closes.length === 1)
  console.log(
    'R2 orientation, inversion, native colors, presets, custom gradients, persistence and R1 fallback passed',
  )
  assert.deepEqual(errors, [])
  console.log('WebRACK v1 identity, axis echo, closed-panel telemetry, four saved lanes and one undo passed')
} finally {
  await browser.close()
}
