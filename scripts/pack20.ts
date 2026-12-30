/** Build Studio, bundle the public Gyre project, then package the tested R3 build.
 * node scripts/localStudio.ts examples/Gyre.zaag.json && node scripts/pack20.ts
 * Pass an alternate S3Motion build directory as the first argument if needed.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { strToU8, unzipSync, zipSync } from 'fflate'

const root = resolve(import.meta.dirname, '..')
const dest = join(root, 'renders', 'Release 0.20')
const build = resolve(process.argv[2] ?? join(root, 'firmware', 'S3Motion', 'build'))
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
const read = (file: string) => readFileSync(join(root, file))
type Files = Record<string, Uint8Array>
const checksums = (files: Files) =>
  strToU8(
    Object.keys(files)
      .sort()
      .map((k) => sha(files[k]) + '  ' + k + '\n')
      .join(''),
  )
function archive(contents: Files) {
  const files = { ...contents, 'SHA256SUMS.txt': checksums(contents) }
  const bytes = zipSync(files, { level: 6, mtime: new Date(2026, 11, 30, 0, 0, 0) })
  const reopened = unzipSync(bytes)
  assert.deepEqual(Object.keys(reopened), Object.keys(files))
  for (const [key, value] of Object.entries(files)) assert.equal(sha(value), sha(reopened[key]), key)
  return bytes
}
// Explicit allowlist. Never include flash dumps, settings partitions, private
// Studio scores, receiver configs, logs or the rest of renders/.
const s3: Files = {}
for (const [offset, path] of [
  ['0x0', 'bootloader/bootloader.bin'],
  ['0x8000', 'partition_table/partition-table.bin'],
  ['0x10000', 'zaagdaw_motion.bin'],
]) {
  const args = readFileSync(join(build, 'flash_args'), 'utf8')
  assert.ok(args.includes(offset + ' ' + path), path)
  s3[path] = readFileSync(join(build, path))
  assert.equal(s3[path][0], offset === '0x8000' ? 0xaa : 0xe9)
}
assert.ok(Buffer.from(s3['zaagdaw_motion.bin']).includes('"firmware":"S3-R3"'))
s3['INSTALL.txt'] = strToU8(`ZAAGDAW 0.20  /  S3-R3  /  Waveshare ESP32-S3-Matrix only

An existing S3-R3 needs no update. Do not use on a CYD or WLED receiver.
Check SHA256SUMS.txt. Confirm the target, save any existing firmware and
settings privately and enter ROM download mode before using esptool.
For a fresh board only, run from this folder with the verified ROM port.

esptool --chip esp32s3 --port PORT write-flash 0x0 bootloader/bootloader.bin 0x8000 partition_table/partition-table.bin 0x10000 zaagdaw_motion.bin

Reset with BOOT released. Leave the touch pads clear while it calibrates.
Open Studio and choose Motion > Connect S3. LEDs and Wi-Fi start off.
The runtime identity is S3-R3. The pre-release IDF build embeds an earlier
Git description. The supplied SHA-256 identifies the actual binary.
Source and build instructions at https://github.com/techrote/ZAAGDAW/tree/v0.20.0/firmware/S3Motion
`)
const firmware = 'ZAAGDAW-0.20-S3-R3.zip'
const studio = 'Gyre-0.20-Studio.html'
const lights = 'Matrix-Lights.matrix.json'
const assets: Files = {
  [firmware]: archive(s3),
  [studio]: read('renders/Studio 0.20/Gyre - R1 Studio.html'),
  'ZAAGDAW.html': read('ZAAGDAW.html'),
  [lights]: read('examples/Matrix Lights.matrix.json'),
}
const score = JSON.parse(read('examples/Gyre.zaag.json').toString())
const html = Buffer.from(assets[studio]).toString()
const embedded = html.match(/<script type="application\/json" id="localScore">(.*?)<\/script>/)?.[1]
assert.ok(embedded)
assert.deepEqual(JSON.parse(embedded), score)
assert.equal(
  html.replace(/<script type="application\/json" id="localScore">.*?<\/script>/, ''),
  read('ZAAGDAW.html').toString(),
)
assert.ok(html.includes('ZAAGDAW 0.20'))
const contents: Files = {
  ...assets,
  'START HERE.txt': strToU8(`ZAAGDAW 0.20  /  Matrix

Open Gyre-0.20-Studio.html in desktop Chrome or Edge. Choose Motion and Play.
Choose Split spectrum to see the master. Drag on the preview to try Wrist trail.
For the S3, use Connect S3 and the LEDs button. Keep the brightness low.
For WLED, start Audio Sync with the board still before arming motion.
See docs/MATRIX.md. The S3 firmware archive is optional for new boards.
Existing S3-R3 and CYD controllers need no flash. No network is required.
`),
}
for (const f of [
  'examples/Gyre.zaag.json',
  'examples/Afterglow.fx.json',
  'docs/MATRIX.md',
  'docs/matrix-preview.png',
  'docs/MOTION.md',
  'docs/s3-clutch.png',
  'docs/S3-TELEMETRY.md',
  'docs/S3-RADIO-TEST.md',
  'firmware/S3Motion/test/wled_status.py',
  'THIRD_PARTY.txt',
])
  contents[f] = read(f)
assets['ZAAGDAW-0.20-Matrix.zip'] = archive(contents)
mkdirSync(dest, { recursive: true })
for (const [n, b] of Object.entries(assets)) writeFileSync(join(dest, n), b)
writeFileSync(join(dest, 'SHA256SUMS.txt'), checksums(assets))
for (const [n, b] of Object.entries(assets)) assert.equal(sha(readFileSync(join(dest, n))), sha(b))
console.log('Verified S3-R3 application', sha(s3['zaagdaw_motion.bin']))
console.log('Verified', Object.keys(assets).length, 'assets in', dest)
