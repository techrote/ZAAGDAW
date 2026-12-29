/** Bundle a private starting score into a separate offline editor under renders/. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { validate } from '../src/score.ts'

const source = process.argv[2]
if (!source) throw Error('Supply a .zaag.json file to open in the offline studio')
const project = validate(JSON.parse(readFileSync(resolve(source), 'utf8').replace(/^\uFEFF/, '')))
const root = resolve(import.meta.dirname, '..')
const dir = join(root, 'renders', 'Studio 0.15')
mkdirSync(dir, { recursive: true })
const target = join(
  dir,
  project.name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 64) +
    ' - R' +
    project.revision +
    ' Studio.html',
)
const html = readFileSync(join(root, 'ZAAGDAW.html'), 'utf8')
const data = JSON.stringify(project).replaceAll('<', '\\u003c')
writeFileSync(
  target,
  html.replace('<body>', () => '<body><script type="application/json" id="localScore">' + data + '</script>'),
)
console.log('Created', target)
