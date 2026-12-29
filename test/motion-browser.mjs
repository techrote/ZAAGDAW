import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { validate } from '../src/score.ts'

// Only the serial port is simulated. The shipped, offline HTML handles all
// negotiation, pickup, clocking, automation, drawing, USB loss and score I/O.
const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 850 },
    offline: true,
    acceptDownloads: true,
  })
  page.setDefaultTimeout(25000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    const encoder = new TextEncoder(),
      decoder = new TextDecoder()
    const usb = (window.usb = {
      requests: [],
      choices: [],
      closes: [],
      opens: [],
      device: 'zaagdaw-xy',
      pose: {},
      calibrated: false,
      paused: false,
    })
    let seq = 0,
      epoch = 1,
      timer,
      stream
    function sample() {
      const { left = false, right = false, pitch = 0, roll = 0 } = usb.pose
      return {
        seq: ++seq,
        ms: Math.floor(performance.now()),
        epoch,
        addr: 107,
        fault: 0,
        cal: usb.calibrated ? 32 : 6,
        ready: usb.calibrated,
        pitch,
        roll,
        left,
        right,
        tl: left ? 2.1 : 0,
        tr: right ? 2.1 : 0,
        gx: 0,
        gy: 0,
        gz: 0,
        accel: 1,
      }
    }
    function send(id, payload) {
      const bytes = encoder.encode(
        JSON.stringify({ version: 1, id, ok: true, type: id === 0 ? 'telemetry' : 'response', payload }) + '\n',
      )
      // The USB driver can divide one frame between reads.
      stream.enqueue(bytes.slice(0, 18))
      stream.enqueue(bytes.slice(18))
    }
    function report() {
      if (!usb.paused) send(0, sample())
    }
    usb.unplug = () => {
      clearInterval(timer)
      stream.close()
    }
    usb.sweep = async (draw) => {
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
      const limit = draw ? 34 : 26
      usb.pose = { left: true, roll: draw ? -limit : 0, pitch: draw ? limit : 0 }
      await wait(65)
      for (let i = 0; i <= 36; i++) {
        const u = i / 36
        usb.pose = { left: true, roll: limit * (2 * u - 1), pitch: limit * (1 - 2 * u) }
        await wait(17)
      }
      await wait(95)
      usb.pose = {}
      await wait(60)
    }
    const port = {
      async open(opts) {
        usb.opens.push(opts)
        this.readable = new ReadableStream({
          start(c) {
            stream = c
          },
          cancel() {
            clearInterval(timer)
          },
        })
        this.writable = new WritableStream({
          write(bytes) {
            const req = JSON.parse(decoder.decode(bytes))
            usb.requests.push(req)
            const protocol = { protocol: 'webrack-control', version: 1 }
            if (req.type === 'hello') send(req.id, protocol)
            else if (req.type === 'manifest/get') {
              const portIds = usb.device === 'zaagdaw-xy' ? ['xy'] : ['tilt', 'touch', 'gyro']
              send(req.id, {
                version: 1,
                deviceId: usb.device,
                protocol: { id: protocol.protocol, version: 1 },
                transports: ['serial-control'],
                ports: portIds.map((id) => ({
                  id,
                  kind: 'event',
                  direction: 'output',
                  channels: id === 'gyro' ? 3 : 2,
                })),
                capabilities: { telemetry: true },
              })
            } else if (req.type === 'telemetry/get') {
              send(req.id, sample())
              if (!timer) timer = setInterval(report, 8)
            } else if (['zaagdaw/recenter', 'zaagdaw/recover'].includes(req.type)) {
              usb.calibrated = false
              epoch++
              send(req.id, {})
            } else throw Error('Unexpected command ' + req.type)
          },
        })
      },
      async close() {
        clearInterval(timer)
        timer = undefined
        usb.closes.push(!this.readable.locked && !this.writable.locked)
      },
    }
    Object.defineProperty(navigator, 'serial', {
      value: {
        requestPort: async (opts) => {
          usb.choices.push(opts)
          return port
        },
      },
    })
  })
  const click = (key) => page.click('[data-do="' + key + '"]')
  const ready = () =>
    page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Ready'))
  async function save() {
    await click('save')
    const [file] = await Promise.all([page.waitForEvent('download'), click('writeScore')])
    return validate(JSON.parse(await readFile(await file.path())))
  }
  async function connect() {
    await page.click('#motionConnect')
    await page.waitForSelector('body.motion-active')
  }
  async function calibrate() {
    await page.evaluate(() => {
      window.usb.calibrated = true
    })
    await page.waitForSelector('#motionArm:enabled')
  }
  async function arm() {
    await page.click('#motionArm')
    await page.waitForSelector('body.motion-armed')
  }
  const held = () => page.waitForSelector('[data-live-pad].held')
  const released = () => page.waitForSelector('[data-live-pad].held', { state: 'detached' })
  await page.goto(pathToFileURL(process.argv[2] || 'ZAAGDAW.html').href)
  await ready()
  const before = await save()
  await click('motion')
  assert.equal(await page.evaluate(() => window.usb.choices.length), 0)
  await page.click('#motionConnect')
  await page.waitForFunction(() => window.usb.closes.length === 1)
  assert.equal(await page.isDisabled('#motionArm'), true)
  assert.deepEqual(await page.evaluate(() => window.usb.requests.map((r) => r.type)), ['hello', 'manifest/get'])
  await page.evaluate(() => {
    window.usb.device = 'zaagdaw-motion'
  })
  await connect()
  assert.equal(await page.isDisabled('#motionArm'), true)
  await calibrate()
  const usb = await page.evaluate(() => ({
    filters: window.usb.choices.at(-1).filters,
    open: window.usb.opens.at(-1),
    requests: window.usb.requests.slice(2, 5),
  }))
  assert.deepEqual(usb.filters, [{ usbVendorId: 0x303a, usbProductId: 0x4001 }])
  assert.equal(usb.open.baudRate, 115200)
  assert.deepEqual(
    usb.requests.map((r) => r.type),
    ['hello', 'manifest/get', 'telemetry/get'],
  )
  assert.deepEqual(usb.requests[0].payload, { protocol: 'webrack-control', versions: [1] })
  await page.click('#motionRecenter')
  await page.waitForFunction(() => !window.usb.calibrated)
  await page.waitForSelector('#motionArm:disabled')
  await calibrate()
  assert.equal(await page.inputValue('#motionRight'), 'off')
  await page.selectOption('#motionRight', 'gate')
  await arm()
  await page.evaluate(() => {
    window.usb.pose = { right: true }
  })
  await held()
  await page.evaluate(() => {
    window.usb.paused = true
  })
  await released()
  await page.evaluate(() => {
    window.usb.pose = {}
    window.usb.paused = false
  })
  await page.waitForFunction(() => document.querySelector('#motionGrip')?.textContent === 'Hold left')
  console.log('S3 identity, calibration and expiry of a held note passed')

  await page.click('#motionPanel [data-do="liveWrite"]')
  await page.waitForSelector('body.writing .mini-lane.tracing')
  await page.click('#motionDone')
  await page.evaluate(() => window.usb.sweep(false))
  for (const key of ['split', 'grain']) await page.waitForSelector('[data-motion="' + key + '"] .writing-cell')
  await click('stop')
  await ready()
  assert.equal(await page.getAttribute('#motionArm', 'aria-pressed'), 'false')
  const after = await save()
  assert.equal(after.revision, before.revision + 1)
  assert.deepEqual(after.voice, before.voice)
  for (const key of ['split', 'grain']) {
    const points = after.hits.flatMap((h) => h.lanes?.[key]?.points ?? [])
    assert.ok(points.length >= 64 && Math.max(...points) - Math.min(...points) > 0.2, key + ' automation')
  }
  await click('undo')
  await ready()
  assert.deepEqual(await save(), before)
  console.log('Closed-panel two-axis recording, Stop, saved lanes and one undo passed')

  await click('motion')
  await arm()
  await page.click('#motionDraw')
  await page.selectOption('#motionLane', 'split')
  await page.evaluate(() => window.usb.sweep(true))
  await page.click('#motionDone')
  await ready()
  const traced = await save()
  assert.equal(traced.revision, before.revision + 1)
  const line = traced.hits[0].lanes.split.points
  assert.ok(line[0] > 0.85 && line.at(-1) < 0.15)
  assert.deepEqual(traced.hits.slice(1), before.hits.slice(1))
  assert.deepEqual(traced.voice, before.voice)
  await click('motion')
  await arm()
  await page.evaluate(() => {
    window.usb.pose = { right: true }
  })
  await held()
  await page.evaluate(() => window.usb.unplug())
  await released()
  await page.waitForFunction(() => window.usb.closes.length === 2)
  assert.equal(await page.isDisabled('#motionArm'), true)
  assert.equal(await page.getAttribute('#motionArm', 'aria-pressed'), 'false')
  await page.evaluate(() => {
    window.usb.pose = {}
  })
  await connect()
  await page.waitForSelector('#motionArm:enabled')
  assert.equal(await page.getAttribute('#motionArm', 'aria-pressed'), 'false')
  await page.click('#motionConnect')
  await page.waitForFunction(() => window.usb.closes.length === 3)
  assert.deepEqual(await page.evaluate(() => window.usb.closes), [true, true, true])
  await page.click('#motionDone')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click('open')])
  await chooser.setFiles({
    name: 'motion.zaag.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(after)),
  })
  await page.waitForSelector('[data-motion="grain"] .mini-lane.drawn')
  await ready()
  assert.deepEqual(await save(), after)
  assert.deepEqual(errors, [])
  console.log('Stopped Draw beat, unplugged gate, clean reconnect and project reopen passed')
} finally {
  await browser.close()
}
