import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { stressDemo } from '../src/stress.ts'
import { renderChain } from '../src/chain.ts'

const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const p = await browser.newPage({
    offline: true,
    acceptDownloads: true,
    viewport: { width: 1360, height: 880 },
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(e))
  const ready = () => p.waitForFunction(() => document.querySelector('#status').textContent.includes('Ready'))
  const action = (id) => p.click('[data-do="' + id + '"]')
  const arr = (id) => p.click('[data-arr="' + id + '"]')
  const download = async (id) => {
    const [file] = await Promise.all([p.waitForEvent('download'), arr(id)])
    return readFile(await file.path())
  }
  await p.goto(pathToFileURL('ZAAGDAW.html').href)
  await ready()
  await action('chain')
  await arr('stress')
  assert.deepEqual(JSON.parse(await download('save')), stressDemo())
  await arr('edit')
  await ready()
  await action('event:1')
  await action('play')
  await p.selectOption('#patch05', 'Copper')
  await ready()
  const press = async (step, point, key) => {
    await action('scope:' + step)
    await p.locator('[data-point="' + point + '"]').press(key)
    await ready()
  }
  await press('resonance', 1, 'ArrowDown')
  await press('grit', 2, 'ArrowUp')
  await action('scope:articulation')
  const box = await p.locator('#tracebox').boundingBox()
  const handle = await p.locator('[data-point="2"]').boundingBox()
  await p.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
  await p.mouse.down()
  await p.mouse.move(box.x + (box.width * 2) / 3, box.y + box.height * 0.19, { steps: 6 })
  await p.mouse.up()
  await ready()
  await p.selectOption('[data-key="hits.1.repeats"]', '6')
  await ready()
  await action('pinNext')
  await ready()
  await action('shot')
  assert.ok(await p.isVisible('[data-do="play"].playing'))
  if (process.env.SCREEN05) await p.screenshot({ path: 'renders/gesture05.png' })
  await action('chain')
  await arr('update')
  const data = await download('save')
  const c = JSON.parse(data)
  const { hits, voice } = c.scenes[0].score
  assert.equal(voice.shove, 0.44)
  assert.equal(hits[1].action, 'hold')
  assert.equal(hits[1].repeats, 6)
  assert.ok(Math.abs(hits[1].gesture.resonance[1] - 0.35) < 0.001)
  assert.ok(Math.abs(hits[1].gesture.grit[2] - 0.64) < 0.001)
  assert.ok(Math.abs(hits[1].gesture.articulation[2] - 0.81) < 0.02)
  assert.equal(hits[2].pinAttack, true)
  await arr('new')
  await p.setInputFiles('#chainFile', { name: 'stress.chain.json', mimeType: 'application/json', buffer: data })
  await p.waitForFunction(() => document.querySelector('#chainName').value === 'Pressure Test')
  assert.deepEqual(JSON.parse(await download('save')), c)
  const wav = await download('wav')
  const { out } = renderChain(c)
  assert.ok(wav.subarray(-out.byteLength).equals(Buffer.from(out.buffer)))
  assert.deepEqual(errors, [])
  console.log('Live held gesture, audition, attack pin, scene update, reopen and WAV passed')
} finally {
  await browser.close()
}
