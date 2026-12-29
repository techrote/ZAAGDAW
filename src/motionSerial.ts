import type { MotionFrame } from './motionLogic.ts'
import type { Port } from './cyd.ts'

export type MotionSample = MotionFrame & { cal: number; tl: number; tr: number; fault: number; addr: number }
export type MotionLink = { close(): Promise<void>; recenter(): Promise<void>; recover(): Promise<void> }
type Dict = Record<string, unknown>
const dict = (v: unknown): v is Dict => !!v && typeof v === 'object' && !Array.isArray(v)
const unsigned = (v: unknown, max = 0xffffffff) =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max
const between = (v: unknown, a: number, b: number) => typeof v === 'number' && v >= a && v <= b

export function isMotion(v: unknown): v is MotionSample {
  if (!dict(v)) return false
  return (
    unsigned(v.seq) &&
    unsigned(v.ms) &&
    unsigned(v.epoch) &&
    unsigned(v.cal, 32) &&
    unsigned(v.fault, 255) &&
    between(v.pitch, -360, 360) &&
    between(v.roll, -360, 360) &&
    ['gx', 'gy', 'gz'].every((k) => between(v[k], -4096, 4096)) &&
    between(v.accel, 0, 32) &&
    between(v.tl, 0, 8) &&
    between(v.tr, 0, 8) &&
    typeof v.left === 'boolean' &&
    typeof v.right === 'boolean' &&
    typeof v.ready === 'boolean' &&
    (v.addr === 106 || v.addr === 107 || (!v.ready && v.addr === 0)) &&
    (!v.ready || (v.fault === 0 && v.cal === 32))
  )
}

export function motionDevice(m: unknown) {
  if (
    !dict(m) ||
    m.version !== 1 ||
    m.deviceId !== 'zaagdaw-motion' ||
    !dict(m.protocol) ||
    m.protocol.id !== 'webrack-control' ||
    m.protocol.version !== 1 ||
    !dict(m.capabilities) ||
    m.capabilities.telemetry !== true ||
    !Array.isArray(m.transports) ||
    !m.transports.includes('serial-control')
  )
    return false
  const ports = m.ports
  return (
    Array.isArray(ports) &&
    ['tilt', 'touch', 'gyro'].every((id) =>
      ports.some(
        (p) =>
          dict(p) &&
          p.id === id &&
          p.direction === 'output' &&
          p.kind === 'event' &&
          p.channels === (id === 'gyro' ? 3 : 2),
      ),
    )
  )
}

// Only the explicit Motion button can open a port. The MCU outputs current
// samples, never a request backlog. The command lane is independent of touch.
export async function connectMotion(
  accept: (v: MotionSample) => void,
  lost: (reason: string) => void,
): Promise<MotionLink> {
  const serial = (navigator as Navigator & { serial?: { requestPort(o: unknown): Promise<Port> } }).serial
  if (!serial) throw Error('Web Serial unavailable. Open in desktop Chrome or Edge.')
  const port = await serial.requestPort({ filters: [{ usbVendorId: 0x303a, usbProductId: 0x4001 }] })
  return openMotion(port, accept, lost)
}

export async function openMotion(
  port: Port,
  accept: (v: MotionSample) => void,
  lost: (reason: string) => void,
): Promise<MotionLink> {
  const opening = port.open({ baudRate: 115200, bufferSize: 32768, flowControl: 'none' })
  let deadline: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      opening,
      new Promise<never>((_, no) => {
        deadline = setTimeout(() => no(Error('Serial open timed out')), 3500)
      }),
    ])
  } catch (e) {
    void opening.then(() => port.close()).catch(() => {})
    throw e
  } finally {
    clearTimeout(deadline)
  }
  if (!port.readable || !port.writable || port.readable.locked || port.writable.locked) {
    await port.close().catch(() => {})
    throw Error('Motion needs a free two-way USB serial port.')
  }
  const reader = port.readable.getReader(),
    writer = port.writable.getWriter()
  const encoder = new TextEncoder(),
    decoder = new TextDecoder('utf-8', { fatal: true })
  let closed = false,
    enabled = false,
    id = 0
  let ping: ReturnType<typeof setInterval> | undefined
  let pending: { id: number; complete: (v: Dict) => void; cancel: (err: Error) => void } | undefined
  let releasing: Promise<void> | undefined
  function close() {
    if (releasing) return releasing
    closed = true
    clearInterval(ping)
    pending?.cancel(Error('Motion disconnected'))
    releasing = (async () => {
      let timer: ReturnType<typeof setTimeout> | undefined
      await Promise.race([
        Promise.allSettled([reader.cancel(), writer.abort()]),
        new Promise((resolve) => {
          timer = setTimeout(resolve, 1000)
        }),
      ])
      clearTimeout(timer)
      reader.releaseLock()
      writer.releaseLock()
      await port.close().catch(() => {})
    })()
    return releasing
  }
  function fail(reason: string) {
    if (closed) return
    void close()
    if (enabled) lost(reason)
  }
  function ask(type: string, payload: Dict = {}) {
    return new Promise<Dict>((resolve, reject) => {
      if (closed || pending) return reject(Error(closed ? 'Disconnected' : 'Wait for the current command.'))
      const n = ++id
      const expire = setTimeout(
        () => pending?.cancel(Error('Motion ' + type + ' timed out. Reconnect the S3.')),
        1800,
      )
      const finish = () => {
        clearTimeout(expire)
        pending = undefined
      }
      pending = {
        id: n,
        complete(v) {
          finish()
          resolve(v)
        },
        cancel(e) {
          finish()
          reject(e)
        },
      }
      writer
        .write(encoder.encode(JSON.stringify({ version: 1, id: n, type, payload }) + '\n'))
        .catch(() => fail('USB write failed'))
    })
  }
  async function read() {
    const buf = new Uint8Array(16384)
    let len = 0
    while (!closed) {
      const { value, done } = await reader.read()
      if (done) return fail('S3 unplugged')
      for (const b of value) {
        if (closed) return
        if (b !== 10) {
          if (len < buf.length) buf[len++] = b
          else len = buf.length + 1
          continue
        }
        const size = len
        len = 0
        if (!size || size > buf.length) continue
        let data: unknown
        try {
          data = JSON.parse(decoder.decode(buf.subarray(0, size)))
        } catch {
          continue
        }
        if (!dict(data) || data.version !== 1) continue
        if (data.id === 0) {
          if (enabled && data.ok === true && data.type === 'telemetry' && isMotion(data.payload))
            accept(data.payload)
        } else if (pending && data.id === pending.id) {
          if (data.ok === true && dict(data.payload)) pending.complete(data.payload)
          else pending.cancel(Error('S3 rejected the command.'))
        }
      }
    }
  }
  void read().catch(() => fail('Motion input stopped'))
  try {
    const hello = await ask('hello', { protocol: 'webrack-control', versions: [1] })
    if (hello.protocol !== 'webrack-control' || hello.version !== 1 || !motionDevice(await ask('manifest/get')))
      throw Error('Choose ZAAGDAW S3 Motion with tilt, touch and gyro inputs.')
    const frame = await ask('telemetry/get')
    if (!isMotion(frame) || closed) throw Error('Check S3 motion firmware and data format.')
    enabled = true
    accept(frame)
    // A heartbeat confirms liveness. Never replay its potentially older sample.
    let heartbeat: Promise<unknown> | undefined
    ping = setInterval(() => {
      if (!pending && !closed)
        heartbeat = ask('telemetry/get')
          .catch(() => fail('Motion heartbeat lost'))
          .finally(() => {
            heartbeat = undefined
          })
    }, 900)
    const command = async (name: string) => {
      // A request for a fresh neutral should not drop the port just because
      // the scheduled telemetry poll is still crossing the wire.
      if (heartbeat) await heartbeat
      await ask(name)
    }
    return { close, recenter: () => command('zaagdaw/recenter'), recover: () => command('zaagdaw/recover') }
  } catch (e) {
    await close()
    throw e
  }
}
