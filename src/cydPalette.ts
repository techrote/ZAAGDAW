import type { CydAppearance } from './cydV1.ts'

// Each half runs from the dark centre out to an emitter. The first three
// presets also mirror the CYD firmware's standalone palettes.
export const presets = {
  Loom: ['#a0ffff', '#16c9da', '#05081a', '#da2c81', '#ffc6ed'],
  Aurora: ['#c1ffde', '#1ed398', '#050820', '#6331bb', '#f095ff'],
  Vault: ['#b7e9ff', '#455bda', '#060516', '#d74b18', '#ffec99'],
  Ember: ['#fff0b0', '#ec7521', '#160607', '#ce1849', '#ffb48a'],
  Polar: ['#f2fcff', '#76a0ff', '#070d20', '#18a7a2', '#d2fff4'],
  Acid: ['#e4ff8c', '#99d414', '#050e09', '#2b8f94', '#74fff8'],
  Orchid: ['#ffe9eb', '#e75494', '#150522', '#8d50ff', '#d2beff'],
  Chrome: ['#ffffff', '#778b98', '#070a0e', '#9b9490', '#fff7ee'],
}
const effects = ['Follow pad', 'Loom', 'Aurora', 'Vault', 'USB library']
const defaults = [presets.Loom, presets.Loom, presets.Aurora, presets.Vault, presets.Loom]
const stops = ['Left glow', 'Left tint', 'Background', 'Right tint', 'Right glow']
const memory = 'zaagdaw:cyd:display:1'
const isHex = (color: unknown) => typeof color === 'string' && /^#[\da-f]{6}$/i.test(color)
const valid = (colors: unknown): colors is string[] =>
  Array.isArray(colors) && colors.length === stops.length && colors.every(isHex)
type Palette = { native: boolean; colors: string[]; hue: number; light: number }
const make = (colors: string[], native = false): Palette => ({
  native,
  colors: [...colors],
  hue: 0,
  light: 100,
})

// Rotate in HSV. Always work from the original five stops so scrubbing a
// slider back to neutral restores every channel exactly, even after clipping.
function adjusted({ colors, hue, light }: Palette) {
  if (!hue && light === 100) return colors
  return colors.map((color) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
    const high = Math.max(r, g, b)
    const span = high - Math.min(r, g, b)
    const sector = !span
      ? 0
      : high === r
        ? (g - b) / span
        : high === g
          ? (b - r) / span + 2
          : (r - g) / span + 4
    const channel = (offset: number) => {
      const t = (sector + 6 + hue / 60 + offset) % 6
      const x = high - span * Math.max(0, Math.min(1, t, 4 - t))
      return Math.min(255, Math.round((x * light) / 100))
        .toString(16)
        .padStart(2, '0')
    }
    return '#' + [5, 3, 1].map(channel).join('')
  })
}

export function mountCydPalette(el: HTMLElement) {
  el.innerHTML = `
    <div class="cyd-row"><h2>Pad display</h2><span id="cydLink">Requires R2</span></div>
    <label class="cyd-row">Effect
      <select id="cydFx" aria-label="Pad FX">${effects.map((name, i) => `<option value="${i}">${name}</option>`).join('')}</select>
    </label>
    <fieldset id="cydAppearance" aria-label="Appearance">
      <div class="cyd-row">
        <select id="cydRotation" aria-label="Display rotation">
          <option value="0">Landscape</option><option value="1">Portrait CW</option>
          <option value="2">Landscape flipped</option><option value="3">Portrait CCW</option>
        </select>
        <label class="cyd-row"><input id="cydInvert" type="checkbox">Invert display</label>
      </div>
      <div class="cyd-row cyd-colors">
        <strong id="cydScope"></strong>
        <label class="cyd-row"><input id="cydNative" type="checkbox">Use pad colors</label>
      </div>
      <div id="cydRamp">
        ${stops
          .map(
            (name, i) => `<div>
          <input type="color" aria-label="${name}" title="${name}" id="cydStop${i}">
          <input type="text" aria-label="${name} hex" title="${name} · #RRGGBB" id="cydHex${i}" maxlength="7" spellcheck="false" autocomplete="off">
        </div>`,
          )
          .join('')}
      </div>
      <div class="cyd-row cyd-actions">
        <button id="cydReverse">Reverse</button><button id="cydReset">Reset</button>
        <button id="cydShare">Apply to all</button>
      </div>
      <div id="cydSwatches" role="group" aria-label="Gradient presets">
        ${Object.entries(presets)
          .map(
            ([name, colors]) =>
              `<button data-cyd-gradient="${name}"><i style="background:linear-gradient(90deg,${colors.join(',')})"></i>${name}</button>`,
          )
          .join('')}
      </div>
      <label class="cyd-tone">Hue
        <input id="cydHue" type="range" min="-180" max="180" title="Shift all five colors. Double-click to center.">
        <output id="cydHueValue" for="cydHue"></output>
      </label>
      <label class="cyd-tone">Brightness
        <input id="cydLight" type="range" min="10" max="190" title="Adjust all five colors. Double-click to reset.">
        <output id="cydLightValue" for="cydLight"></output>
      </label>
      <div class="cyd-row cyd-memory">
        <button id="cydStore">Save gradient</button>
        <button id="cydRecall"><i></i>Recall</button>
      </div>
      <p id="cydHint" role="status"></p>
    </fieldset>`
  const get = <T extends HTMLElement = HTMLElement>(id: string) => el.querySelector<T>('#cyd' + id)!
  const fx = get<HTMLSelectElement>('Fx')
  const rotation = get<HTMLSelectElement>('Rotation')
  const invert = get<HTMLInputElement>('Invert')
  const native = get<HTMLInputElement>('Native')
  const hue = get<HTMLInputElement>('Hue')
  const light = get<HTMLInputElement>('Light')
  const store = get<HTMLButtonElement>('Store')
  const recall = get<HTMLButtonElement>('Recall')
  const effect = () => Number(fx.value)
  let change: (() => void) | undefined
  const initial = (i: number) => make(defaults[i], i === 0)
  let palettes = effects.map((_, i) => initial(i))
  const favorites: (string[] | undefined)[] = []
  let previous: Palette[] | undefined
  try {
    const saved = JSON.parse(localStorage.getItem(memory) ?? 'null')
    if (Number.isInteger(saved?.fx) && effects[saved.fx]) fx.value = String(saved.fx)
    if (Number.isInteger(saved?.rotation) && rotation.options[saved.rotation])
      rotation.value = String(saved.rotation)
    invert.checked = saved?.invert === true
    for (const i of palettes.keys()) {
      const p = saved?.palettes?.[i]
      if (valid(p?.colors)) {
        const profile = make(p.colors, p.native === true)
        if (Number.isInteger(p.hue) && Math.abs(p.hue) <= 180) profile.hue = p.hue
        if (Number.isInteger(p.light) && p.light >= 10 && p.light <= 190) profile.light = p.light
        palettes[i] = profile
      }
      if (valid(saved?.favorites?.[i])) favorites[i] = saved.favorites[i]
    }
  } catch {
    // File URLs can disallow storage. The live controller still works.
  }
  const controls = stops.map((_, i) => {
    const picker = get<HTMLInputElement>('Stop' + i)
    const hex = get<HTMLInputElement>('Hex' + i)
    function change(color: string) {
      // Commit the current tint before editing an absolute color.
      const colors = [...adjusted(palettes[effect()])]
      colors[i] = color.toLowerCase()
      replace(colors)
    }
    picker.oninput = () => change(picker.value)
    hex.onfocus = () => hex.select()
    hex.oninput = () => {
      const color = '#' + hex.value.replace(/^#/, '')
      if (isHex(color)) change(color)
      else hex.setAttribute('aria-invalid', 'true')
    }
    hex.onblur = () => {
      hex.value = picker.value
      hex.removeAttribute('aria-invalid')
    }
    hex.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault()
        hex.blur()
      }
    }
    return { picker, hex }
  })
  const swatches = el.querySelectorAll<HTMLButtonElement>('[data-cyd-gradient]')
  function refresh(save = true) {
    const i = effect()
    const palette = palettes[i]
    get('Scope').textContent = (i ? effects[i] : 'Global') + ' gradient'
    native.checked = palette.native
    const colors = adjusted(palette)
    hue.value = String(palette.hue)
    light.value = String(palette.light)
    get('HueValue').textContent = palette.hue + '°'
    get('LightValue').textContent = palette.light + '%'
    const saved = favorites[i]
    recall.disabled = !saved
    recall.querySelector('i')!.style.background = saved ? 'linear-gradient(90deg,' + saved.join(',') + ')' : ''
    store.disabled = !!saved?.every((c, j) => c === colors[j])
    store.textContent = store.disabled ? 'Saved' : saved ? 'Replace saved' : 'Save gradient'
    const ramp = colors.map((color, j) => color + ' ' + (j * 20 + 10) + '%')
    get('Ramp').style.setProperty('--gradient', 'linear-gradient(90deg,' + ramp.join(',') + ')')
    for (const [j, { picker, hex }] of controls.entries()) {
      if (picker.value !== colors[j]) picker.value = colors[j]
      hex.value = colors[j]
      hex.removeAttribute('aria-invalid')
    }
    for (const button of swatches) {
      const preset = presets[button.dataset.cydGradient as keyof typeof presets]
      button.setAttribute('aria-pressed', String(!palette.native && preset.every((c, j) => c === colors[j])))
    }
    get('Share').textContent = previous ? 'Undo all' : 'Apply to all'
    get('Share').title = previous
      ? 'Restore the previous gradients'
      : 'Copy this gradient to all effects and the current library preview'
    get('Hint').textContent = palette.native
      ? 'The pad chooses its colors. Edit the saved gradient to override them.'
      : (i ? 'Saved for ' + effects[i] + ' only.' : 'Follow pad uses this gradient across effects.') +
        ' The center stop sets the background.'
    if (save) {
      change?.()
      try {
        localStorage.setItem(
          memory,
          JSON.stringify({
            fx: i,
            rotation: Number(rotation.value),
            invert: invert.checked,
            palettes,
            favorites,
          }),
        )
      } catch {
        get('Hint').textContent = 'Settings apply now. Browser storage is unavailable.'
      }
    }
  }
  fx.onchange = rotation.onchange = invert.onchange = () => refresh()
  native.onchange = () => {
    previous = undefined
    palettes[effect()].native = native.checked
    refresh()
  }
  function replace(colors: string[]) {
    previous = undefined
    palettes[effect()] = make(colors)
    refresh()
  }
  hue.oninput = light.oninput = () => {
    previous = undefined
    Object.assign(palettes[effect()], { native: false, hue: +hue.value, light: +light.value })
    refresh()
  }
  for (const slider of [hue, light])
    slider.ondblclick = () => {
      slider.value = slider === hue ? '0' : '100'
      slider.dispatchEvent(new Event('input'))
    }
  store.onclick = () => {
    favorites[effect()] = [...adjusted(palettes[effect()])]
    refresh()
  }
  recall.onclick = () => replace(favorites[effect()]!)
  for (const button of swatches)
    button.onclick = () => replace(presets[button.dataset.cydGradient as keyof typeof presets])
  get('Reverse').onclick = () => {
    previous = undefined
    const p = palettes[effect()]
    p.colors.reverse()
    p.native = false
    refresh()
  }
  get('Reset').onclick = () => {
    previous = undefined
    palettes[effect()] = initial(effect())
    refresh()
  }
  get('Share').onclick = () => {
    if (previous) {
      palettes = previous
      previous = undefined
    } else {
      previous = palettes
      const origin = palettes[effect()]
      palettes = effects.map(() => ({ ...origin, native: false, colors: [...origin.colors] }))
    }
    refresh()
  }
  refresh(false)
  return {
    effect: () => (effect() === 4 ? 0 : effect()),
    library: () => effect() === 4,
    onChange(fn: () => void) {
      change = fn
    },
    useScene(colors: string[]) {
      previous = undefined
      palettes[4] = make(colors)
      fx.value = '4'
      refresh()
    },
    leaveScene() {
      fx.value = '0'
      refresh()
    },
    capabilities(feedback?: boolean, appearance?: boolean) {
      fx.disabled = feedback === false
      get<HTMLFieldSetElement>('Appearance').disabled = appearance === false
      get('Link').textContent =
        appearance === undefined ? 'Requires R2' : appearance ? 'Connected' : 'Appearance unavailable'
    },
    read(): CydAppearance {
      const p = palettes[effect()]
      return {
        rotation: Number(rotation.value),
        invert: invert.checked,
        colors: p.native ? [] : [...adjusted(p)],
      }
    },
  }
}
