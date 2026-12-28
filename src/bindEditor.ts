import { depthAt, setDepth, type BindPoint } from './automation.ts'
import { btn, clamp, param, icon } from './design.ts'
import type { Score } from './score.ts'

function line(s: Score, points: BindPoint[]) {
  const n = s.hits.length
  const x = (beat: number) => (beat * 100) / n
  const y = (value: number) => 95 - value * 90
  const path = [
    '0,' + y(points[0].value),
    ...points.map((p) => x(p.beat) + ',' + y(p.value)),
    '100,' + y(points.at(-1)!.value),
  ].join(' ')
  return (
    '<svg preserveAspectRatio="none" viewBox="0 0 100 100"><polygon points="0,100 ' +
    path +
    ' 100,100" /><polyline vector-effect="non-scaling-stroke" points="' +
    path +
    '"/></svg>' +
    points.map((p) => '<i style="left:' + x(p.beat) + '%;top:' + y(p.value) + '%"></i>').join('')
  )
}

export function bindEditor(s: Score, i: number) {
  const depth = s.bind ? depthAt(s.bind, i) : s.voice.bind
  return (
    '<div class="bindLane card"><h2>' +
    icon('Blend', 17) +
    'Bind · Whole sequence</h2><div class="bindFields">' +
    param('voice.formant', 'Formant depth', s.voice.formant) +
    param(s.bind ? 'node' : 'voice.bind', s.bind ? 'Bind · Beat ' + (i + 1) : 'Bind · Shared', depth) +
    '<div class="bindButtons">' +
    (s.bind
      ? btn('dropNode', 'Remove point', undefined, 'quiet', 'Remove the point on the selected beat') +
        btn('flatBind', 'Clear lane', undefined, 'quiet', 'Return to the shared Bind value')
      : btn('addNode', 'Add point', undefined, '', 'Automate Bind at the selected beat')) +
    '</div></div><div><div id="bindLane" style="--step:' +
    100 / s.hits.length +
    '%;--bar:' +
    400 / s.hits.length +
    '%;" title="Draw Bind across beats · Right-click a point to remove it"><div id="bindGraph">' +
    line(s, s.bind ?? [{ beat: 0, value: s.voice.bind }]) +
    '</div><b id="bindPlayhead" hidden></b><b class="bindCursor" style="left:' +
    (100 * i) / s.hits.length +
    '%"></b></div>' +
    '<p class="foot" id="bindHint">Draw across the scene to lock more of the rasp to the low pulse. Holds keep moving. Shared synth hits only.</p></div></div>'
  )
}

export function putPoint(q: Score, beat: number, value: number) {
  const v = q.voice.bind
  q.bind = setDepth(
    q.bind ?? [
      { beat: 0, value: v },
      { beat: q.hits.length, value: v },
    ],
    beat,
    value,
  )
}
export function removePoint(q: Score, beat: number) {
  if (!q.bind) return
  q.bind = q.bind.filter((p) => p.beat !== beat)
  if (!q.bind.length) delete q.bind
}

// Preview a complete stroke on the graph, then commit one undoable edit.
// Audio keeps playing the last finished render during the gesture.
export function drawBind(start: PointerEvent, score: Score, commit: (next: Score) => void) {
  const lane = (start.target as Element).closest<HTMLElement>('#bindLane')!
  if (!start.isPrimary || start.button !== 0) return
  start.preventDefault()
  const box = lane.getBoundingClientRect()
  const next = structuredClone(score)
  const graph = lane.querySelector<HTMLElement>('#bindGraph')!
  const hint = document.getElementById('bindHint')!
  const oldHint = hint.textContent,
    oldLine = graph.innerHTML
  const move = (e: PointerEvent) => {
    if (e.pointerId !== start.pointerId) return
    const beat = Math.round(clamp((e.clientX - box.left) / box.width) * next.hits.length)
    const value = Math.round(100 * clamp(((box.bottom - e.clientY) / box.height - 0.05) / 0.9)) / 100
    putPoint(next, beat, value)
    graph.innerHTML = line(next, next.bind!)
    hint.textContent =
      (beat === next.hits.length ? 'End' : 'Bar ' + (1 + (beat >> 2)) + ' · Beat ' + (1 + (beat % 4))) +
      ' · Bind ' +
      Math.round(value * 100) +
      '%'
  }
  const finish = (e: PointerEvent) => {
    if (e.pointerId !== start.pointerId) return
    lane.onpointermove = lane.onpointerup = lane.onpointercancel = lane.onlostpointercapture = null
    if (e.type === 'pointerup' && lane.isConnected) {
      move(e)
      next.revision++
      commit(next)
    } else {
      hint.textContent = oldHint
      graph.innerHTML = oldLine
    }
  }
  lane.setPointerCapture(start.pointerId)
  lane.onpointermove = move
  lane.onlostpointercapture = lane.onpointercancel = lane.onpointerup = finish
  move(start)
}
