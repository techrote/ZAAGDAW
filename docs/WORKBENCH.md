# Playing ZAAGDAW

Save [ZAAGDAW.html](https://github.com/techrote/ZAAGDAW/raw/refs/heads/main/ZAAGDAW.html) and open the local file. Start at low monitor volume. The first click or keypress unlocks browser audio. Editing works without an audio device. A small status line shows rendering time and when an edit is waiting for the next bar.

## Draw and reuse envelopes

Voice and Drive share one rack. Choosing either on the top bar focuses its last envelope. Click an underlined dial or slider name to draw its value on the selected beat. The picker groups 51 envelopes by sound and function. Pinned lanes and drawings appear first in the list. The **Contour**, **Bind** and **Palette** shortcuts jump to those editors. Click a numeric readout under a knob or beside a slider to type a value. Press Enter to apply or Esc to cancel.

1. Select a beat and choose **Opening** in the lane list. The faint waveform behind the curve shows the rendered mix during the envelope. The source label tells you whether you hear the shared contour, an action shape, or a local edit. A Plain hit starts with a flat 48% opening even if the shared patch has a pronounced turn.
2. Drag through the graph. **Draw** samples a stroke at 64 positions per beat. **Line** and Shift-drag replace just the stretch between two points. In **Points**, click to add, drag to move and right-click to remove. Type exact start and end values, or choose a shape and smooth it.
3. Click **Hear beat** to listen. Drag the lane name to another step. Raise **Handover** on the destination to blend from the preceding end value for up to 100 ms. The solid line shows the resulting curve. The dashed orange target shows where it is heading. The first beat and a return from silence start from the underlying setting. A fade blends a parameter. **Hold** continues the oscillator across the beat.
4. Choose a parameter in **Sequence** and drag across the small curves under the waveform tiles. Hold Shift when you start the stroke to connect two points with a straight ramp, even on different rows. This skips rests, samples and locked steps. One Undo reverses the whole stroke. Use **4 bars** to loop the current block or **All** to play the full arrangement.
5. In **Drive**, try the Drive, Fold, Bias and Wet mix lanes. The large knobs remain shared. A lane overrides one value locally, and **Clear lane** restores the inherited value. Dry routing bypasses distortion. In Voice, Opening follows the movement mode and depth, Pitch bends the upper up to seven semitones each way, and the Upper and Body lanes trim the sounding layers.

### Work with several lanes

**+ Lane** pins a parameter under every row. Clicking an unpinned control adds one temporary lane that follows the large graph. Click the pin beside a lane to keep it in place or release it. **Pin drawn** adds all the local drawings on the selected beat. The pins and heights stay in this browser. Drawings and fades travel in the saved project. Changing visibility leaves the sound untouched.

Drag the short handle under a lane label vertically to resize that parameter across all rows. Click it for a larger lane, then click again for the compact view. The arrow keys also resize a focused handle. Drag directly on any visible lane. Right-click a drawn cell to remove that one override. Undo restores it.

![Six editable lanes under each row with Flutter and Rate enlarged for the Krach roll on beat six](stacked-lanes.png)

**Palette → Lead moves** applies three curves in one undo step. Use **Zaag arc** for Tilt, Split and a melodic upper bend. **Krach roll** accelerates Flutter and Rate while Grain breaks up the high layer. **Piep curl** adds a short peak and takes some air out of it. **Split tail** brings the pitch shifter and chorus in late as the grit eases off. These overlays preserve the step, its timing and the other lanes.

Surge and Weave need a Continuous voice. Front controls such as Strike and Click need a struck voice and apply near its start. Piep on a Continuous beat also depends on Piep send. Pressure follows the wet amount. Body coupling on a struck voice needs Upper or Band routing. A Continuous lead uses coupling in the oscillator itself. A local Bind drawing overrides the whole-sequence Bind curve for its own span. Menus for routing, oversampling, movement mode and harmony interval stay discrete.

### Extend a sequence

The grid shows all the bars in the score. A full row holds sixteen beats. At the end, the dashed slots preview the next four bars. They add no silence to playback or export. Click a dashed slot to add a row of rests with that slot selected, or drop a beat there to write it in the same edit. Drag a row number to the dashed strip to extend the arrangement using the selected drag mode. One Undo reverses the extension.

The copy button on each row duplicates it immediately below. The bin removes that row. The **+ 4 bars** button appends rests. **Sequence** jumps to the current selection. **Draw** beside the beat settings jumps back to the large envelope. Up and down move by a row in the grid. Left and right move one beat.

### What travels with an edit

| Drag source | What changes |
|---|---|
| Lane name | One local envelope and its incoming fade. An inherited value always becomes a copy. |
| Beat waveform | Action, source choice, local timing, shape, gesture and drawn lanes. Synth settings on Shared remain live. |
| Row number | Sixteen steps and their four chords. Bind remains on the arrangement clock. Duplicate inserts a section and repeats its Bind nodes. |
| Palette beat | A copy of the beat replaces the destination. Drag a step onto the palette to save it. |
| Palette envelope or saved **Curves** handle | The included curves overlay the destination. The action, timing and unrelated lanes stay in place. |

**Copy** keeps the source. **Overwrite** moves the source onto the target and leaves a rest behind, or restores the underlying value for a single lane. **Swap** exchanges two positions. For a beat in another block, copy it with Ctrl or Cmd + C, go to the destination and paste with Ctrl or Cmd + V.

**Save** includes the arrangement and the applied envelopes in the score. Use the download icon in **Palette** for a portable library of unused and saved custom beats. A custom beat keeps referencing the destination synth patch. Samples stay in the project. **Export** prints the full sequence regardless of the playback range.

## Hear a change in context

1. In **Rubber Choir**, press Space and capture A with the copy icon beside the A/B buttons. Leave the range on All.
2. On beat 11 click **Contour**, then **This hit** and **Late**. Drag the third cream point down, listen through the return, then put it back up. H previews the selected beat when stopped and jumps there during playback. The contour waveform shows the grind lane over the selected beat. The cream curve describes the control over its own duration.
3. Press A and B during playback. A holds an immutable render. B is the editable project. Editing returns to B. The switch preserves the fractional beat and uses a short fade. The copy button replaces A.
4. Open **Compare** to choose matched loudness or common gain. Matching applies to playback of the complete mix only. Hover the comparison status for the trim. Common gain keeps the surrounding attacks comparable when one version has a hole.
5. Try **Export → Append a bar of the return → Scene WAV**. The loop is four bars, the printed file is five. The extra bar repeats the first audio of the loop. In a longer scene with an internal landing, the original landing remains inside the scene.

| Control | Action |
|---|---|
| Space, Esc, L | Play or pause, stop and reset, toggle loop |
| Left / right, H | Select a beat, preview it or cue it in playback |
| Double-click a beat | Select and preview or cue that slice |
| A / B | Hear the snapshot or the working project |
| Ctrl or Cmd + Z, Shift + Z, Y | Undo or redo an edit with the modifier held |
| Ctrl or Cmd + S | Save an editable score |
| Drag a dial up / down | Adjust its value. Hold Shift for fine motion |
| Drag a point, or focus it and press up / down | Change one point of the active contour |
| Drag a step, block or lane | Follow the selected drag mode. Alt copies and Shift moves |
| Click the overview or a bar number | Seek inside the active playback range |

The scene selector opens the built-in sessions. To reset an edited session, choose another and come back. Changing length repeats or truncates the score and places the new variation window on the last bar. Use Undo to restore removed sections. In narrow windows the panel buttons wrap. Swipe the beat grid horizontally to see the rest of each row.

## Make one kick speak

**Shared** changes the common patch. Plain, Cut, Double and Front roll use a flat shape. Open and Close have preset shapes. Drawn turn follows the shared points unless a local curve exists. **This hit** writes an override and can turn a plain event into a moving one. Choosing a new action clears that override. The hit settings gear also clears it.

**Source** chooses the shared patch, a fresh base Zaag or Krach, or the sample slot. A fixed colour on a step keeps its own settings when the shared instrument changes. Choosing Zaag or Krach in the engine loads a fresh base patch, including drive and curve. Use Undo to restore your previous settings.

- Start on Harmonic weights with Root follow at 100%. Use Depth to reduce the turn. Slide also moves the low. Chord tracking uses the current voicing. Moving EQ and Level only are useful controls when checking what you can actually hear.
- **Fine controls** exposes click level and length, whistle, pedal, flutter phase and duty, Tear, Bloom and contour duration. Tear adds a drifting bank. Bloom pushes energy later in the strike. For a pure shared-root test, set Tear to zero. The optional whistle is most obvious on a single accent.
- **Length** changes the strike duration. Body and Tail gate the two different parts. A hard cut has a short edge fade. The gear exposes attack mute, texture seed, tick offset, repeat count and fine kick pitch. The support sub continues to follow the harmonic bass when the kick is transposed.
- A **Hold** extends the preceding strike across the boundary. A hold at the start has no prior strike. A **Drag** carries the upper through the next onset, including across the end of the loop. Ordinary tails taper or are cut at the end. A **Rest** suppresses a new kick while other parts can keep time.
- A **Front roll** repeats the smack. An **Upper roll** slices the open part of the grind. **Double** starts the whole kick twice. **Hollow** withholds body and sub. **Reply** gives up the low and shortens the grind to make room for the answering part.

The single sample slot accepts browser-decodable audio up to five seconds and 15 MB. It mixes channels to mono and stores float PCM at the current rate inside the project. All sample hits share it. Replacing the slot affects them all. Timing, level, length, tail, cut, double, hold, drag and rest edit the whole recording. Independent layer controls apply to synthesized hits. To check an untouched source, use matching rates, unity event and lane gains, zero slow accent depth, enough length, no ducking and no master processing. Listen to the Sample solo. A drawn local synth curve switches that step back to the shared synth.

## Write a phrase

**Chords** offers one major or minor triad per bar. Lock protects a symbol during generation. Pin preserves the three exact keys. Select another inversion, adjust tuning or widen the permitted register. Impossible combinations report the affected bar. New voicing path proposes different unlocked chords and finds a connected path back to the start. The line below the chord cards shows retained tones and total movement in semitones. To hear chord edits, raise the chord bed or use Chord tracking. Pedal can keep the low fixed throughout.

**Support** has four layers. The answer can be a pluck, brass or whistle. Place a Reply, then edit its four scale steps. Play them at the reply, ahead of it, or use From contour to derive the steps from that hit. Offbeats plays throughout. Raise the reply level when starting from a dry preset. The remaining layers are a chord bed, an independent sub and a metallic tick.

**Swerve** controls the window and its landing. Pin any steps to protect. An edit replaces the action, pitch bend and curve of unlocked beats inside that window. It keeps sources, levels and offsets. Approach and Detour need four free beats. Scatter needs three. Move surprise changes the position seed, Change surprise changes the content seed, and the quick Swerve button changes both. A random draw can repeat. Slow accents have their own period and phase. Flutter follows the beat.

## Play and record live

Click **Live** to switch the scene lead to a real-time synth. The keyboard strip plays the shared Voice patch, with up to six simultaneous notes. Use A S D F G H J K for the white keys and W E T Y U for the sharps. Change octave with the arrows beside the note name. **Hold note** sustains the selected bar’s bass note so both hands are free. **Panic** releases notes and stops the scene.

**With Write off**, move a shared Voice, Drive or Upper FX control to change the patch. A local beat curve still takes precedence during playback. Lead gestures such as Pitch and Articulation can be auditioned temporarily. Use **Write** to keep those moves. For a single precise edit, [draw a beat on the pad](CYD.md#draw-a-beat).

**With Write on**, playback starts or continues from the playhead. A knob, learned CC or pad writes into the beats you hear. Each lane appears under the sequence. The shared patch stays intact. Sounding synth beats and their held tails accept movement. Locked beats, rests and sample hits are skipped.

- **Touch** writes while you move a control. Release it to return to the underlying curve. A MIDI knob is released after 210 ms without a message.
- **Latch** holds the last value and continues writing until you finish. On a looping section it can overwrite earlier moves on the next lap.
- Click **Write** again or stop playback to finish. A pass is a single undo step. **Save** the project to keep the editable curves. Played notes, pedal and pitch bend are live performance inputs. Write captures parameter automation only.

The monitor uses the browser audio clock for the sequenced lead and the last rendered backing for the supporting parts. Distortion, overlaps, envelopes and effects can differ in this preview. Switch **Live** off and wait for **Ready** to judge the full render. WAV and stem exports use that full engine. Chain and comparison playback use their own renders.

## MIDI and backing parts

Open **Support** to solo or edit the Reply, Chord bed, Sub and Tick or hats. Under **Stem WAV**, each download starts at scene frame zero. It includes the sidechains and precedes its mixer fader. Use **Chords** to change the notes, **Call & response** to place or change the answering sound and **Sidechain** to control how far it ducks. **Export → Stem pack** includes the pre-duck taps.

**Export → MIDI file** writes a type 1 file with a tempo track and four note tracks at 960 ticks per quarter note. Bass uses channel 1, Chords 2, Reply 3 and Hits 10. The Reply shares the synth’s timing and notes. The MIDI file describes the musical parts. Save the project JSON for the full sound, processing and drawings.

For live ports, open **MIDI → Connect devices** in a browser with Web MIDI and allow access. Everything else works without that permission.

- Select an input. **Keys** plays the live instrument with velocity, sustain pedal and a two-semitone pitch bend in either direction. **Pads** uses notes 36–51 to audition or cue the sixteen beats of the selected row. **CC only** ignores notes and pitch bend. Keys and CC only activate Live when you select the input.
- Choose a parameter, press **Learn CC** and move the hardware control. Further movements control that parameter. The mod wheel controls Tilt until a learned route replaces the default. Mappings last until the page closes. Enable **Write** to record a pass.
- Choose an output, one note part and a channel. Select an envelope to send it as a controller, or choose **Off** for notes to send just the curve. Avoid routing an output back to the same input.
- The ports stay armed when the dialog closes. Output follows the visible scene editor’s playhead at browser frame rate. The separate Chain player, MIDI timing clock and OSC are outside this connection. Use **Silence channel & disconnect output** to stop a stuck note or **Disconnect** to release both ports.

## Make space and print

In **Drive**, compare Dry, Upper, Band and Joint. The [signal notes](VOICE.md) explain the difference signals, filtering and oversampling. In **Sidechain**, the numbered button enables each route. Keys listen to the pre-duck snapshot. Rows act on the current target in order. Key solos the detector, Δ solos what was removed, and Mixer solos the resulting lane before its fader. The Return key is a short timing pulse. Lookahead is computed offline. The sub changes only when explicitly targeted.

**Save** downloads JSON. **Open** validates it. The heart keeps a browser-local version and note. Browser storage for local files varies and can fill up, particularly with embedded samples. The downloaded score is portable. Use a separate name for each take worth keeping.

**Export** always prints B. A, solo, playback gain, looping and range selection do not change it. Hit WAV is a mix slice at the selected grid beat. The stem ZIP contains score, changed settings, meter readings, stems and a pre-master. Start all stems at frame zero and apply the listed linear gains once. Include the joint difference if present. Keep taps, keys, combined bus and master files out of that sum. Dry taps in this archive mean before ducking, after voice processing. Render the Dry setting separately to compare distortion. A safety knee is available on the master. It cannot guarantee true-peak headroom on arbitrary edits.

**Compare** loads controlled experiments into B. Undo retrieves earlier edits. Hide labels shuffles takes and hides the grid until reveal or switching panels. The full [audition](AUDITION.md) adds hidden repeats, one-shots, a level-only calibration and independent measurements. The local sets have anonymous filenames in each blind folder. Reveal only after taking notes.
