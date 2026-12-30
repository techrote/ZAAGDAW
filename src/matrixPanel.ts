import { presets } from './cydPalette.ts'
import { matrixBank, type Patch } from './matrixBank.ts'
import { createMatrixFx, matrixFx, type MatrixFrame } from './matrixFx.ts'
import { matrixAudio } from './matrixAudio.ts'
import { blendPixels, lightFrame, previewPixels, wifiConfig } from './matrixWire.ts'
import type { MotionLink, LightReport } from './motionSerial.ts'

type Source = Omit<MatrixFrame, 'ms' | 'level' | 'bands'> & { master: AudioNode | undefined }
const memory = 'zaagdaw:matrix:1'
const dials = [
  ['Limit', 'Brightness', 0, 64, 1, '/255'],
  ['Mix', 'A → B', 0, 100, 1, '%'],
  ['Speed', 'Speed', 0.25, 2, 0.05, '×'],
  ['Amount', 'Depth', 0, 1, 0.01, ''],
  ['Gain', 'Audio gain', 0.25, 4, 0.05, '×'],
] as const
const text = (el: HTMLElement, s: string) => {
  if (el.textContent !== s) el.textContent = s
}
function layout() {
  const options = Array.from(new Set(matrixFx.map((f) => f.group)))
    .map(
      (group) =>
        `<optgroup label="${group}">${matrixFx.map((f, i) => (f.group === group ? `<option value="${i}">${f.name}</option>` : '')).join('')}</optgroup>`,
    )
    .join('')
  const sliders = dials.map(
    ([id, name, min, max, step]) =>
      `<label>${name}<input type="range" min="${min}" max="${max}" step="${step}" id="matrix${id}"><output id="matrix${id}Out"></output></label>`,
  )
  return `<div class="mx-monitor">
 <canvas id="matrixPreview" width="256" height="256" aria-label="8 by 8 matrix preview" title="Drag to preview tilt and touch without a controller"></canvas>
 <div><div class="mx-row"><strong>Matrix · 8×8</strong><button id="matrixPower" disabled aria-pressed="false">LEDs off</button></div>
 <span id="matrixStatus"></span>
 <canvas id="matrixBands" width="320" height="36" aria-label="16 master audio bands from low to high"></canvas>
 <div class="mx-row"><small>MASTER</small><span id="matrixBudget" title="Peak channel and total output after limiting"></span></div>
 </div></div>
 <div class="mx-sliders">${sliders[0]}</div>
 <div class="mx-row"><select id="matrixTurn" aria-label="Clockwise rotation">${[0, 90, 180, 270].map((n, i) => `<option value="${i}">${n}° ↻</option>`).join('')}</select>
 <select id="matrixOrder" aria-label="LED byte order"><option>RGB</option><option>GRB</option></select>
 <label><input type="checkbox" id="matrixZigzag"> Zigzag</label></div>
 <div class="mx-row"><select id="matrixPreset" aria-label="Matrix preset"></select><button id="matrixStore" title="Replace the selected preset in this browser">Store</button>
 <button id="matrixLoad">Import</button><input id="matrixFile" type="file" accept=".json" hidden>
 <button id="matrixSave" title="Download the bank with current edits in this slot">Export</button></div>
 <div class="mx-row mx-layers"><label>A <select id="matrixA">${options}</select></label><label>B <select id="matrixB">${options}</select></label></div>
 <div class="mx-sliders">${sliders.slice(1).join('')}</div>
 <div class="mx-row mx-colors"><select id="matrixPalette" aria-label="Matrix palette"><option value="" disabled>Custom</option>${Object.keys(
   presets,
 )
   .map((p) => `<option>${p}</option>`)
   .join('')}</select>
 ${['Low light', 'Low tint', 'Shadow', 'High tint', 'High light'].map((name, i) => `<input id="matrixColor${i}" type="color" title="${name}" aria-label="${name}">`).join('')}</div>
 <small id="matrixHelp" role="status">Store a slot locally or export all eight with your edits.</small>
 <details id="matrixNetwork"><summary>WLED Audio Sync <span id="matrixWifi">Wi-Fi off</span></summary>
 <p>Set WLED to Receive. Start before arming and hold still during Wi-Fi setup. The S3 can recentre. Use a firm touch while sending. Receiver brightness is separate.</p>
 <div class="mx-row"><label>Wi-Fi name<input id="matrixSsid" type="text" autocomplete="off" spellcheck="false" maxlength="32"></label>
 <label>Key<input id="matrixKey" type="password" autocomplete="off" maxlength="63"></label>
 <label>UDP port<input id="matrixPort" type="number" min="1" max="65535" value="11988"></label></div>
 <div class="mx-row"><button id="matrixStart" disabled>Start WLED</button><button id="matrixStop" disabled>Stop Wi-Fi</button><small>Session only · 2.4 GHz</small></div>
 </details>`
}

// Preserve zeroes and the relative brightness of neighbouring LEDs. The
// screen has a fixed display transfer curve, independent of the patch gain.
function draw(
  led: CanvasRenderingContext2D,
  meter: CanvasRenderingContext2D,
  pixels: Uint8Array,
  bands: Uint8Array,
) {
  led.clearRect(0, 0, 256, 256)
  const display = (n: number) => Math.round(255 * (n / 64) ** 0.315)
  for (let i = 0; i < 64; i++) {
    const x = (i % 8) * 32,
      y = Math.floor(i / 8) * 32
    const r = pixels[3 * i],
      g = pixels[3 * i + 1],
      b = pixels[3 * i + 2]
    led.fillStyle = r | g | b ? `rgb(${display(r)},${display(g)},${display(b)})` : '#182536'
    led.beginPath()
    led.roundRect(x + 3, y + 3, 26, 26, 6)
    led.fill()
  }
  meter.clearRect(0, 0, 320, 36)
  bands.forEach((n, i) => {
    meter.fillStyle = i < 8 ? '#65edca' : '#ffb369'
    meter.fillRect(20 * i, 36, 16, (-36 * n) / 254)
  })
}

export function mountMatrix(el: HTMLElement, dialog: HTMLDialogElement, source: () => Source) {
  el.innerHTML = layout()
  const get = <T extends HTMLElement = HTMLElement>(id: string) => el.querySelector<T>('#matrix' + id)!
  const input = (id: string) => get<HTMLInputElement>(id)
  const select = (id: string) => get<HTMLSelectElement>(id)
  const button = (id: string) => get<HTMLButtonElement>(id)
  const number = (id: string) => input(id).valueAsNumber
  const canvas = get<HTMLCanvasElement>('Preview')
  const led = canvas.getContext('2d')!,
    meter = get<HTMLCanvasElement>('Bands').getContext('2d')!
  const audio = matrixAudio(),
    a = createMatrixFx(),
    b = createMatrixFx()
  const colors = Array.from({ length: 5 }, (_, i) => input('Color' + i))
  const preset = select('Preset'),
    palette = select('Palette')
  let bank = matrixBank()
  try {
    const stored = localStorage.getItem(memory)
    if (stored) bank = matrixBank(JSON.parse(stored))
  } catch {}
  function saveBank() {
    try {
      localStorage.setItem(memory, JSON.stringify(bank))
      text(get('Help'), 'Eight presets stored on this device.')
    } catch {
      text(get('Help'), 'Storage unavailable. Export the bank to keep your edits.')
    }
  }
  const ramp = () => colors.map((c) => c.value)
  function setColors(values: string[]) {
    colors.forEach((c, i) => (c.value = values[i]))
    palette.value = Object.entries(presets).find(([, stops]) => stops.join() === ramp().join())?.[0] ?? ''
  }
  function readings() {
    for (const [id, , , , , unit] of dials) text(get(id + 'Out'), input(id).value + unit)
  }
  function recall() {
    const p = bank.slots[+preset.value]
    select('A').value = String(p.a)
    select('B').value = String(p.b)
    input('Mix').valueAsNumber = p.mix
    input('Speed').valueAsNumber = p.speed
    input('Amount').valueAsNumber = p.amount
    input('Gain').valueAsNumber = p.gain
    setColors(p.colors)
    readings()
  }
  function populate() {
    preset.replaceChildren(...bank.slots.map((p, i) => new Option(i + 1 + ' · ' + p.name, String(i))))
    recall()
  }
  const patch = (): Patch => ({
    name: bank.slots[+preset.value].name,
    a: +select('A').value,
    b: +select('B').value,
    mix: number('Mix'),
    amount: number('Amount'),
    speed: number('Speed'),
    gain: number('Gain'),
    colors: ramp(),
  })
  input('Limit').value = '8'
  populate()
  preset.onchange = recall
  palette.onchange = () => setColors(presets[palette.value as keyof typeof presets])
  colors.forEach(
    (c) =>
      (c.oninput = () => {
        palette.value = ''
      }),
  )
  for (const [id] of dials) input(id).oninput = readings
  button('Store').onclick = () => {
    bank.slots[+preset.value] = patch()
    saveBank()
  }
  button('Save').onclick = () => {
    const copy = matrixBank(bank)
    copy.slots[+preset.value] = patch()
    const file = document.createElement('a')
    file.href = URL.createObjectURL(new Blob([JSON.stringify(copy, null, 2)], { type: 'application/json' }))
    file.download = 'Matrix Lights.matrix.json'
    file.click()
    setTimeout(() => URL.revokeObjectURL(file.href), 1000)
  }
  button('Load').onclick = () => input('File').click()
  input('File').onchange = async () => {
    const file = input('File').files?.[0]
    if (!file) return
    try {
      if (file.size > 65536) throw Error()
      bank = matrixBank(JSON.parse(await file.text()))
      populate()
      text(get('Help'), 'Bank loaded. Store a slot to keep this bank locally.')
    } catch {
      text(get('Help'), 'Choose a valid eight-slot Matrix bank. Current bank kept.')
    } finally {
      input('File').value = ''
    }
  }
  let link: MotionLink | undefined,
    feedback: LightReport | undefined,
    timer: ReturnType<typeof setInterval> | undefined
  let guardUntil = 0
  let power = false,
    blank = false,
    wireless = false,
    busy = false,
    failed = false
  let pointer: { x: number; y: number } | undefined
  const clearLogin = () => {
    input('Key').value = input('Ssid').value = ''
  }
  const wifi = (s: string) => text(get('Wifi'), s)
  function controls() {
    const available = !!link?.wifi && feedback?.radio !== false
    button('Start').disabled = !available || busy || wireless
    button('Stop').disabled = !available || busy || !wireless
    for (const id of ['Key', 'Ssid', 'Port']) input(id).disabled = !available || busy || wireless
    button('Power').disabled = !link?.lights || feedback?.matrix === false
    button('Power').setAttribute('aria-pressed', String(power))
    text(button('Power'), power ? 'LEDs on' : 'LEDs off')
  }
  function accept(report: LightReport) {
    const changed = report.matrix !== feedback?.matrix || report.radio !== feedback?.radio
    feedback = report
    if (!report.matrix) power = false
    if (wireless && !busy) {
      if (!report.radio || report.wifi === 3 || report.wifi === 0) {
        wireless = false
        guardUntil = performance.now() + 750
        wifi('Offline · check Wi-Fi and retry')
        controls()
      } else wifi(report.wifi === 1 ? 'Hold still · joining…' : 'Sending · ' + report.sent + ' packets')
    }
    if (changed) controls()
  }
  async function network(start: boolean) {
    const session = link
    if (!session?.wifi || busy) return
    let config
    if (start) {
      try {
        config = wifiConfig(input('Ssid').value, input('Key').value, number('Port'))
      } catch (e) {
        text(get('Help'), (e as Error).message)
        return
      }
    }
    clearLogin()
    text(get('Help'), 'Wi-Fi details stay out of presets and projects.')
    busy = true
    controls()
    wifi(start ? 'Hold still · joining…' : 'Stopping…')
    try {
      const report = await session.wifi(config)
      if (session !== link) return
      busy = false
      wireless = start
      if (!start) {
        guardUntil = performance.now() + 750
        wifi('Wi-Fi off')
      }
      accept(report)
    } catch {
      if (session !== link) return
      // A lost acknowledgement cannot prove that Wi-Fi is off. Keep Stop
      // available until the device confirms state or this session ends.
      wireless = true
      wifi('Unconfirmed · stop or unplug')
    } finally {
      if (session === link) {
        busy = false
        controls()
        preview()
      }
    }
  }
  button('Start').onclick = () => void network(true)
  button('Stop').onclick = () => void network(false)
  button('Power').onclick = () => {
    power = !power
    blank = !power
    failed = false
    controls()
    preview()
  }
  function tick() {
    if (document.hidden || (!dialog.open && !power && !wireless && !blank)) {
      clearInterval(timer)
      timer = undefined
      audio.release()
      return
    }
    const now = performance.now(),
      s = source(),
      p = patch()
    const signal = audio.read(s.master, now, p.gain)
    const frame: MatrixFrame = { ...s, ms: now, level: signal.smooth / 255, bands: signal.bands }
    if (!link && pointer) Object.assign(frame, pointer, { ready: true, left: true })
    const zigzag = input('Zigzag').checked
    const rgb = blendPixels(
      a(p.a, frame, p.colors, p.speed, p.amount),
      b(p.b, frame, p.colors, p.speed, p.amount),
      p.mix / 100,
      +select('Turn').value,
      zigzag,
    )
    const session = link
    const stale = !!session && !s.ready
    const limit = stale ? 0 : number('Limit')
    if (dialog.open) {
      const pack = previewPixels(rgb, limit, zigzag)
      draw(led, meter, pack.pixels, signal.bands)
      const { max, sum } = power && feedback ? feedback : pack
      text(get('Budget'), `Peak ${max} · Σ ${sum}/768`)
      text(
        get('Status'),
        failed
          ? 'Output missed · retrying'
          : !session
            ? 'Preview · drag to tilt'
            : !session.lights
              ? 'Preview · S3-R3 required'
              : feedback?.matrix === false
                ? 'LED driver unavailable'
                : stale
                  ? 'Blank · awaiting motion'
                  : power
                    ? 'USB · device readback'
                    : 'Preview · LEDs off',
      )
    }
    if (!session?.lights || busy || (!power && !blank && !wireless)) return
    const dark = !power
    void session
      .lights(lightFrame(rgb, dark ? 0 : limit, select('Order').value === 'GRB', signal))
      .then((report) => {
        if (session !== link || !report) return
        if (dark && !power) blank = false
        failed = false
        accept(report)
      })
      .catch(() => {
        if (session === link) failed = true
      })
  }
  function preview() {
    if (timer !== undefined) return
    timer = setInterval(tick, 40)
    tick()
  }
  canvas.onpointerdown = (e) => {
    if (link) return
    canvas.setPointerCapture(e.pointerId)
    move(e)
  }
  function move(e: PointerEvent) {
    const box = canvas.getBoundingClientRect()
    pointer = { x: (e.clientX - box.left) / box.width, y: 1 - (e.clientY - box.top) / box.height }
  }
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) move(e)
  }
  canvas.onlostpointercapture = () => {
    pointer = undefined
  }
  dialog.addEventListener('close', clearLogin)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearLogin()
      tick() // cease sending frames; the R3 watchdog also covers a suspended page
      if (link?.lights && power)
        void link.lights(lightFrame(new Uint8Array(), 0, false, audio.read(undefined, 0, 0))).catch(() => {})
    } else if (dialog.open || power || wireless || blank) preview()
  })
  controls()
  return {
    preview,
    get firmTouch() {
      return wireless || busy || performance.now() < guardUntil
    },
    attach(session: MotionLink) {
      guardUntil = 0
      link = session
      pointer = undefined
      controls()
      preview()
    },
    async detach() {
      const old = link,
        active = power || wireless || busy || blank
      link = feedback = undefined
      power = blank = busy = wireless = failed = false
      clearLogin()
      wifi('Wi-Fi off')
      controls()
      if (active) {
        try {
          if (old?.wifi) await old.wifi()
          else if (old?.lights)
            await old.lights(lightFrame(new Uint8Array(), 0, false, audio.read(undefined, 0, 0)))
        } catch {
          /* Unplug and session expiry also stop both outputs. */
        }
      }
    },
  }
}
