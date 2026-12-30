import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import { parseBank } from '../src/cydScenes.ts'

const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    const requests = (window.requests = [])
    let mask = 0,
      active = 0
    const device = {
      async open() {
        this.readable = new ReadableStream({
          start(c) {
            window.send = (obj) => c.enqueue(new TextEncoder().encode(JSON.stringify(obj) + '\n'))
          },
        })
        this.writable = new WritableStream({
          write(bytes) {
            const { id, type, payload: p } = JSON.parse(new TextDecoder().decode(bytes))
            requests.push({ type, p })
            let payload = {
              hello: { protocol: 'webrack-control', version: 1 },
              'manifest/get': {
                version: 1,
                deviceId: 'zaagdaw-xy',
                protocol: { id: 'webrack-control', version: 1 },
                capabilities: { telemetry: true },
                ports: [{ id: 'xy', direction: 'output', kind: 'event', channels: 2 }],
                transports: ['serial-control'],
                extensions: ['zaagdaw/feedback', 'zaagdaw/appearance', 'zaagdaw/scenes'],
              },
              'zaagdaw/axes': p,
              'telemetry/get': { x: 0.2, y: 0.4, down: false },
              'zaagdaw/feedback': { fps: 23, samples: 99 },
              'zaagdaw/appearance': { applied: true },
            }[type]
            if (type === 'zaagdaw/scenes') {
              if (p.slot > 0 && p.slot <= 8) {
                const bit = 1 << (p.slot - 1)
                if (p.a) mask |= bit
                else if (p.clear) mask &= ~bit
                else if (!(mask & bit)) throw Error('Unloaded recall')
              }
              if (p.play || Object.keys(p).length === 1) active = p.slot
              payload = { active, mask, slot: p.slot }
            }
            if (!payload) throw Error(type)
            window.send({ version: 1, id, ok: true, payload })
          },
        })
      },
      async close() {},
    }
    Object.defineProperty(navigator, 'serial', { value: { requestPort: async () => device } })
  })
  await page.goto(pathToFileURL('ZAAGDAW.html').href)
  const open = async () => {
    await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Ready'))
    await page.click('[data-do=cyd]')
    await page.selectOption('#cydMode', 'v1')
    await page.check('#cydAllow')
    await page.click('#cydConnect')
  }
  const status = async (match) =>
    page.waitForFunction((s) => document.querySelector('#fxSignal').textContent.includes(s), match)
  await open()
  await status('Pad FX')
  await page.click('#fxDemo')
  await status('8/8 loaded')
  await page.click('[data-fx-slot="4"]')
  await status('Slot 4')
  const latest = () => page.evaluate(() => window.requests.filter((x) => x.type === 'zaagdaw/scenes').at(-1)?.p)
  assert.deepEqual(await latest(), { slot: 4 })
  await page.click('[data-fx-group="3"]')
  assert.equal(await page.innerText('#fxCount'), '36')
  await page.fill('#fxFind', 'Moonlit Tides')
  assert.equal(await page.innerText('#fxCount'), '1')
  await page.click('[data-fx-card="80"]')
  await status('Audition')
  await page.click('#fxB')
  await page.fill('#fxFind', 'Lumenopolis')
  await page.click('[data-fx-card="72"]')
  await page.locator('#fxMix').fill('48')
  await page.waitForFunction(() =>
    window.requests.some(
      (x) => x.type === 'zaagdaw/scenes' && x.p.slot === 9 && x.p.mix === 48 && x.p.b[0] === 25,
    ),
  )
  await page.click('#fxStore')
  await page.click('[data-fx-slot="2"]')
  await status('Slot 2')
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#fxSave')])
  const exported = parseBank(await readFile(await file.path(), 'utf8'))
  assert.equal(exported[1].a[0], 27)
  assert.equal(exported[1].mix, 48)
  assert.equal(exported[1].b[0], 25)
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.click('#fxLoad')])
  await picker.setFiles('examples/Afterglow.fx.json')
  await status('Slot 1')
  await page.click('[data-fx-slot="2"]')
  assert.equal(await page.inputValue('#fxMix'), '36')
  await page.click('#fxDemo')
  await page.click('[data-fx-slot="2"]')
  assert.equal(await page.inputValue('#fxMix'), '48')
  await page.reload()
  await open()
  await status('8/8 loaded')
  assert.equal(await page.inputValue('#fxMix'), '48')
  await page.click('[data-fx-group="3"]')
  await page.locator('#cydPanel').screenshot({ path: 'renders/cyd-library.png' })
  for (const width of [1440, 1280, 1000, 390]) {
    await page.setViewportSize({ width, height: 850 })
    const overflow = await page.locator('#cydPanel').evaluate((el) => el.scrollWidth - el.clientWidth)
    assert.ok(overflow <= 2, 'CYD overflow at ' + width + ' by ' + overflow)
  }
  assert.deepEqual(errors, [])
  console.log(
    'R3 gallery, active recall, dual-layer editing, bank round-trip, undo, reconnect and responsive layout passed',
  )
} finally {
  await browser.close()
}
