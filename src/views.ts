import { liveBar } from './liveBar.ts'
import { studioBar } from './studio.ts'
import { inkEditor } from './inkEditor.ts'
import { palette } from './palette.ts'
import { esc, pad, btn, icon, select, opts, param, type Icon } from './design.ts'
import { sequencer } from './trackGrid.ts'
import { rack } from './rack.ts'
import { bindEditor } from './bindEditor.ts'
import { nav, panels, type UI } from './panels.ts'
import type { Score } from './score.ts'
import { demoNames } from './catalog.ts'
import type { Render } from './engine.ts'
import type { Meter } from './trials.ts'

export function shell(s: Score, ui: UI, r: Render | undefined, a: boolean, undo: number, redo: number) {
  const i = (command: string, name: Icon, label: string, cls = '') =>
    btn(command, '', name, 'square ' + cls, label)
  const studio = (ui.page === 'voice' || ui.page === 'drive') && !ui.blind
  const panel = studio
    ? liveBar() +
      '<div class="sound-desk">' +
      rack(s, ui, r) +
      '<div class="draw-desk">' +
      studioBar(s, ui) +
      inkEditor(s, ui.i, ui.page === 'drive' ? 'drive' : 'voice', ui.pinned) +
      panels(s, { ...ui, page: 'drive' }, r) +
      '</div></div>'
    : panels(s, ui, r)
  const lower = studio
    ? '<section class="sculpt">' + panels(s, { ...ui, page: 'voice' }, r) + bindEditor(s, ui.i) + '</section>'
    : ''
  const visible = ui.blind && ui.trial ? 'Blind take ' + (ui.part + 1) : s.name
  const preset = opts(demoNames, '')
  const tools =
    '<header><div class="brand"><svg width="36" height="27" viewBox="0 0 36 27"><path d="M1 25L11 2V25L22 2V25L33 2V25" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linejoin="bevel"/></svg>ZAAGDAW</div>' +
    '<div class="session"><span class="led"></span><strong>' +
    esc(visible) +
    '</strong>' +
    icon('ChevronDown') +
    '<select id="preset" aria-label="Demo sessions"><option value="">Choose a demo</option>' +
    preset +
    '</select></div>' +
    '<div class="inline history">' +
    i('undo', 'Undo2', 'Undo (Ctrl+Z)', !undo ? 'dim' : '') +
    i('redo', 'Redo2', 'Redo (Ctrl+Y)', !redo ? 'dim' : '') +
    '</div>'
  const files =
    '<div class="inline files">' +
    btn('chain', '<span>Chain</span>', 'Waypoints', 'fileBtn', 'Arrange scenes and play songs') +
    i('library', 'Heart', 'Saved favourites') +
    i('open', 'FolderOpen', 'Open score or chain') +
    btn('save', '<span>Save</span>', 'Save', 'fileBtn', 'Save editable score') +
    btn('export', 'Export', 'Download', 'white') +
    '</div></header>'
  const transport =
    '<section id="transport">' +
    '<div class="inline trans">' +
    i('restart', 'SkipBack', 'Back to start') +
    i('play', 'Play', 'Play or pause (Space)', 'play') +
    i('stop', 'Square', 'Stop (Esc)') +
    i('loop', 'Repeat2', 'Loop (L)', 'on') +
    '</div>' +
    '<div class="clock"><span class="readout" id="position">01.1.00</span><span>BAR · BEAT</span></div>' +
    '<div class="tempo"><input type="number" step="1" min="100" max="250" value="' +
    s.bpm +
    '" data-key="bpm" aria-label="Tempo"><span>BPM</span></div>' +
    '<div class="ab"><div class="segments">' +
    btn('a', 'A', undefined, ui.alt ? 'on' : '', a ? 'Listen to snapshot' : 'Capture current as A') +
    btn('b', 'B', undefined, !ui.alt ? 'on' : '', 'Listen to current session') +
    '</div>' +
    i('capture', 'Copy', 'Capture B as A') +
    '<span class="tiny" id="astatus">' +
    (a ? (ui.compare ? 'MATCHED' : 'A STORED') : 'CAPTURE A') +
    '</span></div>' +
    '<div class="spacer"></div><div class="read-meter"><canvas id="meter"></canvas><small id="loud">— LUFS</small></div>' +
    '<div class="monitor">' +
    icon('Volume2', 17) +
    '<input id="volume" aria-label="Playback volume" type="range" max="1" step="0.01" min="0" value=".32"></div></section>'
  return (
    '<div class="docked">' +
    tools +
    transport +
    files +
    '<div class="module-bar"><nav aria-label="Editor panels">' +
    nav(ui) +
    '</nav>' +
    '<div class="jumps">' +
    (ui.blind
      ? ''
      : btn('locate', 'Sequence', 'PanelTop', 'quiet', 'Jump to the selected row') +
        btn('jump:contour', 'Contour', 'Activity', 'quiet', 'Four-point contours and gestures') +
        btn('jump:bindLane', 'Bind', 'Blend', 'quiet', 'Draw Bind over the scene') +
        btn('jump:stamp-palette', 'Palette', 'Copy', 'quiet', 'Saved and reusable beats')) +
    btn('midi', 'MIDI', 'Piano', 'quiet midi-open', 'Live MIDI input and output') +
    i('help', 'CircleHelp', 'Help & shortcuts') +
    '</div></div></div>' +
    '<main class="desk"><div id="panel">' +
    panel +
    '</div><div class="arrange-desk' +
    (ui.blind ? ' listening' : '') +
    '"><div class="arrange-main">' +
    sequencer(s, ui) +
    lower +
    '</div>' +
    (ui.blind ? '' : '<div class="stamp-bank">' + palette(s, ui.i) + '</div>') +
    '</div></main>' +
    '<footer><div class="status"><span class="led"></span><span id="status">Preparing audio</span></div><button data-do="solo:mix" id="solo" hidden></button><span class="spacer"></span><span>' +
    s.sr / 1000 +
    ' KHZ</span><span>R' +
    pad(s.revision) +
    '</span><span>ZAAGDAW 0.19</span></footer>'
  )
}
export interface Favorite {
  score: Score
  note: string
  when: string
}
export function dialog(s: Score, ui: UI, id: string, list: Favorite[], metrics?: Meter) {
  const h = s.hits[ui.i],
    key = 'hits.' + ui.i + '.',
    v = s.voice
  let heading = '',
    body = ''
  const group = (x: string) => '<div class="grid dialogGrid">' + x + '</div>'
  switch (id) {
    case 'details':
      if (v.surge !== undefined) {
        heading = 'Continuous lead'
        body =
          '<p>Surge brings out the beat with a rise in the same sustained sound. Choose Hold on the following beats to move the lead without restarting the low oscillator.</p>' +
          group(
            param('voice.tear', 'Detune', v.tear) +
              param('voice.fray', 'Fray', v.fray) +
              param('voice.flow', 'Flow', v.flow) +
              param('voice.focus', 'Mid focus', v.focus) +
              param('voice.phase', 'Flutter phase', v.phase) +
              param('voice.split', 'Split', v.split) +
              param('voice.follow', 'Root follow', v.follow) +
              param('harmony.root', 'Pedal', s.harmony.root, 24, 38, 1, 'note') +
              select(
                'voice.pulseRatio',
                'Upper pulses per beat',
                { '0.5': '½', '1': '1', '1.5': '1½', '2': '2', '3': '3' },
                v.pulseRatio,
              ),
          ) +
          '<p>Raise Piep send on individual beats, then use Piep to set the overall amount. Zero removes the resonance. Compare both versions in Chain.</p>'
        break
      }
      heading = 'Voice details'
      body =
        group(
          param('voice.tear', 'Tear', v.tear) +
            param('voice.bloom', 'Bloom', v.bloom) +
            param('voice.click', 'Click', v.click) +
            param('voice.clickMs', 'Click length', v.clickMs, 1, 30, 1, ' ms') +
            param('voice.whistle', 'Piep', v.whistle) +
            param('voice.duty', 'Flutter duty', v.duty) +
            param('voice.phase', 'Flutter phase', v.phase) +
            param('harmony.root', 'Pedal', s.harmony.root, 24, 38, 1, 'note'),
        ) +
        group(param('voice.strike', 'Strike', v.strike) + param('voice.fray', 'Fray', v.fray)) +
        '<p>Punch adds a falling drum attack and leaves a pocket behind it. Tail space fades the grind and effects over the last part of the note, up to 48 ms.</p><p>Strike brings the pitched grind into the first 90 ms of the front. Fray keeps a torn edge ringing between fast upper accents.</p>' +
        group(param('voice.throat', 'Throat', v.throat) + param('voice.flow', 'Flow', v.flow)) +
        '<p>Throat sends pitched pulses through three moving resonances. Flow keeps more of the grind audible between pulses and shifts its vowel instead.</p>' +
        group(
          select(
            'voice.pulseRatio',
            'Upper pulses per beat',
            { '0.5': '½', '1': '1', '1.5': '1½', '2': '2', '3': '3' },
            v.pulseRatio,
          ) + param('voice.curveMs', 'Contour time', v.curveMs, 0, 1200, 5, ' ms'),
        ) +
        '<p>Character → Impact blends in a splintered crack for zaag or a falling knock for krach. Smack sharpens the front. Mass fills the low after it. Focus brings out the moving vowel. Pump opens space at the upper pulse rate. Tear adds a drifting bank and Bloom swells over the hit.</p><p>At 0 ms the contour stretches to the hit. A fixed time holds its last point until the hit ends.</p>' +
        btn('shot', 'Hear hit', 'Play', 'listen')
      break
    case 'hitEdit':
      heading = 'Hit ' + pad(ui.i + 1)
      body =
        group(
          select(key + 'repeats', 'Roll count', ['2', '3', '4', '6'], h.repeats) +
            param(key + 'offset', 'Late by', h.offset, 0, 72, 1, ' ticks') +
            param(key + 'seed', 'Texture seed', h.seed, 1, 512, 1, '') +
            param(key + 'bend', 'Kick pitch', h.bend, -12, 12, 0.1, ' st'),
        ) +
        (h.action === 'hold'
          ? param(key + 'chop', 'Grind chop', h.chop) +
            (v.surge === undefined
              ? ''
              : group(
                  param(key + 'upperPitch', 'Lead pitch', h.upperPitch, -12, 12, 0.1, ' st') +
                    param(key + 'diction', 'Piep send', h.diction),
                ))
          : h.source === 'sample'
            ? ''
            : group(
                param(key + 'upperPitch', 'Grind pitch only', h.upperPitch, -12, 12, 0.1, ' st') +
                  param(key + 'diction', v.surge !== undefined ? 'Piep send' : 'Throat depth', h.diction),
              )) +
        '<div class="row wrap">' +
        (v.surge !== undefined
          ? ''
          : btn('attack', h.attack ? 'Attack on' : 'Attack off', 'Zap', h.attack ? 'on' : '')) +
        btn('unlink', 'Clear local curve', 'Undo2') +
        btn('duplicate', 'Copy to next', 'Copy') +
        '</div>' +
        (v.surge !== undefined
          ? '<p>Use Lead pitch and Piep send on each Hold. The first note sets the bass pitch and texture seed for the whole phrase.</p>'
          : '<p>There are 96 ticks in a beat. Throat depth scales the patch’s Throat setting. On a Hold, Grind chop pulses the continuing upper at the roll count while the bass rings. A drag carries the top over the next attack.</p>') +
        '<div class="row wrap">' +
        btn('sample', s.clip ? 'Replace sample' : 'Load sample', 'Upload') +
        (s.clip ? btn('removeSample', 'Remove sample', 'Trash2') : '') +
        '</div>' +
        '<p>' +
        (s.clip ? esc(s.clip.name) : 'Local mono sample slot · up to 5 s') +
        '. The sample bypasses synthesis and drive. Use timing, level, length, tail, cut, double, hold, drag or rest. Front, body and pitch edits require a synth. Saved projects include the audio.</p>'
      break
    case 'tune':
      heading = 'Register & tuning'
      body =
        group(
          param('harmony.low', 'Lowest key', s.harmony.low, 30, 60, 1, 'note') +
            param('harmony.high', 'Highest key', s.harmony.high, 60, 87, 1, 'note'),
        ) +
        '<p>Offsets apply by pitch class in cents. They combine with the fine tuning for each bar.</p>' +
        group(
          'C Db D Eb E F Gb G Ab A Bb B'
            .split(' ')
            .map((n, i) => param('harmony.tuning.' + i, n, s.harmony.tuning[i], -100, 100, 1, ' ct'))
            .join(''),
        )
      break
    case 'save':
    case 'favorite':
      heading = id === 'favorite' ? 'Keep a version' : 'Save score'
      body =
        '<label>Session name<input id="name" type="text" value="' +
        esc(s.name) +
        '" maxlength="85"></label>' +
        (id === 'favorite'
          ? '<label>Listening note<textarea id="feedback" placeholder="Which beat worked? What would you change?" maxlength="500"></textarea></label><p>Saved in this browser. Download a score for a portable copy.</p>'
          : '<p>Editable JSON includes the complete score and any loaded sample. Open it here or render it from the command line.</p>') +
        btn(
          id === 'favorite' ? 'keep' : 'writeScore',
          id === 'favorite' ? 'Keep version' : 'Download JSON',
          id === 'favorite' ? 'Heart' : 'Download',
          'accent',
        )
      break
    case 'library':
      heading = 'Favourites'
      body =
        btn('favorite', 'Keep current with a note', 'Heart', 'accent') +
        (list.length ? '' : '<p>Keep a sound here to recall it later. Download it to share a project.</p>') +
        list
          .map(
            (f, i) =>
              '<div class="fav"><div><b>' +
              esc(f.score.name) +
              '</b><p>' +
              esc(f.note) +
              '</p><small>' +
              esc(f.when) +
              '</small></div>' +
              btn('recall:' + i, 'Load') +
              btn('forget:' + i, '', 'Trash2', 'quiet', 'Remove favourite') +
              '</div>',
          )
          .join('')
      break
    case 'export':
      heading = 'Export audio'
      body =
        '<p>Full scene · ' +
        s.hits.length / 4 +
        ' bars · ' +
        s.sr / 1000 +
        ' kHz mono · 32-bit float' +
        (metrics
          ? ' · ' + metrics.lufs.toFixed(1) + ' LUFS · ' + metrics.truePeakDb.toFixed(1) + ' dBTP'
          : '') +
        '</p>' +
        select('sr', 'Sample rate', { '44100': '44.1 kHz', '48000': '48 kHz' }, s.sr) +
        '<label class="row"><input type="checkbox" id="extra"> Append a bar of the return</label>' +
        '<div class="row wrap">' +
        btn('wav', 'Scene WAV', 'Download', 'white') +
        btn('hitWav', 'Hit WAV', 'Download') +
        btn('zip', 'Stem pack', 'Download', 'accent') +
        btn('midiFile', 'MIDI file', 'Piano', '', 'Scene notes · Bass, Hits, Chords and Reply') +
        '</div>' +
        '<p>The pack contains the editable score, rendered WAVs, stem levels, recipe changes and meter readings. Solo, A/B and monitor volume are playback controls. Exports always use the current B mix. A loaded sample travels with the project.</p>'
      break
    case 'help':
      heading = 'Find the pocket'
      body =
        '<p>Select a beat and click a Voice or Drive control name to draw its envelope. Pin it to keep the lane under every row. Add lane stacks another parameter. Unpinning keeps the drawings. Shift-drag a line across beats or rows. Draw above the waveform to change that beat alone, or drag across the small curves below the steps to draw a longer phrase. The dotted line is the underlying value. Click Contour for the four-point shape, or Bind for an automation lane across the full sequence. Double-click a beat to hear it alone.</p><p>Drag a beat or four-bar block using Copy, Overwrite or Swap. Alt copies and Shift moves, leaving rests at the source. Ctrl+C and Ctrl+V copy a beat across sections. Blocks carry chords and local automation. Bind stays on the arrangement clock.</p><p>Drag dials up or down. Shift slows the motion. Select a step to inspect it, then use its gear for offsets and rolls. Pin your favourites before changing the variation window.</p><p>Capture A with the copy button. Edit B and switch between the two versions at the same point in the phrase. Compare offers controlled starting sessions. Changes during playback enter at a bar boundary.</p><p><b>Space</b> play / pause &nbsp; <b>Esc</b> stop &nbsp; <b>H</b> play hit &nbsp; <b>L</b> loop<br><b>← →</b> select &nbsp; <b>A B</b> compare &nbsp; <b>Ctrl Z / Y</b> history</p><p>Rendering runs on this machine. The last session is cached in this browser when space allows. Save JSON for a durable copy.</p>'
      break
  }
  if (!heading) return ''
  return (
    '<div class="heading"><h2>' + heading + '</h2>' + btn('close', '', 'X', 'quiet', 'Close') + '</div>' + body
  )
}
