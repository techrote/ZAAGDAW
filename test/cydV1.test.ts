import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as turn } from 'node:timers/promises'
import { readCyd, type Point, type Port } from '../src/cyd.ts'
import { readCydV1, type CydAppearance, type CydFeedback } from '../src/cydV1.ts'

const hello = { protocol: 'webrack-control', version: 1 }
const manifest = {
  version: 1,
  deviceId: 'zaagdaw-xy',
  protocol: { id: 'webrack-control', version: 1 },
  ports: [{ id: 'xy', kind: 'event', direction: 'output', channels: 2 }],
  parameters: [],
  transports: ['serial-control'],
  capabilities: { notes: false, presets: false, state: false, telemetry: true },
}
const xy = { x: 0.1, y: 0.7, down: true }
const line = (obj: unknown) => JSON.stringify(obj) + '\n'
const response = (id: number, payload: unknown) => line({ version: 1, id, ok: true, payload })
const telemetry = (payload: unknown) => line({ version: 1, id: 0, type: 'telemetry', ok: true, payload })
const request = (id: number, type: string, payload: unknown = {}) => ({ version: 1, id, type, payload })
const greet = (id: number) => request(id, 'hello', { protocol: 'webrack-control', versions: [1] })
const bytes = (s: string) => new TextEncoder().encode(s)

// Use real stream scheduling and locking, with a scripted device on the other end.
function cable(failWrite = false) {
  const abort = new AbortController()
  const points: Point[] = []
  const calls: unknown[] = []
  const labels: [string, string] = ['Tilt', 'Grain']
  const stats = { ready: 0, cancels: 0, aborts: 0, closes: 0 }
  let wire!: ReadableStreamDefaultController<Uint8Array>
  const readable = new ReadableStream<Uint8Array>({
    start(c) {
      wire = c
    },
    cancel() {
      stats.cancels++
    },
  })
  const writable = new WritableStream<Uint8Array>({
    write(chunk) {
      if (failWrite) throw Error('Disconnected while writing')
      const data = new TextDecoder().decode(chunk)
      assert.match(data, /^[^\n]+\n$/)
      calls.push(JSON.parse(data))
    },
    abort() {
      stats.aborts++
    },
  })
  const port: Port = {
    readable,
    writable,
    async open(options) {
      assert.deepEqual(options, { baudRate: 115200, bufferSize: 32768, flowControl: 'none' })
    },
    async close() {
      assert.equal(readable.locked, false)
      assert.equal(writable.locked, false)
      stats.closes++
    },
  }
  function start(onPoint?: () => void) {
    const done = readCyd(
      port,
      abort.signal,
      (p) => {
        points.push(p)
        onPoint?.()
      },
      {
        ready: () => {
          stats.ready++
        },
        labels: () => labels,
      },
    )
    // Tests can attach the rejection assertion after injecting the device failure.
    void done.catch(() => {})
    return done
  }
  const send = (s: string) => wire.enqueue(bytes(s))
  return { abort, start, readable, writable, port, points, calls, labels, stats, wire, send }
}

test('CYD v1 negotiates before touch input and sends only axis labels or telemetry polls', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const c = cable()
  t.after(() => c.abort.abort())
  const done = c.start()
  await turn()
  assert.deepEqual(c.calls, [greet(1)])
  c.send('boot\r\nZXY 123 456 1\n' + telemetry(xy) + response(77, hello))
  const msg = bytes(response(1, hello))
  c.wire.enqueue(msg.subarray(0, -1))
  await turn()
  assert.equal(c.calls.length, 1)
  c.wire.enqueue(msg.subarray(-1))
  await turn()
  assert.deepEqual(c.calls[1], request(2, 'manifest/get'))
  c.send(response(1, hello) + telemetry(xy) + response(2, manifest))
  await turn()
  assert.deepEqual(c.points, [])
  assert.equal(c.stats.ready, 1)
  const axes = { x: 'Tilt', y: 'Grain' }
  assert.deepEqual(c.calls[2], request(3, 'zaagdaw/axes', axes))
  c.send(response(3, axes) + telemetry(xy))
  await turn()
  assert.deepEqual(c.points, [xy])
  t.mock.timers.tick(850)
  await turn()
  assert.deepEqual(c.calls[3], request(4, 'telemetry/get'))
  c.labels[0] = 'Pitch\n\u266f'
  c.labels[1] = '012345678901234567890123'
  const up = { x: 1, y: 0, down: false }
  c.send(response(3, xy) + response(4, up))
  await turn()
  assert.deepEqual(c.points, [xy, up])
  t.mock.timers.tick(850)
  await turn()
  assert.deepEqual(c.calls[4], request(5, 'zaagdaw/axes', { x: 'Pitch', y: '01234567890123456789' }))
  c.abort.abort()
  await done
  t.mock.timers.tick(5000)
  assert.equal(c.calls.length, 5)
  assert.deepEqual(c.stats, { ready: 1, cancels: 1, aborts: 1, closes: 1 })
})

test('Malformed and oversized frames do not leak into the next telemetry event', async (t) => {
  const c = cable()
  t.after(() => c.abort.abort())
  const done = c.start()
  await turn()
  c.send(response(1, hello) + response(2, manifest) + response(3, { x: 'Tilt', y: 'Grain' }))
  c.wire.enqueue(Uint8Array.of(255, 10))
  c.send('not JSON\n{}\n[]\n' + ' '.repeat(16385) + telemetry(xy))
  for (const invalid of [
    null,
    {},
    { ...xy, x: -0.1 },
    { ...xy, y: 1.1 },
    { ...xy, y: '1' },
    { ...xy, down: 1 },
  ])
    c.send(telemetry(invalid))
  c.send(response(0, xy) + line({ version: 1, type: 'other', ok: true, id: 0, payload: xy }))
  c.send(line({ version: 2, type: 'telemetry', ok: true, id: 0, payload: xy }))
  c.send(line({ version: 1, type: 'telemetry', ok: false, id: 0, payload: xy }))
  for (const byte of bytes(telemetry(xy))) c.wire.enqueue(Uint8Array.of(byte))
  await turn()
  assert.deepEqual(c.points, [xy])
  c.abort.abort()
  await done
})

test('Only a compatible WebRACK v1 XY output manifest enables the pad', async () => {
  for (const change of [
    { version: 2 },
    { deviceId: 'other' },
    { protocol: { ...manifest.protocol, version: 2 } },
    { protocol: { id: 'other', version: 1 } },
    { capabilities: { telemetry: false } },
    { transports: [] },
    { ports: [] },
    ...[{ id: 'none' }, { kind: 'audio' }, { direction: 'input' }, { channels: 1 }].map((k) => ({
      ports: [{ ...manifest.ports[0], ...k }],
    })),
  ]) {
    const c = cable()
    const done = c.start()
    await turn()
    c.send(response(1, hello) + response(2, { ...manifest, ...change }) + telemetry(xy))
    await assert.rejects(done, /ZAAGDAW XY/)
    assert.equal(c.stats.ready, 0)
    assert.equal(c.stats.closes, 1)
    assert.deepEqual(c.points, [])
    assert.equal(c.calls.length, 2)
  }
})

test('Protocol mismatch, command rejection, bad echo, EOF and write errors release the connection', async () => {
  for (const [s, error] of [
    [response(1, { ...hello, version: 2 }), /Incompatible/],
    [line({ version: 1, id: 1, ok: false }), /rejected hello/],
    [response(1, hello) + response(2, manifest) + response(3, { x: 'Grain', y: 'Tilt' }), /confirmation/],
    ['', /stream ended/],
  ] as const) {
    const c = cable()
    const done = c.start()
    await turn()
    if (s) c.send(s)
    else c.wire.close()
    await assert.rejects(done, error)
    assert.equal(c.stats.closes, 1)
  }
  const c = cable(true)
  await assert.rejects(c.start(), /Disconnected while writing/)
  assert.equal(c.stats.closes, 1)
  assert.equal(c.stats.cancels, 1)
})

test('A slow boot allows one fresh hello, ignores stale replies and times out cleanly', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const c = cable()
  const done = c.start()
  await turn()
  t.mock.timers.tick(2000)
  await turn()
  assert.deepEqual(c.calls, [greet(1), greet(2)])
  c.send(response(1, hello))
  await turn()
  t.mock.timers.tick(2000)
  await assert.rejects(done, /hello timed out/)
  assert.equal(c.stats.ready, 0)
  assert.equal(c.stats.closes, 1)
})

test('An aborted session suppresses any later frames already buffered in the same read', async () => {
  const c = cable()
  const done = c.start(() => c.abort.abort())
  await turn()
  c.send(response(1, hello) + response(2, manifest) + telemetry(xy) + telemetry({ ...xy, down: false }))
  await done
  assert.deepEqual(c.points, [xy])
  assert.equal(c.stats.closes, 1)
})

test('Cancellation and unavailable streams never strand the other serial lock', async () => {
  const c = cable()
  const read = (port: Port) =>
    readCydV1(
      port,
      c.abort.signal,
      () => {},
      () => {},
      () => c.labels,
    )
  await assert.rejects(read({ ...c.port, writable: null }))
  const lock = c.writable.getWriter()
  try {
    await assert.rejects(read(c.port))
    assert.equal(c.readable.locked, false)
  } finally {
    lock.releaseLock()
  }
  c.abort.abort()
  await read(c.port)
  assert.equal(c.writable.locked, false)
  assert.deepEqual(c.calls, [])
})

const feedbackType = 'zaagdaw/feedback'
const appearanceType = 'zaagdaw/appearance'
const display = { ...manifest, firmware: 'CYD-R2', extensions: [feedbackType] }
const both = { ...display, extensions: [feedbackType, appearanceType] }
const axes = { x: 'Tilt', y: 'Grain' }
const feedback = { phase: 32, level: 160, flags: 3, fx: 1 }
const native = { rotation: 0, invert: false, colors: [] }
const custom = { rotation: 3, invert: true, colors: ['#00ffff', '#000000', '#fd49ad', '#580abc', '#FEDCBA'] }

async function screen(
  t: test.TestContext,
  device: object,
  source?: () => CydFeedback,
  appearance?: () => CydAppearance,
) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  t.mock.method(performance, 'now', () => Date.now())
  const c = cable()
  let capabilities: boolean[] = []
  const done = readCydV1(
    c.port,
    c.abort.signal,
    (p) => c.points.push(p),
    (...supported) => {
      capabilities = supported
    },
    () => c.labels,
    source,
    appearance,
  )
  t.after(async () => {
    c.abort.abort()
    await done
  })
  const advance = async (ms: number) => {
    t.mock.timers.tick(ms)
    await turn()
  }
  await turn()
  c.send(response(1, hello) + response(2, device))
  await turn()
  assert.deepEqual(c.calls[2], request(3, 'zaagdaw/axes', axes))
  await advance(67)
  assert.equal(c.calls.length, 3, 'wait for confirmed axes')
  c.send(response(3, axes))
  await turn()
  await advance(1)
  return { ...c, advance, capabilities }
}

test('CYD v1 never sends display data to the original firmware', async (t) => {
  const c = await screen(t, manifest, () => assert.fail('R1 should never sample a meter'))
  await c.advance(850)
  assert.deepEqual(c.calls.slice(3), [request(4, 'telemetry/get')])
})

test('CYD v1 requires the host callback even on a display-capable controller', async (t) => {
  const c = await screen(t, both)
  assert.deepEqual(c.capabilities, [true, true])
  await c.advance(850)
  assert.deepEqual(c.calls.slice(3), [request(4, 'telemetry/get')])
})

test('Feedback-only firmware never receives appearance settings', async (t) => {
  let reads = 0
  const c = await screen(
    t,
    display,
    () => feedback,
    () => {
      reads++
      return custom
    },
  )
  assert.deepEqual(c.capabilities, [true, false])
  assert.deepEqual(c.calls[3], request(4, feedbackType, feedback))
  c.send(response(4, {}))
  await turn()
  await c.advance(200)
  assert.equal(reads, 0)
  assert.equal(c.calls.length, 4)
})

test('Appearance negotiates independently and sends only changed, valid snapshots', async (t) => {
  let look: CydAppearance = native
  const c = await screen(
    t,
    { ...manifest, extensions: [appearanceType] },
    () => feedback,
    () => look,
  )
  assert.deepEqual(c.capabilities, [false, true])
  assert.deepEqual(c.calls[3], request(4, appearanceType, native))
  c.send(response(4, { applied: true }))
  await turn()
  for (const invalid of [
    { rotation: 4 },
    { rotation: 1.5 },
    { colors: custom.colors.slice(1) },
    { colors: [...custom.colors.slice(1), '#0011ff33'] },
  ]) {
    look = { ...custom, ...invalid }
    await c.advance(84)
    assert.equal(c.calls.length, 4)
  }
  look = { ...custom, colors: [...custom.colors] }
  Object.assign(look, { extra: 'ignored' })
  await c.advance(83)
  assert.equal(c.calls.length, 4)
  await c.advance(1)
  assert.deepEqual(c.calls[4], request(5, appearanceType, custom))
  c.send(response(5, { applied: true }))
  await turn()
  await c.advance(84)
  assert.equal(c.calls.length, 5)
  look.colors[1] = '#887766'
  await c.advance(84)
  assert.deepEqual(c.calls[5], request(6, appearanceType, { ...custom, colors: look.colors }))
  c.send(response(6, { applied: true }))
  await turn()
  look = native
  await c.advance(84)
  assert.deepEqual(c.calls[6], request(7, appearanceType, native))
  c.send(response(7, { applied: true }))
  await turn()
  await c.advance(200)
  assert.deepEqual(c.calls[7], request(8, 'telemetry/get'))
})

test('Slow replies share time between appearance, beat feedback, labels and heartbeat', async (t) => {
  const live = { ...feedback }
  let look: CydAppearance = native
  const c = await screen(
    t,
    both,
    () => live,
    () => look,
  )
  assert.deepEqual(c.calls[3], request(4, feedbackType, feedback))
  await c.advance(150)
  c.send(response(4, {}))
  await turn()
  await c.advance(1)
  assert.deepEqual(c.calls[4], request(5, appearanceType, native))
  c.send(telemetry(xy))
  look = custom
  live.phase = 88
  c.labels[1] = 'Bite'
  await c.advance(150)
  assert.deepEqual(c.points, [xy])
  assert.equal(c.calls.length, 5)
  c.send(response(5, { applied: true }))
  await turn()
  await c.advance(1)
  const changed = { ...axes, y: 'Bite' }
  assert.deepEqual(c.calls[5], request(6, 'zaagdaw/axes', changed))
  c.send(response(6, changed))
  await turn()
  await c.advance(1)
  assert.deepEqual(c.calls[6], request(7, feedbackType, live))
  await c.advance(150)
  live.phase = 200
  c.send(response(7, {}))
  await turn()
  await c.advance(1)
  assert.deepEqual(c.calls[7], request(8, appearanceType, custom))
  await c.advance(400)
  c.send(response(8, { applied: true }))
  await turn()
  await c.advance(1)
  assert.deepEqual(c.calls[8], request(9, 'telemetry/get'))
})

test('An unconfirmed appearance command leaves touch and beat feedback live', async (t) => {
  const live = { ...feedback }
  const c = await screen(
    t,
    both,
    () => live,
    () => custom,
  )
  c.send(response(4, {}))
  await turn()
  await c.advance(1)
  assert.deepEqual(c.calls[4], request(5, appearanceType, custom))
  c.send(response(5, { applied: false }) + telemetry(xy))
  await turn()
  assert.deepEqual(c.calls[5], request(6, 'telemetry/get'))
  assert.deepEqual(c.points, [xy])
  live.phase = 120
  c.send(response(6, {}))
  await turn()
  await c.advance(100)
  assert.deepEqual(c.calls[6], request(7, feedbackType, live))
})

test('A missing appearance reply falls back to touch while ignoring a late acknowledgement', async (t) => {
  const c = await screen(t, both, undefined, () => custom)
  assert.deepEqual(c.calls[3], request(4, appearanceType, custom))
  await c.advance(2000)
  assert.deepEqual(c.calls[4], request(5, 'telemetry/get'))
  c.send(response(4, { applied: true }) + telemetry(xy) + response(5, { ...xy, down: false }))
  await turn()
  assert.deepEqual(c.points, [xy, { ...xy, down: false }])
  await c.advance(850)
  assert.deepEqual(c.calls.slice(5), [request(6, 'telemetry/get')])
})

test('Display feedback samples the latest values at 15 Hz while touch and axis changes remain live', async (t) => {
  const live = { ...feedback }
  const c = await screen(t, display, () => live)
  assert.deepEqual(c.calls[3], request(4, feedbackType, feedback))
  c.send(response(4, { fps: 23, samples: 99 }))
  await turn()
  live.phase = 49
  await c.advance(66)
  assert.equal(c.calls.length, 4)
  await c.advance(1)
  assert.deepEqual(c.calls[4], request(5, feedbackType, { ...feedback, phase: 49 }))
  // Delayed acknowledgement. Keep receiving touch, with no queued visual frames.
  live.phase = 58
  c.send(telemetry(xy))
  await c.advance(300)
  assert.deepEqual(c.points, [xy])
  assert.equal(c.calls.length, 5)
  c.labels[0] = 'Beat time'
  c.send(response(5, {}))
  await turn()
  await c.advance(1)
  const next = { ...axes, x: 'Beat time' }
  assert.deepEqual(c.calls[5], request(6, 'zaagdaw/axes', next))
  Object.assign(live, { phase: 84.7, level: 260, flags: -3, fx: 8, extra: 'ignored' })
  c.send(response(6, next))
  await turn()
  await c.advance(1)
  assert.deepEqual(c.calls[6], request(7, feedbackType, { phase: 85, level: 255, flags: 0, fx: 3 }))
  c.send(response(7, {}))
  await turn()
  await c.advance(200)
  assert.equal(c.calls.length, 7, 'unchanged visual state is silent')
  await c.advance(220)
  assert.deepEqual(c.calls.slice(7), [request(8, 'telemetry/get')])
})

test('A rejected display command falls back to ordinary touch polling', async (t) => {
  const c = await screen(t, display, () => feedback)
  c.send(line({ version: 1, id: 4, ok: false }) + telemetry(xy))
  await turn()
  assert.deepEqual(c.calls[4], request(5, 'telemetry/get'))
  assert.deepEqual(c.points, [xy])
  c.send(response(5, { ...xy, down: false }))
  await turn()
  await c.advance(850)
  assert.deepEqual(c.calls.slice(5), [request(6, 'telemetry/get')])
})

test('A missing display reply and a late acknowledgement cannot wedge incoming gestures', async (t) => {
  const c = await screen(t, display, () => feedback)
  await c.advance(2000)
  assert.deepEqual(c.calls[4], request(5, 'telemetry/get'))
  c.send(response(4, {}) + telemetry(xy) + response(5, { ...xy, down: false }))
  await turn()
  assert.deepEqual(c.points, [xy, { ...xy, down: false }])
})
