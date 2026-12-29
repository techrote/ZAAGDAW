import assert from 'node:assert/strict'
import test from 'node:test'
import { cydParser, mapCyd, readCyd, type Port, type Point } from '../src/cyd.ts'

const bytes = (s: string) => new TextEncoder().encode(s)
test('ZXY handles arbitrary chunk boundaries, multiple samples per read, CRLF and lift', () => {
  const out: Point[] = []
  const feed = cydParser((p) => out.push(p))
  for (const chunk of ['boot:0x24\nZX', 'Y 0 40', '95 1\r', '\nZXY 123 456 1\nZXY 123 456 0\n'])
    feed(bytes(chunk))
  assert.deepEqual(out, [
    { x: 0, y: 1, down: true },
    { x: 123 / 4095, y: 456 / 4095, down: true },
    { x: 123 / 4095, y: 456 / 4095, down: false },
  ])
})

test('ZXY discards noise, overlong lines and malformed positions, then resumes', () => {
  const out: Point[] = []
  const feed = cydParser((p) => out.push(p))
  feed(bytes('x'.repeat(50000) + 'ZXY 0 0 1\n'))
  feed(bytes('ZXY -1 2 1\nZXY 4096 0 1\nZXY 0.5 0 1\nZXY 0 0 2\nZXY 1 1 1 extra\n{"id":0}\nZXY 4095 0 1\n'))
  assert.deepEqual(out, [{ x: 1, y: 0, down: true }])
})

test('XY emits a simultaneous normalized pair, including restricted, reversed and disabled axes', () => {
  const point = { x: 0.25, y: 0.625 }
  assert.deepEqual(mapCyd(point, { key: 'tilt', from: 0.25, to: 0.75 }, { key: 'grain', from: 1, to: 0 }), {
    tilt: 0.375,
    grain: 0.375,
  })
  assert.deepEqual(mapCyd(point, { key: 'pitch', from: 0, to: 1 }, { key: '', from: 1, to: 0 }), {
    pitch: 0.25,
  })
})

test('Read-only USB never writes, abort drops stale input and releases the reader before closing', async () => {
  const ac = new AbortController(),
    out: Point[] = []
  const events: string[] = []
  let stream!: ReadableStreamDefaultController<Uint8Array>
  const port: Port = {
    async open(options) {
      assert.deepEqual(options, { baudRate: 115200, bufferSize: 32768, flowControl: 'none' })
      events.push('open')
    },
    readable: new ReadableStream({
      start(c) {
        stream = c
      },
      cancel() {
        events.push('cancel')
      },
    }),
    writable: new WritableStream({
      write() {
        events.push('write')
      },
    }),
    async close() {
      assert.equal(this.readable?.locked, false)
      assert.equal(this.writable?.locked, false)
      events.push('close')
    },
  }
  const done = readCyd(port, ac.signal, (p) => {
    out.push(p)
    ac.abort()
  })
  stream.enqueue(bytes('ZXY 1 2 1\nZXY 1 2 0\n'))
  await done
  assert.equal(out.length, 1)
  assert.deepEqual(events, ['open', 'cancel', 'close'])
})

test('Cancelled USB open retires its port and does not acquire either stream', async () => {
  let closed = false
  const ac = new AbortController()
  const port: Port = {
    open: async () => {
      ac.abort()
    },
    get readable(): null {
      throw Error('Unexpected read')
    },
    get writable(): null {
      throw Error('Unexpected write')
    },
    close: async () => {
      closed = true
    },
  }
  await readCyd(port, ac.signal, () => {})
  assert.equal(closed, true)
})
