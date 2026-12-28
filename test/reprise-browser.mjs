// Verify the real Web Audio loop boundaries and monitor trims against the
// full WAVs downloaded from the same offline editor. No extra synth renders.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { chromium } from 'playwright-core'
import { performanceSong } from '../src/performance.ts'
import { undertongue } from '../src/undertongue.ts'
import { songGains } from '../src/songAB.ts'

const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const p = await browser.newPage({ offline: true, acceptDownloads: true })
  p.setDefaultTimeout(150000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start
    const ramp = AudioParam.prototype.linearRampToValueAtTime
    let trim
    AudioParam.prototype.linearRampToValueAtTime = function (...args) {
      if (args[0] > 0) trim = args[0]
      return ramp.apply(this, args)
    }
    AudioBufferSourceNode.prototype.start = function (...args) {
      const frame = (t) => Math.round(t * this.buffer.sampleRate)
      window.lastCue = {
        a: frame(this.loopStart),
        b: frame(this.loopEnd),
        loop: this.loop,
        offset: frame(args[1]),
        trim,
      }
      return start.apply(this, args)
    }
  })
  const act = (id) => p.click('[data-arr="' + id + '"]')
  const cue = () => p.evaluate(() => window.lastCue)
  async function download(id) {
    const [file] = await Promise.all([p.waitForEvent('download'), act(id)])
    assert.equal(await file.failure(), null)
    return readFile(await file.path())
  }
  async function check(chain) {
    assert.ok(isDeepStrictEqual(JSON.parse(await download('save')), chain), chain.name + ' save mismatch')
    const wav = await download('wav')
    const n = 5759996
    assert.equal(wav.readUInt32LE(24), 48000)
    assert.equal(wav.toString('ascii', wav.length - 4 * n - 8, wav.length - 4 * n - 4), 'data')
    return new Float32Array(wav.buffer.slice(wav.byteOffset + wav.length - 4 * n, wav.byteOffset + wav.length))
  }
  await p.goto(pathToFileURL('Open Undertongue.html').href)
  await p.locator('#arrange[open]').waitFor()
  assert.equal(await p.textContent('[data-arr="takeA"]'), 'A · 0.6')
  assert.equal(await p.textContent('[data-arr="takeB"]'), 'B · 0.7')
  assert.ok(await p.isHidden('[data-arr="takeC"]'))
  await act('play')
  await p.waitForFunction(() => document.querySelector('#chainTime').textContent.includes('0:01 / 2:00'))
  assert.match(await p.textContent('#chainStatus'), /Rendering/)
  await act('stop')
  await p.waitForFunction(() => document.querySelector('#pairNote').textContent === 'LEVEL MATCHED')
  const range = p.locator('#pairRange')
  await range.selectOption('4')
  const b = await check(undertongue())
  await act('takeA')
  const a = await check({ ...performanceSong(), name: 'Undertongue · 0.6' })
  assert.equal(
    createHash('sha256').update(a).digest('hex'),
    '729907b68b94f054b5eceda134d9967a3bf349f718669feabe0c1c980ab50b18',
  )
  // The released HTML in Chrome and Node CLI masters already differed
  // on nine samples by at most 2^-24. Pin the original Chrome export here.
  assert.equal(
    createHash('sha256').update(b).digest('hex'),
    'a3f018bb15c0903b0221a080c9a236523a90a87f47776c88c6489b5543d71cd7',
  )
  assert.ok(a.some((x, i) => x !== b[i]))
  const passages = [
    [0, 84],
    [0, 4],
    [14, 18],
    [31, 36],
    [46, 54],
    [74, 80],
  ]
  assert.equal(await range.locator('option').count(), passages.length)
  for (const [i, [from, to]] of passages.entries()) {
    await range.selectOption(String(i))
    await act('play')
    const first = await cue()
    assert.equal(first.loop, i !== 0)
    assert.equal(first.offset, first.a)
    assert.ok(Math.abs(first.a - (from * 48000 * 240) / 168) < 6)
    assert.ok(Math.abs(first.b - (to * 48000 * 240) / 168) < 6)
    await act('takeB')
    const second = await cue()
    assert.deepEqual([second.a, second.b], [first.a, first.b])
    assert.ok(second.offset > first.offset && second.offset < first.b)
    const gains = songGains(a.subarray(first.a, first.b), b.subarray(first.a, first.b), 48000)
    assert.ok(Math.abs(first.trim - gains[0]) < 1e-6 && Math.abs(second.trim - gains[1]) < 1e-6)
    await act('stop')
    await act('takeA')
  }
  await act('song0')
  assert.ok(await p.isVisible('[data-arr="takeC"]'))
  assert.equal(await p.textContent('[data-arr="takeA"]'), 'A · 0.4')
  assert.equal(await range.locator('option').count(), 4)
  assert.deepEqual(errors, [])
  console.log(
    'Undertongue · progressive playback, exact 0.6, A/B saves, full WAVs, matched monitor gains and five aligned loops passed',
  )
} finally {
  await browser.close()
}
