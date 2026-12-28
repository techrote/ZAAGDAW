import test from 'node:test'
import assert from 'node:assert/strict'
import { strFromU8, unzipSync } from 'fflate'
import { create, hit, resize } from '../src/score.ts'
import { type Chain, renderChain, renderChainStems, validateChain } from '../src/chain.ts'
import { widthPreview } from '../src/width.ts'
import { chainArchive } from '../src/chainPrint.ts'
import { compare } from '../src/variations.ts'

function project(): Chain {
  return {
    version: 'zaagdaw/chain-1',
    name: 'Wet joins',
    scenes: [193, 175, 186].map((bpm, i) => {
      const score = create(5)
      resize(score, 1)
      score.sr = 44100
      score.bpm = bpm
      score.aux.chorus = i === 1 ? 0 : 0.73
      score.aux.harmony = 0.3
      if (!i) score.hits[3] = hit(3, 'drag')
      if (i === 1) {
        score.hits[0] = hit(0, 'rest')
        score.hits[1].pinAttack = true
      }
      return { score, transition: 'carry', repeat: i === 0 ? 2 : 1, width: i === 2 ? [1, 0] : [0.4, 0.92] }
    }),
  }
}

test('Stereo preview and export follow the same carries, clock, master and fades', () => {
  const c = project()
  const snapshots: Float32Array[] = []
  const a = renderChain(c, (end, p) => snapshots.push(p.side!.slice(0, end)), true)
  const b = renderChainStems(c)
  const mono = renderChain(compare(c, 'width').a)
  assert.deepEqual(b.out, mono.out)
  assert.equal(mono.side, undefined)
  assert.deepEqual(a.side, b.side)
  for (const x of snapshots) assert.deepEqual(a.side!.slice(0, x.length), x)
  assert.ok(
    a.side!.subarray(a.starts[1], a.starts[1] + 4200).some((x) => Math.abs(x) > 0.001),
    'FX carry should still be stereo',
  )
  assert.deepEqual(widthPreview(c, a), b.side)
  c.scenes[0].width = [0, 0]
  const edited = renderChain(c)
  assert.deepEqual(widthPreview(c, a), edited.side)
  assert.ok(edited.side!.subarray(0, a.starts[1]).every((x) => x === 0))
  assert.deepEqual(edited.out, b.out)
  for (const bad of [[1], [-1, 1], [1, 1.2], [1, NaN], [false, 0], {}, null]) {
    Object.assign(c.scenes[0], { width: bad })
    assert.throws(() => validateChain(c), /width/)
  }
})

test('Stereo stem ZIP reconstructs the interleaved master at unity, both channels', () => {
  const c = project()
  const { out, side } = renderChain(c)
  const files = unzipSync(chainArchive(c))
  const m = JSON.parse(strFromU8(files['manifest.json']))
  assert.equal(m.channels, 2)
  assert.deepEqual(JSON.parse(strFromU8(files[m.score])), c)
  const read = (p: string, n: number) => {
    const wav = files[p]
    assert.equal(wav[22], n)
    return new Float32Array(wav.slice(-4 * n * out.length).buffer)
  }
  const master = read(m.master.file, 2),
    sum = new Float32Array(master.length)
  for (const path of m.sumOrder) {
    const stereo = path === m.width.file
    const channel = read(path, stereo ? 2 : 1)
    for (let i = 0; i < sum.length; i++) sum[i] += channel[stereo ? i : i >> 1]
  }
  let e = 0
  for (let i = 0; i < out.length; i++) {
    const l = master[2 * i],
      r = master[2 * i + 1]
    assert.equal(l, Math.fround(out[i] + side![i]))
    assert.equal(r, Math.fround(out[i] - side![i]))
    assert.ok(Math.abs((l + r) * 0.5 - out[i]) < 6e-8)
    e = Math.max(e, Math.abs(l - sum[2 * i]), Math.abs(r - sum[2 * i + 1]))
  }
  assert.equal(e, m.maxFloat32NullError)
  assert.ok(e < 2e-7)
})
