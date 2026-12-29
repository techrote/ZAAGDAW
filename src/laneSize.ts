import { isInkKey, type InkKey } from './parameters.ts'
import { clamp } from './design.ts'

// Heights are a viewing preference. Resize all occurrences of a parameter
// together without rebuilding the grid or invalidating a pointer capture.
export function installLaneSizing(
  root: HTMLElement,
  initial: unknown,
  save: (heights: Partial<Record<InkKey, number>>) => void,
) {
  const heights: Partial<Record<InkKey, number>> = {}
  const minimum = 27
  function set(key: InkKey, n: number) {
    const size = Math.round(clamp(n, minimum, 144))
    if (size === minimum) delete heights[key]
    else heights[key] = size
    root.style.setProperty('--height-' + key, size + 'px')
  }
  if (initial && typeof initial === 'object') {
    for (const [key, value] of Object.entries(initial))
      if (isInkKey(key) && Number.isFinite(value)) set(key, value)
  }
  function resize(grip: HTMLElement, key: InkKey, size: number) {
    const header = grip.parentElement!
    // Earlier rows also grow. Keep the grabbed row under the pointer.
    const y = header.getBoundingClientRect().top
    set(key, size)
    const delta = header.getBoundingClientRect().top - y
    if (delta) window.scrollBy(0, delta)
  }
  root.addEventListener('pointerdown', (e) => {
    const grip = (e.target as HTMLElement).closest<HTMLElement>('[data-size-lane]')
    const key = grip?.dataset.sizeLane
    if (!grip || !key || !isInkKey(key) || !e.isPrimary || e.button !== 0) return
    e.preventDefault()
    const basis = heights[key] ?? minimum
    grip.setPointerCapture(e.pointerId)
    let moved = false
    grip.onpointermove = (ev) => {
      if (ev.pointerId !== e.pointerId) return
      const dy = ev.clientY - e.clientY
      if (!moved && Math.abs(dy) < 3) return
      moved = true
      resize(grip, key, basis + dy)
    }
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return
      grip.onpointermove = grip.onpointerup = grip.onpointercancel = grip.onlostpointercapture = null
      if (!grip.isConnected) return
      if (ev.type !== 'pointerup') return resize(grip, key, basis)
      resize(grip, key, moved ? basis + ev.clientY - e.clientY : basis === minimum ? 76 : minimum)
      save(heights)
    }
    grip.onpointerup = grip.onpointercancel = grip.onlostpointercapture = end
  })
  root.addEventListener('keydown', (e) => {
    const grip = e.target as HTMLElement,
      key = grip.dataset.sizeLane
    if (!key || !isInkKey(key)) return
    const size = heights[key] ?? minimum
    const next: Record<string, number> = {
      ArrowUp: size - 8,
      ArrowDown: size + 8,
      Home: minimum,
      End: 144,
      Enter: size === minimum ? 76 : minimum,
      ' ': size === minimum ? 76 : minimum,
    }
    if (!Object.hasOwn(next, e.key)) return
    e.stopPropagation()
    e.preventDefault()
    resize(grip, key, next[e.key])
    save(heights)
  })
}
