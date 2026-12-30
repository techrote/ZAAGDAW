import type { Port } from './cyd.ts'
import { slotSync, type CydDeck } from './cydScenes.ts'
const sceneType = 'zaagdaw/scenes'
export type CydFeedback = { phase: number; level: number; flags: number; fx: number }
export type CydAppearance = { rotation: number; invert: boolean; colors: string[] }
const effect = 'zaagdaw/feedback'
const appearanceType = 'zaagdaw/appearance'
const heartbeatMs = 850
const frameMs = 67
const appearanceMs = 84

function appearanceFrame({ rotation, invert, colors }: CydAppearance): CydAppearance | undefined {
  if (!Number.isInteger(rotation) || rotation < 0 || rotation > 3 || typeof invert !== 'boolean') return
  // Empty selects each pad effect's native palette.
  if (!Array.isArray(colors) || (colors.length !== 0 && colors.length !== 5)) return
  for (const color of colors) if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) return
  return { rotation, invert, colors }
}

function feedbackFrame(frame: CydFeedback): CydFeedback {
  // Keep the return path strictly bounded even if a meter is still warming up.
  const integer = (value: number, max: number) =>
    Number.isFinite(value) ? Math.max(0, Math.min(max, Math.round(value))) : 0
  return {
    phase: integer(frame.phase, 255),
    level: integer(frame.level, 255),
    flags: integer(frame.flags, 15),
    fx: integer(frame.fx, 3),
  }
}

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
  ready: (hasFeedback: boolean, hasAppearance: boolean) => void,
  labels: () => [string, string],
  feedback?: () => CydFeedback,
  appearance?: () => CydAppearance,
  bank?: CydDeck,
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
  let scenes: ReturnType<typeof slotSync> | undefined,
    nextScene = 0
  let visual: typeof feedback,
    style: typeof appearance,
    previous = '',
    previousStyle = '',
    nextFrame = 0,
    nextStyle = 0,
    nextHeartbeat = 0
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
      else if ((name === effect || name === appearanceType || name === sceneType) && writer.desiredSize !== 0)
        stopExtension(name)
      else fail(Error('CYD ' + name + ' timed out. Check calibration and the selected protocol.'))
    }, 2000)
    writer.write(encoder.encode(JSON.stringify({ version: 1, id, type, payload }) + '\n')).catch(fail)
  }
  function hello() {
    request('hello', { protocol: 'webrack-control', versions: [1] })
  }
  function stopExtension(name: string) {
    // A rejected display extension must not disable touch or the other extension.
    if (name === effect) visual = undefined
    else if (name === sceneType) {
      scenes = undefined
      bank?.status('rejected')
    } else style = undefined
    nextHeartbeat = performance.now() + heartbeatMs
    request('telemetry/get')
  }
  function schedule() {
    const due = Math.min(
      scenes ? nextScene : Infinity,
      visual ? nextFrame : Infinity,
      style ? nextStyle : Infinity,
      nextHeartbeat,
    )
    const delay = visual || style || scenes ? Math.max(0, Math.ceil(due - performance.now())) : heartbeatMs
    ping = setTimeout(poll, delay)
  }
  function poll() {
    if (closed || signal.aborted) return
    const now = performance.now()
    if ((visual || style || scenes) && now >= nextHeartbeat) {
      nextHeartbeat = now + heartbeatMs
      return request('telemetry/get')
    }
    const [x, y] = labels().map((n) => n.replace(/[^\x20-\x7e]/g, '').slice(0, 20))
    if (last !== JSON.stringify([x, y])) {
      last = JSON.stringify([x, y])
      return request('zaagdaw/axes', { x, y })
    }
    if (!visual && !style && !scenes) return request('telemetry/get')
    if (
      scenes &&
      now >= nextScene &&
      (!visual || nextScene <= nextFrame) &&
      (!style || nextScene <= nextStyle)
    ) {
      nextScene = now + 67
      try {
        const packet = scenes.next()
        if (packet) return request(sceneType, packet)
      } catch {
        return stopExtension(sceneType)
      }
    }
    // Service the oldest pending display update first on a slow link.
    if (style && now >= nextStyle && (!visual || nextStyle < nextFrame)) {
      nextStyle = now + appearanceMs
      let payload: CydAppearance | undefined
      try {
        payload = appearanceFrame(style())
      } catch {
        return stopExtension(appearanceType)
      }
      if (payload) {
        const key = JSON.stringify(payload)
        if (key !== previousStyle) {
          previousStyle = key
          return request(appearanceType, payload)
        }
      }
    }
    // Resample after each reply. A slow link skips intermediate frames
    // rather than replaying old beats or queuing them behind a remap.
    if (!visual || now < nextFrame) return schedule()
    nextFrame = now + frameMs
    let payload: CydFeedback
    try {
      payload = feedbackFrame(visual())
    } catch {
      return stopExtension(effect)
    }
    const key = JSON.stringify(payload)
    if (key === previous) return schedule()
    previous = key
    request(effect, payload)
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
    if (msg.ok !== true || !fields(data)) {
      if (reply === effect || reply === appearanceType || reply === sceneType) return stopExtension(reply)
      throw Error('CYD rejected ' + reply)
    }
    if (reply === 'hello') {
      if (data.protocol !== 'webrack-control' || data.version !== 1)
        throw Error('Incompatible WebRACK protocol')
      request('manifest/get')
    } else if (reply === 'manifest/get') {
      if (!compatible(data)) throw Error('Select a ZAAGDAW XY controller with WebRACK v1 firmware.')
      const extensions = Array.isArray(data.extensions) ? data.extensions : []
      const hasFeedback = extensions.includes(effect)
      const hasAppearance = extensions.includes(appearanceType)
      if (hasFeedback) visual = feedback
      if (hasAppearance) style = appearance
      nextHeartbeat = performance.now() + heartbeatMs
      enabled = true
      ready(hasFeedback, hasAppearance)
      if (bank && extensions.includes(sceneType)) {
        scenes = slotSync(bank)
        bank.status('loading')
      } else bank?.status('unsupported')
      poll()
    } else {
      if (reply === sceneType && !scenes?.ack(data)) return stopExtension(sceneType)
      if (reply === 'zaagdaw/axes' && JSON.stringify([data.x, data.y]) !== last)
        throw Error('CYD axis confirmation did not match')
      if (reply === appearanceType && data.applied !== true) return stopExtension(reply)
      if (reply === 'telemetry/get' && point(data)) accept(data)
      schedule()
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
    bank?.status('offline')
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
