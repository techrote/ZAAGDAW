import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdirSync } from 'node:fs'
mkdirSync('renders', { recursive: true })
const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', args: ['--mute-audio'] })
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 950 } })
  p.on('pageerror', (e) => console.log('ERROR', e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') console.log('ERROR', m.text())
  })
  await p.goto(pathToFileURL(resolve('ZAAGDAW.html')).href)
  await p.waitForFunction(() => document.querySelector('#status')?.innerText.includes('Ready'), undefined, {
    timeout: 8000,
  })
  for (const [name, w, h, tab] of [
    ['home', 1440, 950],
    ['small', 1280, 756],
    ['mobile', 393, 851],
    ['harmony', 1366, 864, 'chords'],
    ['route', 1366, 864, 'routes'],
    ['mix', 1366, 864, 'mixer'],
  ]) {
    await p.setViewportSize({ width: w, height: h })
    if (tab) await p.click('[data-do="tab:' + tab + '"]')
    await p.waitForTimeout(175)
    console.log(name, await p.evaluate(() => [document.body.scrollWidth, document.body.scrollHeight]))
    await p.screenshot({ path: 'renders/' + name + '.png', fullPage: true })
  }
} finally {
  await browser.close()
}
