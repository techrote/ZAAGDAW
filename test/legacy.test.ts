import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { songs04, songs, voiceOn04 } from '../src/songs.ts'
import { renderChain, renderChainStems } from '../src/chain.ts'

// SHA-256 over the float32 LE data chunk in each 0.4 release print.
const hashes = [
  'd260bbe77406da0cc1c336697d860970fc2207cad0ddd31f2d10ec42164688f9',
  '71b41a5b513cfd086061c6c4e92f86f8d5345f672fd58946178b4981ee60bc07',
]
for (const [i, c] of songs04().entries()) {
  test(c.name + ' · exact 0.4 PCM, aligned 0.5 sections and voice-only control', () => {
    const { out, starts } = renderChain(c)
    assert.equal(createHash('sha256').update(new Uint8Array(out.buffer)).digest('hex'), hashes[i])
    const now = renderChain(songs()[i])
    assert.deepEqual(now.starts, starts)
    assert.equal(now.out.length, out.length)
    const control = voiceOn04(i)
    assert.notDeepEqual(control.scenes, c.scenes)
    control.scenes.forEach(({ score }, j) => (score.voice = c.scenes[j].score.voice))
    assert.deepEqual(control.scenes, c.scenes)
  })
}
test('A pin in the next scene stops a carry. A pin in the source protects only its own repeats', () => {
  const c = songs04()[0]
  const from = c.scenes.find((e) => e.transition === 'carry')!
  from.score.hits[0].pinAttack = true
  const to = structuredClone(c.scenes[0])
  to.score.hits[0].pinAttack = true
  c.scenes = [from, to]
  const stopped = renderChainStems(c)
  from.transition = 'cut'
  const cut = renderChain(c)
  assert.deepEqual(stopped.out, cut.out)
  from.transition = 'carry'
  to.score.hits[0].offset = 14
  const partial = renderChainStems(c)
  from.transition = 'cut'
  const clean = renderChainStems(c)
  const start = clean.starts[1],
    edge = start + Math.round((14 * 60 * clean.sr) / 96 / to.score.bpm)
  assert.notDeepEqual(partial.out.subarray(start, edge), clean.out.subarray(start, edge))
  assert.deepEqual(partial.out.subarray(edge), clean.out.subarray(edge))
  for (const lane of Object.keys(clean.stems) as Array<keyof typeof clean.stems>)
    assert.deepEqual(partial.stems[lane].subarray(edge), clean.stems[lane].subarray(edge))
})

test('Velvet sends its final drag intact through the scene boundary, even with its own entry pinned', () => {
  const song = songs()[0]
  song.scenes = song.scenes.slice(1, 3)
  const entry = song.scenes[0].score.hits[0]
  assert.equal(entry.pinAttack, true)
  const pinned = renderChainStems(song)
  entry.pinAttack = false
  const free = renderChainStems(song)
  const at = pinned.starts[1]
  const window = (x: Float32Array) => x.subarray(at - 480, at + 480)
  assert.deepEqual(window(pinned.out), window(free.out))
  for (const lane of Object.keys(free.stems) as Array<keyof typeof free.stems>) {
    assert.deepEqual(window(pinned.stems[lane]), window(free.stems[lane]))
  }
})
