import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { validate } from '../src/score.ts'
import { render } from '../src/engine.ts'

// Real offline Studio, Live worklet, AudioContext and project downloads.
// Only the Web Serial boundary is simulated. Never record enrollment payloads.
const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 850 },
    offline: true,
    acceptDownloads: true,
  })
  page.setDefaultTimeout(16000)
  const errors = []
  const ssid = 'fake-matrix-ap',
    key = 'dummy-test-value'
  const containsInput = (s) => s.includes(ssid) || s.includes(key)
  page.on('pageerror', (e) =>
    errors.push(containsInput(e.message) ? 'Enrollment data in page error' : e.message),
  )
  page.on('console', (m) => {
    if (containsInput(m.text())) errors.push('Enrollment data in console')
  })
  await page.addInitScript(
    ({ ssid, key }) => {
      const board = (window.board = {
        legacy: false,
        pose: {},
        frames: [],
        starts: 0,
        stops: 0,
        closes: 0,
        sent: 0,
        errors: [],
      })
      const encoder = new TextEncoder(),
        decoder = new TextDecoder()
      let stream,
        timer,
        seq = 0,
        wifi = 0,
        last = 0
      const send = (id, payload) =>
        stream.enqueue(
          encoder.encode(
            JSON.stringify({
              version: 1,
              id,
              ok: true,
              type: id ? 'response' : 'telemetry',
              payload,
            }) + '\n',
          ),
        )
      const sample = () => ({
        seq: ++seq,
        ms: Math.floor(performance.now()),
        epoch: 1,
        ready: true,
        cal: 32,
        fault: 0,
        addr: 107,
        gx: 0,
        gy: 0,
        gz: 0,
        pitch: 0,
        roll: 0,
        accel: 1,
        tl: 0,
        tr: 0,
        left: false,
        right: false,
        ...board.pose,
      })
      const report = () => ({ max: 0, sum: 0, matrix: true, radio: true, sent: board.sent, wifi })
      const port = {
        async open() {
          last = wifi = 0
          this.readable = new ReadableStream({
            start(c) {
              stream = c
            },
            cancel() {
              clearInterval(timer)
            },
          })
          let buffer = ''
          this.writable = new WritableStream({
            async write(data) {
              if (data.byteLength > 384) board.errors.push('Oversized CDC write')
              buffer += decoder.decode(data, { stream: true })
              if (!buffer.endsWith('\n')) return
              const line = buffer
              buffer = ''
              const { id, type, payload: p } = JSON.parse(line)
              if (id <= last || encoder.encode(line).length > 768)
                board.errors.push('Unordered or oversized serial request')
              last = id
              if (type === 'hello') return send(id, { protocol: 'webrack-control', version: 1 })
              if (type === 'manifest/get')
                return send(id, {
                  version: 1,
                  deviceId: 'zaagdaw-motion',
                  protocol: { id: 'webrack-control', version: 1 },
                  extensions: board.legacy ? undefined : ['zaagdaw/lights', 'zaagdaw/wled'],
                  transports: ['serial-control'],
                  capabilities: { telemetry: true },
                  ports: ['tilt', 'touch', 'gyro'].map((name) => ({
                    id: name,
                    direction: 'output',
                    kind: 'event',
                    channels: name === 'gyro' ? 3 : 2,
                  })),
                })
              if (type === 'telemetry/get') {
                if (!timer)
                  timer = setInterval(() => {
                    if (!board.paused) send(0, sample())
                  }, 8)
                return send(id, sample())
              }
              if (board.legacy) board.errors.push('Unavailable command sent to older firmware')
              if (type === 'zaagdaw/lights') {
                if (
                  !/^[0-9a-f]{32}$/.test(p.fft) ||
                  !/^[0-9a-f]*$/.test(p.rgb) ||
                  p.rgb.length !== (p.limit ? 384 : 0) ||
                  !(p.limit >= 0 && p.limit <= 64) ||
                  !(p.hz >= 1 && p.hz <= 11025) ||
                  !(p.raw >= 0 && p.raw <= 255) ||
                  typeof p.peak !== 'boolean' ||
                  typeof p.grb !== 'boolean'
                )
                  board.errors.push('Invalid light frame')
                board.frames.push(p)
                if (wifi === 1) wifi = 2
                else if (wifi === 2) board.sent++
                await new Promise((resolve) => setTimeout(resolve, 6))
                return send(id, report())
              }
              if (type === 'zaagdaw/wled') {
                if (!Object.keys(p).length) {
                  wifi = 0
                  board.stops++
                } else {
                  if (p.ssid !== ssid || p.key !== key || p.port !== 11988)
                    board.errors.push('Unexpected enrollment')
                  wifi = 1
                  board.starts++
                  if (board.disconnectDuringJoin) {
                    // Join has reached the device but its acknowledgment is still pending.
                    document.querySelector('#motionConnect').click()
                    await new Promise((resolve) => setTimeout(resolve, 60))
                  }
                }
                return send(id, report())
              }
              throw Error('Unexpected serial command')
            },
          })
        },
        async close() {
          if (this.readable.locked || this.writable.locked) board.errors.push('Unreleased serial stream')
          clearInterval(timer)
          timer = undefined
          board.closes++
        },
      }
      Object.defineProperty(navigator, 'serial', { value: { requestPort: async () => port } })
    },
    { ssid, key },
  )
  const click = (name) => page.click('[data-do="' + name + '"]')
  const ready = () =>
    page.waitForFunction(() => document.querySelector('#status').textContent.includes('Ready'))
  const save = async () => {
    await click('save')
    const [file] = await Promise.all([page.waitForEvent('download'), click('writeScore')])
    const raw = await readFile(await file.path(), 'utf8')
    assert.equal(containsInput(raw), false, 'Enrollment data in project')
    return validate(JSON.parse(raw))
  }
  const connect = async () => {
    await page.click('#motionConnect')
    await page.waitForSelector('#motionArm:enabled')
    assert.equal(await page.getAttribute('#matrixPower', 'aria-pressed'), 'false')
  }
  const range = (selector, value) =>
    page.locator(selector).evaluate((input, v) => {
      input.value = String(v)
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new Event('change', { bubbles: true }))
    }, value)
  const pose = (value) =>
    page.evaluate((p) => {
      window.board.pose = p
    }, value)
  const preview = () => page.locator('#matrixPreview').evaluate((c) => c.toDataURL())
  const pixels = async (indices) =>
    page.waitForFunction((want) => {
      const p = window.board.frames.at(-1)
      if (!p?.limit) return false
      const lit = p.rgb.match(/.{6}/g).flatMap((rgb, i) => (rgb === '000000' ? [] : [i]))
      return String(lit) === String(want)
    }, indices)
  await page.goto(pathToFileURL(process.argv[2] || 'ZAAGDAW.html').href)
  await ready()
  const before = await save()
  await click('motion')
  for (const id of ['A', 'B']) assert.equal(await page.locator('#matrix' + id + ' option').count(), 24)
  assert.equal(await page.inputValue('#matrixLimit'), '8')
  assert.equal(await page.getAttribute('#matrixLimit', 'max'), '64')
  await connect()
  await page.selectOption('#matrixPreset', '2')
  assert.equal(await page.inputValue('#matrixA'), '1')
  await page.selectOption('#matrixPreset', '0')
  await range('#matrixMix', 0)
  await range('#matrixLimit', 4)
  await page.selectOption('#matrixB', '1')
  assert.equal(await page.evaluate(() => window.board.frames.length + window.board.starts), 0)
  await page.click('#matrixPower')
  await pose({ roll: -32, pitch: 32 })
  await pixels([0])
  const topLeft = await preview()
  await page.selectOption('#matrixTurn', '1')
  await pixels([7])
  assert.ok((await preview()) !== topLeft, 'Preview did not rotate with the device')
  await page.selectOption('#matrixTurn', '0')
  await pose({ roll: 32, pitch: -32, left: true })
  await pixels([16, 24, 32, 40, 63])
  await range('#matrixMix', 100)
  await pixels([])
  await pose({})
  await range('#matrixMix', 55)
  await pixels([27, 28, 35, 36])
  await page.evaluate(() => {
    window.board.paused = true
  })
  await page.waitForFunction(() => window.board.frames.at(-1)?.limit === 0)
  await page.evaluate(() => {
    window.board.paused = false
  })
  await pixels([27, 28, 35, 36])
  assert.equal(await page.evaluate(() => window.board.frames.at(-1).limit), 4)
  assert.equal(await page.evaluate(() => window.board.starts), 0)
  console.log('Matrix preview, tilt, touch, rotation, layer blend and stale-input blanking passed')

  await page.click('#matrixNetwork summary')
  assert.equal(await page.inputValue('#matrixPort'), '11988')
  await page.fill('#matrixSsid', ssid)
  await page.fill('#matrixKey', key)
  await page.click('#matrixStart')
  await page.waitForFunction(() => window.board.sent >= 2)
  assert.equal(await page.inputValue('#matrixKey'), '')
  assert.equal(await page.inputValue('#matrixSsid'), '')
  await page.selectOption('#matrixPalette', 'Ember')
  assert.equal(await page.inputValue('#matrixColor0'), '#fff0b0')
  await page.fill('#matrixColor0', '#e05db0')
  await page.click('#matrixStore')
  await page.selectOption('#matrixPreset', '1')
  await page.selectOption('#matrixPreset', '0')
  assert.equal(await page.inputValue('#matrixMix'), '55')
  assert.equal(await page.inputValue('#matrixB'), '1')
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#matrixSave')])
  const bank = await readFile(await download.path(), 'utf8')
  assert.equal(containsInput(bank), false, 'Enrollment data in preset bank')
  assert.equal(JSON.parse(bank).slots[0].colors[0], '#e05db0')
  await page.selectOption('#matrixPreset', '4')
  await page.setInputFiles('#matrixFile', {
    name: 'user.matrix.json',
    mimeType: 'application/json',
    buffer: Buffer.from(bank),
  })
  await page.waitForFunction(() => document.querySelector('#matrixColor0').value === '#e05db0')
  await page.click('#matrixPower')
  await page.waitForFunction(() => window.board.frames.at(-1)?.limit === 0)
  await page.click('#motionArm')
  await page.waitForSelector('body.motion-armed')
  await page.click('#motionPanel [data-do="liveWrite"]')
  await page.waitForSelector('body.writing .mini-lane.tracing')
  // Off on the matrix, still sending music to the WLED transport.
  await page.waitForFunction(() =>
    window.board.frames.some(
      (p) => !p.limit && p.raw > 0 && p.smooth > 0 && p.mag > 0 && /[1-9a-f]/.test(p.fft),
    ),
  )
  await page.click('#matrixPower')
  await page.click('#motionDone')
  const count = await page.evaluate(() => window.board.sent)
  await page.evaluate(async () => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    window.board.pose = { left: true, tl: 1.21, right: true, tr: 1.35 }
    await wait(150)
    if (document.querySelector('.s3-pads .down')) window.board.errors.push('RF noise opened a touch group')
    window.board.pose = { left: true, tl: 3 }
    await wait(80)
    for (let i = -26; i <= 26; i += 2) {
      window.board.pose = { left: true, tl: 1.8, roll: i, pitch: -i }
      await wait(22)
    }
    await wait(100)
    window.board.pose = {}
    await wait(90)
  })
  await page.waitForFunction((n) => window.board.sent >= n + 5, count)
  assert.ok(
    await page.evaluate(
      () => new Set(window.board.frames.filter((p) => p.limit && p.raw > 0).map((p) => p.fft)).size >= 3,
    ),
  )
  await click('stop')
  await ready()
  const after = await save()
  assert.deepEqual(after.voice, before.voice)
  assert.equal(after.revision, before.revision + 1)
  for (const k of ['split', 'grain']) {
    const points = after.hits.flatMap((h) => h.lanes?.[k]?.points ?? [])
    assert.ok(points.length >= 64 && Math.max(...points) - Math.min(...points) > 0.2, k + ' recording')
  }
  assert.equal(containsInput(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))), false)
  // Both feedback paths are still running. Export through Studio and check
  // every PCM sample against the renderer without an attached monitor.
  await click('export')
  const [audio] = await Promise.all([page.waitForEvent('download'), click('wav')])
  const wav = await readFile(await audio.path())
  const expected = render(after).out
  assert.ok(Buffer.from(expected.buffer).equals(wav.subarray(-expected.byteLength)))
  assert.equal(containsInput(wav.toString('latin1')), false)
  console.log('Master on WLED-only and combined output, live clutch, both lanes and bit-exact WAV passed')
  await click('motion')
  await page.click('#matrixStop')
  await page.waitForFunction(() => window.board.stops === 1)
  const sent = await page.evaluate(() => window.board.sent)
  const frames = await page.evaluate(() => window.board.frames.length)
  await page.waitForFunction((n) => window.board.frames.length >= n + 3, frames)
  assert.equal(await page.evaluate(() => window.board.sent), sent)
  await page.click('#motionConnect')
  await page.waitForFunction(() => window.board.closes === 1)
  assert.equal(await page.evaluate(() => window.board.stops), 2, 'Disconnect should quiet both outputs')
  await connect()
  assert.equal(await page.inputValue('#matrixKey'), '')
  assert.equal(await page.evaluate(() => window.board.starts), 1, 'Reconnect must leave Wi-Fi off')
  await page.evaluate(() => {
    document.querySelector('#matrixNetwork').open = true
    window.board.disconnectDuringJoin = true
  })
  await page.fill('#matrixSsid', ssid)
  await page.fill('#matrixKey', key)
  await page.click('#matrixStart')
  await page.waitForFunction(() => window.board.closes === 2)
  assert.equal(await page.evaluate(() => window.board.stops), 3, 'Disconnect during join must send Stop')
  await page.evaluate(() => {
    window.board.legacy = true
  })
  await connect()
  assert.equal(await page.isDisabled('#matrixPower'), true)
  assert.equal(await page.isDisabled('#matrixStart'), true)
  await page.click('#motionArm')
  await page.waitForSelector('body.motion-armed')
  await page.click('#motionConnect')
  await page.waitForFunction(() => window.board.closes === 3)
  assert.equal(await page.evaluate(() => window.board.starts), 2)
  assert.deepEqual(await page.evaluate(() => window.board.errors), [])
  assert.deepEqual(errors, [])
  console.log(
    'WLED stop, disconnect during join, credential isolation, dark reconnect and older motion firmware passed',
  )
} finally {
  await browser.close()
}
