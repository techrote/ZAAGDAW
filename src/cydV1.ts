import type { Port } from './cyd.ts'
type Point = { x: number; y: number; down: boolean }
type Fields = Record<string, unknown>
function fields(v: unknown): v is Fields {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}
function point(v: Fields): v is Fields & Point {
  const axis = (n: unknown) => typeof n === 'number' && n >= 0 && n <= 1
  return axis(v.x) && axis(v.y) && typeof v.down === 'boolean'
}
function compatible(v: Fields) {
  return (
    v.version === 1 &&
    v.deviceId === 'zaagdaw-xy' &&
    fields(v.protocol) &&
    v.protocol.id === 'webrack-control' &&
    v.protocol.version === 1 &&
    fields(v.capabilities) &&
    v.capabilities.telemetry === true &&
    Array.isArray(v.transports) &&
    v.transports.includes('serial-control') &&
    Array.isArray(v.ports) &&
    v.ports.some(
      (p) => fields(p) && p.id === 'xy' && p.direction === 'output' && p.kind === 'event' && p.channels === 2,
    )
  )
}

// Narrow WebRACK control v1 client. No MIDI, state or parameter writes.
// One outstanding request at a time. Boot chatter and stale replies are inert.
export async function readCydV1(
  port: Port,
  signal: AbortSignal,
  accept: (p: Point) => void,
  ready: () => void,
  labels: () => [string, string],
) {
  if (signal.aborted) return
  if (!port.readable || !port.writable) throw Error('Open both serial streams to use WebRACK mode.')
  if (port.readable.locked || port.writable.locked) throw Error('Serial stream already in use')
  const reader = port.readable.getReader()
  const writer = port.writable.getWriter()
  const encoder = new TextEncoder(),
    decoder = new TextDecoder('utf-8', { fatal: true })
  const bytes = new Uint8Array(16384)
  let size = 0,
    serial = 0,
    enabled = false,
    closed = false,
    attempts = 0
  let last = '',
    type = '',
    timer: ReturnType<typeof setTimeout>,
    ping: ReturnType<typeof setTimeout>
  let finish!: () => void, fail!: (e: unknown) => void
  const end = new Promise<void>((resolve, reject) => {
    finish = resolve
    fail = reject
  })
  function request(name: string, payload: Fields = {}) {
    if (closed || signal.aborted) return
    const id = ++serial
    type = name
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (name === 'hello' && attempts++ === 0 && writer.desiredSize !== 0) hello()
      else fail(Error('CYD ' + name + ' timed out. Check calibration and the selected protocol.'))
    }, 2000)
    writer.write(encoder.encode(JSON.stringify({ version: 1, id, type, payload }) + '\n')).catch(fail)
  }
  function hello() {
    request('hello', { protocol: 'webrack-control', versions: [1] })
  }
  function poll() {
    const [x, y] = labels().map((n) => n.replace(/[^\x20-\x7e]/g, '').slice(0, 20))
    if (last !== JSON.stringify([x, y])) {
      last = JSON.stringify([x, y])
      request('zaagdaw/axes', { x, y })
    } else request('telemetry/get')
  }
  function frame(line: Uint8Array) {
    let msg: unknown
    try {
      msg = JSON.parse(decoder.decode(line))
    } catch {
      return
    }
    if (!fields(msg) || msg.version !== 1) return
    const data = msg.payload
    if (msg.id === 0) {
      if (enabled && msg.type === 'telemetry' && msg.ok === true && fields(data) && point(data)) accept(data)
      return
    }
    if (msg.id !== serial || !type) return
    const reply = type
    type = ''
    clearTimeout(timer)
    if (msg.ok !== true || !fields(data)) throw Error('CYD rejected ' + reply)
    if (reply === 'hello') {
      if (data.protocol !== 'webrack-control' || data.version !== 1)
        throw Error('Incompatible WebRACK protocol')
      request('manifest/get')
    } else if (reply === 'manifest/get') {
      if (!compatible(data)) throw Error('Select a ZAAGDAW XY controller with WebRACK v1 firmware.')
      enabled = true
      ready()
      poll()
    } else {
      if (reply === 'zaagdaw/axes' && JSON.stringify([data.x, data.y]) !== last)
        throw Error('CYD axis confirmation did not match')
      if (reply === 'telemetry/get' && point(data)) accept(data)
      ping = setTimeout(poll, 850)
    }
  }
  async function read() {
    while (!closed) {
      const { done, value } = await reader.read()
      if (done) {
        if (!closed) throw Error('CYD stream ended')
        return
      }
      for (const byte of value) {
        if (closed || signal.aborted) return
        if (byte === 10) {
          if (size && size <= bytes.length) frame(bytes.subarray(0, size))
          size = 0
        } else if (size < bytes.length) bytes[size++] = byte
        else size = bytes.length + 1
      }
    }
  }
  signal.addEventListener('abort', finish, { once: true })
  const reading = read().catch(fail)
  try {
    hello()
    await end
  } finally {
    closed = true
    signal.removeEventListener('abort', finish)
    clearTimeout(timer!)
    clearTimeout(ping!)
    const settle = Promise.allSettled([reader.cancel(), writer.abort(), reading])
    let expiry: ReturnType<typeof setTimeout> | undefined
    await Promise.race([
      settle,
      new Promise((resolve) => {
        expiry = setTimeout(resolve, 1000)
      }),
    ])
    clearTimeout(expiry)
    reader.releaseLock()
    writer.releaseLock()
  }
}
