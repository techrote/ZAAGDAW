import { btn, icon } from './design.ts'

const letters = 'AWSEDFTGYHUJK'
const notes = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B', 'C']
export const keyAt = (letter: string) => letters.indexOf(letter.toUpperCase())
export function liveBar() {
  const keys = Array.from(
    letters,
    (letter, i) =>
      `<button class="${notes[i].length > 1 ? 'black' : 'white-key'}" data-live-pad="${i}" aria-label="Play ${notes[i]} · ${letter}" title="${notes[i]} · ${letter}">${letter}</button>`,
  ).join('')
  return `<section class="performance" aria-label="Live instrument">
  <div class="live-group">
    ${btn('live', 'Live', 'Activity', 'live-mode', 'Monitor the shared synth in realtime. Turn off to hear the full scene render.')}
    ${btn('liveWrite', 'Write', undefined, 'write-lanes', 'Start playback and record parameter movement into the sounding beats. Click again to finish.')}
    <select id="liveStyle" aria-label="Recording mode" title="Touch returns on release. Latch keeps writing until stopped."><option value="touch">Touch</option><option value="latch">Latch</option></select>
  </div>
  <div class="live-group live-notes">
    <button data-do="octave:-1" aria-label="Octave down" title="Octave down">${icon('ChevronLeft', 14)}</button><b id="liveBase">C1</b>
    <button data-do="octave:1" aria-label="Octave up" title="Octave up">${icon('ChevronRight', 14)}</button>
    <div class="live-pads">${keys}</div>
    ${btn('liveHold', 'Hold note', undefined, '', 'Sustain the selected bar’s bass note and play the knobs')}
  </div>
  <span data-live-status>Play A–K or connect a MIDI keyboard</span>
  <div class="live-group">${btn('cyd', 'XY / USB', 'Activity', '', 'Open the XY pad or connect an ESP32 touchscreen')}
  ${btn('motion', 'Motion', 'Waypoints', '', 'Play and draw with an ESP32-S3-Matrix over USB')}
  ${btn('livePanic', 'Panic', undefined, '', 'Release held notes and stop playback')}</div>
  </section>`
}
