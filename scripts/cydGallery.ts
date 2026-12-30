import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { catalog } from '../src/cydScenes.ts'
import { presets } from '../src/cydPalette.ts'

const root = 'renders'
mkdirSync(root, { recursive: true })
const colors = Object.values(presets)
if (!process.argv[2]) throw Error('Pass the compiled firmware/CydPad/test/gallery.cpp executable')
writeFileSync(
  root + '/fx.txt',
  catalog.map((c) => [...c.layer, ...colors[c.palette].map((s) => s.slice(1))].join(' ')).join('\n'),
)
execFileSync(process.argv[2], [root + '/fx.txt', root + '/fx.rgb'])
if (readFileSync(root + '/fx.rgb').length !== catalog.length * 320 * 240 * 2) throw Error('Incomplete render')
const args = [
  '-y',
  '-hide_banner',
  '-loglevel',
  'error',
  '-pix_fmt',
  'rgb565le',
  '-f',
  'rawvideo',
  '-s',
  '320x240',
  '-i',
  root + '/fx.rgb',
  '-vf',
]
execFileSync('ffmpeg', [
  ...args,
  'scale=112:84:flags=area,tile=9x12',
  '-frames:v',
  '1',
  '-quality',
  '90',
  'src/cydLibrary.webp',
])
execFileSync('ffmpeg', [...args, 'scale=160:120:flags=area,tile=6x6', '-frames:v', '3', root + '/fx-%d.png'])
console.log('Built', catalog.length, 'pad thumbnails from the firmware renderer')
