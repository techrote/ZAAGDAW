import { build } from 'esbuild'
import { readFileSync as read, writeFileSync as write } from 'node:fs'
const text = (p) => read(p, 'utf8').replaceAll('\r\n', '\n')
const bundle = async (name, define = {}) =>
  (
    await build({
      entryPoints: ['src/' + name + '.ts'],
      bundle: true,
      platform: 'browser',
      format: 'iife',
      target: 'es2022',
      minify: true,
      write: false,
      define,
      legalComments: 'inline',
    })
  ).outputFiles[0].text
const worker = await bundle('worker')
const worklet = await bundle('liveWorklet')
const main = await bundle('app', {
  WORKER_SOURCE: JSON.stringify(worker),
  LIVE_WORKLET: JSON.stringify(worklet),
})
const fonts = [
  ['Space', '@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2', '300 700'],
  ['Plex', '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2', '500'],
]
const font = fonts
  .map(
    ([name, path, weight]) =>
      '@font-face{font-family:' +
      name +
      ';font-weight:' +
      weight +
      ';src:url(data:font/woff2;base64,' +
      read('node_modules/' + path).toString('base64') +
      ') format("woff2")}',
  )
  .join('\n')
const notices =
  ['@fontsource-variable/space-grotesk', '@fontsource/ibm-plex-mono', 'lucide', 'fflate']
    .map(
      (name) =>
        name +
        '\n\n' +
        text('node_modules/' + name + '/LICENSE')
          .trim()
          .split('\n')
          .map((line) => line.trimEnd())
          .join('\n'),
    )
    .join('\n\n') + '\n'
write('THIRD_PARTY.txt', notices)
const html =
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ZAAGDAW 0.20 · Matrix</title><style>' +
  font +
  text('src/style.css') +
  text('src/chain.css') +
  text('src/ink.css') +
  text('src/palette.css') +
  text('src/studio.css') +
  text('src/rack.css') +
  text('src/trackGrid.css') +
  text('src/midi.css') +
  text('src/motion.css') +
  text('src/cyd.css') +
  text('src/cydLibrary.css').replace('CYD_SHEET', read('src/cydLibrary.webp').toString('base64')) +
  text('src/motionPanel.css') +
  text('src/matrixPanel.css') +
  text('src/performance.css') +
  '</style><body><div id="studio"></div><script>' +
  main.replace(/<\/script/gi, '<\\/script') +
  '</script><pre hidden>' +
  notices.replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
  '</pre></body></html>\n'
write('ZAAGDAW.html', html)
console.log('Built offline ZAAGDAW.html · ' + Math.round(html.length / 1024) + ' KB')
