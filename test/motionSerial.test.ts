import test from 'node:test'
import assert from 'node:assert/strict'
import { motionDevice, openMotion, isMotion, type MotionSample } from '../src/motionSerial.ts'
const manifest = {
  version: 1,
  deviceId: 'zaagdaw-motion',
  protocol: { id: 'webrack-control', version: 1 },
  transports: ['serial-control'],
  capabilities: { telemetry: true },
  ports: ['tilt', 'touch', 'gyro'].map((id) => ({
    id,
    kind: 'event',
    direction: 'output',
    channels: id === 'gyro' ? 3 : 2,
  })),
}
const sample: MotionSample = {
  seq: 1,
  ms: 8,
  epoch: 1,
  cal: 32,
  ready: true,
  addr: 107,
  pitch: 3.5,
  roll: -2.2,
  gx: 12,
  gy: 0,
  gz: 2,
  accel: 1,
  left: false,
  right: false,
  tl: 0,
  tr: 0.3,
  fault: 0,
}
function port(device = manifest) {
  let push!: ReadableStreamDefaultController<Uint8Array>
  const commands: string[] = []
  const out = new TextEncoder()
  const send = (msg: object) => {
    const buf = out.encode(JSON.stringify({ version: 1, ok: true, ...msg }) + '\n')
    push.enqueue(buf.slice(0, 19))
    push.enqueue(buf.slice(19))
  }
  let closed = false
  const p = {
    commands,
    send,
    unplug: () => push.close(),
    get closed() {
      return closed
    },
    readable: new ReadableStream<Uint8Array>({
      start(c) {
        push = c
      },
    }),
    writable: new WritableStream<Uint8Array>({
      write(data) {
        const { id, type } = JSON.parse(new TextDecoder().decode(data))
        commands.push(type)
        const payload =
          type === 'hello'
            ? { protocol: 'webrack-control', version: 1 }
            : type === 'manifest/get'
              ? device
              : type === 'telemetry/get'
                ? sample
                : {}
        send({ id, payload })
      },
    }),
    async open() {
      push.enqueue(out.encode('startup\n' + 'x'.repeat(17000) + '\n'))
    },
    async close() {
      assert.ok(!p.readable.locked && !p.writable.locked)
      closed = true
    },
  }
  return p
}
test('Motion requires its own identity, telemetry and typed event outputs', async () => {
  assert.equal(motionDevice(manifest), true)
  assert.equal(motionDevice({ ...manifest, ports: manifest.ports.slice(0, 2) }), false)
  const dev = port({ ...manifest, deviceId: 'zaagdaw-xy' })
  await assert.rejects(
    openMotion(
      dev,
      () => assert.fail(),
      () => assert.fail(),
    ),
    /S3 Motion/,
  )
  assert.deepEqual(dev.commands, ['hello', 'manifest/get'])
  assert.ok(dev.closed)
})
test('Unready devices report diagnostics but cannot produce valid ready frames with fault or missing IMU', () => {
  assert.equal(isMotion({ ...sample, addr: 0, fault: 1, ready: false, cal: 0 }), true)
  for (const bad of [
    { addr: 0 },
    { fault: 1 },
    { left: 1 },
    { seq: 1.5 },
    { tl: 999 },
    { cal: 0 },
    { pitch: NaN },
  ])
    assert.equal(isMotion({ ...sample, ...bad }), false)
})
test('Motion serial reconstructs split frames, ignores bad envelopes and closes both locks', async () => {
  const dev = port(),
    frames: MotionSample[] = []
  const link = await openMotion(
    dev,
    (f) => frames.push(f),
    () => assert.fail(),
  )
  dev.send({ id: 0, type: 'telemetry', payload: { ...sample, seq: 2, left: true } })
  dev.send({ id: 0, type: 'telemetry', payload: { ...sample, seq: 3, cal: 12 } })
  dev.send({ id: 0, type: 'unrelated', payload: sample })
  await link.recenter()
  await link.recover()
  assert.deepEqual(dev.commands, [
    'hello',
    'manifest/get',
    'telemetry/get',
    'zaagdaw/recenter',
    'zaagdaw/recover',
  ])
  assert.deepEqual(
    frames.map((f) => f.left),
    [false, true],
  )
  await link.close()
  await link.close()
  assert.ok(dev.closed)
})
test('Stream EOF emits one disconnect and does not reopen the port', async () => {
  const dev = port()
  const errors: string[] = []
  const link = await openMotion(
    dev,
    () => {},
    (e) => errors.push(e),
  )
  dev.unplug()
  await new Promise((resolve) => setTimeout(resolve, 20))
  await link.close()
  assert.equal(errors.length, 1)
  assert.ok(dev.closed)
})
