# ZAAGDAW

Draw a vowel into a distorted kick. Let the body stay low as the grind opens, splits and closes. Give the floor a pattern, take a beat away, then bring the weight back.

**[Download ZAAGDAW.html](https://github.com/techrote/ZAAGDAW/raw/refs/heads/main/ZAAGDAW.html)** · Save the file, open it in Chrome or Edge and press **Space**. The instrument runs offline. No server, installer, plug-in or account is needed.

[Playing guide](docs/WORKBENCH.md) · [Listening decisions](docs/RESULTS.md) · [Voice and distortion measurements](docs/VOICE.md)

## S3 Matrix and WLED · 0.20

Open **Motion**, choose **Split spectrum** and press **Play** to see both halves of the master spectrum. Try **Wrist trail** with a drag on the preview or a tilt on a connected S3. Choose two of 24 effects, blend them, edit five colours and export your own bank. **LEDs off** and **Wi-Fi off** are the startup defaults. On S3-R3, switch on the LEDs independently of motion recording. The firmware limits output and blanks a stalled stream. WLED Audio Sync is optional and only starts on request.

[Matrix controls and setup](docs/MATRIX.md) · [Eight editable presets](examples/Matrix%20Lights.matrix.json) · [S3-R3 firmware](firmware/S3Motion) · [0.19 CYD-R3 snapshot](https://github.com/techrote/ZAAGDAW/tree/0a6bcbc3dd08116d2dece7f805920dc72af3bef6)

## Live CYD library · 0.19

Open **XY / USB → WebRACK v1** and connect a CYD-R3. Click **Afterglow** to load an eight-slot set while the song plays. Choose any of 108 looks in **Fields**, **Prism** or **Worlds**, then click **B** and choose a second one to blend. The preview has its own RAM slot. [Library guide](docs/CYD.md#load-effects-over-usb-on-cyd-r3) · [Afterglow bank](examples/Afterglow.fx.json)

## Full-screen CYD · 0.18

The [CYD-R2 firmware](firmware/CydPad) turns the entire touchscreen into a pad. Swipe straight through the values. Tap BOOT to cycle **Loom**, **Aurora** and **Vault**, double-tap to rotate, or hold for one second for Fine. Open **XY / USB → WebRACK v1** to edit five-colour gradients, follow the beat and meter, and see your stroke when drawing a beat. [Setup, previews and controls](docs/CYD.md#play-edge-to-edge-on-cyd-r2)

## S3 Motion · 0.17

Choose **Gyre** in the scene list and press Space. The answers at **0:04.8** and **0:14.4** turn a pair of programmed tilt arcs into editable Split and Grain envelopes. Try another response over the first four bars. The [editable project](examples/Gyre.zaag.json) plays without a controller.

With the [S3 Motion firmware](firmware/S3Motion) on a Waveshare ESP32-S3-Matrix, open **Motion → Connect S3**. Rest the board for a second with the gold contacts clear. Once the neutral counter reads 32, choose **Rubber Choir**, press **Arm motion** and click **Write**. Hold the left contact group as you tilt. Release it to reposition your wrist. Stop and zoom into either lane to edit the take.

[Motion performance guide](docs/MOTION.md) covers the two-axis mappings, clutch, touch notes, effects, wrist accents, drawing and recovery. The original [XY / USB pad](docs/CYD.md) still handles both CYD modes.

## Live instrument · 0.16

Open **Rubber Choir** and click **Hold note**. Move **Split** and **Grain** while the note rings. Click **Hold note** again to release it. With **Live** on, play the keyboard strip or use the keys from A to K. For a hardware keyboard, open **MIDI → Connect devices**, choose your input and select **Keys**.

1. Choose **Touch** and click **Write**. The sequence starts if it was stopped.
2. Turn a Voice or Drive knob, move a learned MIDI controller or drag **XY / USB → Krach roll**. Watch the lanes appear below the sounding beats. **Touch** gives control back on release. **Latch** keeps writing the last value.
3. Click **Write** again or stop playback. One Undo removes the pass. Switch **Live** off to hear the full render before export.

**XY / USB → Draw beat** also lets you sketch one envelope at your own pace, even with playback stopped. Use the screen or an [ESP32-CYD over USB](docs/CYD.md).

[Live playing and recording](docs/WORKBENCH.md#play-and-record-live) covers the monitor and recording limits. Live previews the lead over the last rendered backing. The full export can sound different. Write saves control movements into the score. Played MIDI notes are for audition.

## Voice, Drive and MIDI · 0.15

Open **Rubber Choir**, select a sounding beat and try **Palette → Zaag arc**. Click **Pin drawn** to see Tilt, Split and Pitch together under every four-bar row. Play the phrase and change the top while the low note holds.

![The envelope editor showing a 55 ms handover into a two-peak Opening curve, four-bar sections and a custom beat in the palette](docs/authoring.png)

- Click an underlined parameter name to open its envelope. **+ Lane** keeps another parameter visible on every row. The 51 targets include the upper lead, attack, distortion, chorus and harmoniser. Drag the small handle under a lane name to make room for a detailed edit.
- **Draw** freehand, use **Line** for a ramp or drag **Points**. Right-click a drawn cell to restore its inherited value. The solid curve includes the handover fade.
- In **Support**, solo or download Reply, Chord bed, Sub and percussion separately. **Export → MIDI file** writes the current scene as Bass, Hits, Chords and Reply.
- **MIDI** connects optional input and output ports. Trigger beats, learn a controller or send notes and an automation lane to another instrument. [Connection details](docs/WORKBENCH.md#midi-and-backing-parts) cover timing and limits.
- **Drag a lane name** to move just that parameter. Drag the waveform tile to transfer the whole beat. **Copy**, **Overwrite** and **Swap** also work on four-bar blocks.
- Drag a step into **Palette** to save it. Drag the saved beat back to replace a step, or use its **Curves** handle to keep the destination rhythm.
- Each row holds four bars. Drop a beat or row onto the dashed slots to extend the sequence. **Shift-drag** across the small envelopes to ramp between rows. All 64 bars fit in one scrollable arrangement. [See the editing guide](docs/WORKBENCH.md#draw-and-reuse-envelopes) for scope, fades and shortcuts.

## Riptide and Backwash · 0.12.1

Choose **Chain → Riptide A/B** or **Backwash A/B**, then press **Play chain**. **A** plays the released 0.11 stereo mix. **B** uses the same synth and mix settings with a single short hat on each sounding beat. The lead handles all subdivisions. The empty beat before Riptide’s return at **0:30** stays empty.

- [Open Riptide 0.12.1](Open%20Riptide%200.12.1.html) · [Editable chain](examples/Riptide%200.12.1.chain.json)
- [Open Backwash 0.12.1](Open%20Backwash%200.12.1.html) · [Editable chain](examples/Backwash%200.12.1.chain.json)

Keep the shortcuts beside ZAAGDAW.html. In **Support → Percussion**, **Hats · On beat** follows the start of each note and each held beat. Adjust or solo **Hats** there. No sidechain is applied to the lead in these takes. The printed Body, Upper, joint drive and FX return are identical to 0.11. Peak protection adjusts 36 frames of the Riptide width stem.

## Riptide and Backwash · 0.12

For the earlier experiments with syncopated percussion, the offline shortcuts are [Open Riptide 0.12.html](Open%20Riptide%200.12.html) and [Open Backwash 0.12.html](Open%20Backwash%200.12.html). Keep them beside ZAAGDAW.html. **B** opens first. Switch to **A** to hear the [released 0.11 performance](https://github.com/techrote/ZAAGDAW/releases/tag/v0.11.0) at matched loudness.

- [Riptide](examples/Riptide%200.12.chain.json) keeps the original line and timing. At **0:05** the offbeats open into a longer wash. At **0:15** listen for the low pedal under the flutter. **Voice → Bass source → Follow lead** lets the upper signal move the gain of a sustained sub. **Open low cut** keeps the lows in Upper and silences the separate Body. **Pulse** restores the original bass envelope.
- [Backwash](examples/Backwash%200.12.chain.json) trades the slow opening sway for a wider answer at **0:05.85**. Turn **Voice → Weave** down to hear more of the original resonant sweep. Turn it up to hear a pulse and saw stack whose shape follows the gesture and the energy of the running lead.

Choose **Keep selected** on B to try **Compare… → Bass**, **Weave** or **Hats** separately. In **Support**, choose **Hats · 0.12 syncopation** and solo **Hats**. A short high-band sidechain makes space in the lead for the strokes in both projects.

For a remix, extract **Chain → Stems ZIP** and import just `stems/` at frame zero. Send mono stems equally to both channels at unity and include the stereo width track once. The `reconstruction/` folder holds only the difference needed to restore master safety and floating-point rounding. Leave it out of edits and keep normalisation off. The same applies to the 0.11 file called **Safety and rounding**.

To rebuild the 0.12.1 portable folder and ZIP under `renders/` after installing dependencies, run

```sh
npm run build
npm run songs -- --stems "examples/Backwash 0.12.1.chain.json"
npm run songs -- --stems "examples/Riptide 0.12.1.chain.json"
node scripts/pack12.ts --on-beat
```

## Riptide and Backwash · 0.11

In **Chain**, choose **Backwash 0.11** or **Riptide 0.11** and press **Play chain**. The checkout also includes **Open Backwash.html** and **Open Riptide.html**. These two studies make a beat out of changes in one sustained synth line. The Front channel stays silent.

- [Backwash](examples/Backwash.chain.json) holds an F pedal at 164 BPM. The first four bars keep the pitch almost fixed. Listen at **0:02.56** for a short bright reply, then **0:05.85** for a wider, higher answer.
- [Riptide](examples/Riptide.chain.json) runs 32 bars at 192 BPM. At **0:15** the flutter accelerates over a two-beat sway. At **0:25** the stereo field closes around the low note. The whole sound opens up again at **0:30** after one empty beat.

Choose **Compare… → Piep · Off vs written**, then switch A and B in a loop. The Piep control brings out a narrow moving band of the existing lead for part of a beat. A bypasses it. B keeps the written accents. For an edit, try the first row of Backwash and select beat 8. Move **Piep send** for this one reply or **Piep** for the whole scene. Use **Update scene** in Chain to keep your edits.

To write your own, choose **Voice → Continuous** for a shared patch. Start a note, then use **Hold** to continue it across beats. **Surge** sets the intensity of the rhythmic rise. **Lead pitch** on a Hold glides into the next note. The Pitch gesture draws a bend inside that beat. The low oscillator stays on the opening bass note until the next new note. Each scene starts a fresh phrase. [Read the listening notes and sources](docs/SURGE.md).

## Breakwater · 0.10

Launch **Open Breakwater 0.10.html** or choose **Chain → Breakwater A/B → Play chain**. B is the [revised performance](examples/Breakwater%200.10.chain.json). A reproduces the 0.9 master. Once **Level matched** appears, loop **01 · Sea level** for the zaag, **03 · Stone steps** for the krach or **Join 08 → 09** to hear the restart.

The bright tail in 0.9 often masked the next hit. Twenty-one accents were also written nine ticks late, just over 28 ms at 200 BPM. In B the low kicks land on the beat, while the hollow pickups still hang back. The earlier krach section moves the upper over two beats. At 0:38.40 the upper doubles its pace over the same steady kick.

Two sliders in **Voice** work on the shared synth patch.

- **Punch** blends a short pitched drum strike into Front and dips the upper behind it. The zaag has a higher knock than the krach. Holds keep ringing without another strike. The original pitch sweep dial is now labelled **Sweep**.
- **Tail space** fades the grind and Upper FX at the end of each note or cut, up to 48 ms. The low oscillator and samples keep their original envelopes.

For a controlled test on a different song, load **Undertongue**, then choose **Compare… → Punch + tail space**. This changes only those two controls. On a song already using them, A bypasses them and B keeps the written sound. **Save A/B** keeps both editable.

## Breakwater · 0.9

Open **Open Breakwater.html** in the checkout or choose **Chain → 0.9 → Play chain** in the standalone build. [Breakwater](examples/Breakwater.chain.json) runs for 48 bars at 200 BPM. The kick plays the opening answer. The rougher krach takes over underneath it.

- **0:02.10** · Edit the first scene and select beat 8. Under **Voice → Gesture → Pitch**, the third point reaches up five semitones. Drag it or use the arrow keys. **Flat** removes just the bend. Use **Update scene** in Chain to keep the change.
- **0:09.60** · The high layer slides down into the first krach passage. A pitch gesture moves the upper oscillator by up to seven semitones either way. When Strike is engaged its first 92 ms stay clear of the bend. A Hold gives the entire beat to the curve.
- **0:38.40** · After the false restart, two hollow pickups bring back the full kick. Choose **FX width**, select row 9 and press **Cue**. Try **Mono check** while the tail spreads. The dry body stays in the centre.

Once the song has rendered, set **Start** and **End** to move the stereo width across a row including its repeats. Width acts on the chorus and harmoniser return from **Drive → Upper FX**. Mono check affects monitoring only. For a level-matched comparison, try **Compare… → Width** on **Join 08 → 09** or **Pitch** on the opening scene.

The stereo stem pack includes a separate **Upper FX width** pair. Line up all stems at frame zero. Send each mono stem to both channels at unity, with no pan-law attenuation. Add the width pair last. Mute it to recover the centred mix.

## Crosscurrent · 0.8

Choose **Chain → Crosscurrent → Play chain** or open **Open Crosscurrent.html** in the checkout. This [editable 28-bar performance](examples/Crosscurrent.chain.json) puts a short pitch answer over four straight kicks at 192 BPM. A lower formant setting leaves more of the rough edge in the foreground.

- **0:10** · The krach picks up the zaag's phrase. The bass keeps stepping while the pitch of the upper part changes.
- **0:15** · One low note lasts twelve beats. Edit *Through the undertow* and draw across the green **Bind** lane in **Voice** while the scene plays. Bind moves the rasp in time with the low oscillator. The front and dry body keep their place.
- **0:22.50** · A false entrance breaks off after three kicks. The low returns at 0:25 and the zaag answers at 0:30.

**Formant depth** reduces the vowel sweep while keeping pitch, grit and articulation available. For a steady Bind value, clear the lane and use the shared slider. Draw a stroke for beat-aligned automation. Right-click a point to remove it, or select a beat and use the controls beside the graph. A held tail follows the scene clock. Explicit per-hit source overrides keep their own patch.

**Drive → Upper FX** sends just the upper layer to two moving delays and a harmoniser. Choose an interval, solo the return and mix it on the **Upper FX** fader. The return respects cuts, pinned landings and carries. Crosscurrent starts in mono. Choose **FX width** in Chain to spread its return. An [optional WebRACK adapter](docs/WEBRACK.md) prints a separate stereo TIDAL chorus return from a local stem export.

### Compare a change in Chain

Choose **Compare…** beside the name. Try **Formant depth only** on Undertongue, **Upper FX** on Crosscurrent, or **Tighter kick** to hear a revised patch with the same pattern. **My edit** copies your current chain into a second editable take. Edit either version, then choose **Update scene**. Wait for **Level matched** and switch between versions during playback. The menu offers the full song, whole scenes and loops across their joins.

**Mark beat** saves the position under the playhead. Click the bar number to return. Choose a favourite and use **Notes** for the reason and what still bothers you. **Save A/B** writes both projects and notes into one portable `.takes.json` file. **Open** restores it. **Save chain**, **Export WAV** and **Stems ZIP** use only the selected full take at its written level. **Keep selected** exits comparison for tempo, length or repeat changes. Undo brings both takes back.

## Undertongue · 0.7

[GitHub release and complete portable pack](https://github.com/techrote/ZAAGDAW/releases/tag/v0.7.0)

Choose **Chain → Undertongue → Play chain** for an original two-minute performance at 168 BPM. The solo zaag hands its rising phrase to the krach, which stretches it across a slower pulse. Later the pluck picks up the phrase in the breakdown. Eleven editable scenes make up the [84-bar project](examples/Undertongue.chain.json).

Switch between **A · 0.6** and **B · 0.7** in Chain once **Level matched** appears. A renders the original take exactly. Compare the full song or choose one of five beat-aligned loops. Each loop has its own loudness match. Saving or exporting keeps the selected take at its written level.

- **0:45.71** · In *One breath*, one bass note lasts three bars. The top sweeps open, then splits into two, four and six bites. Select successive Holds in **Voice → Gesture** to edit the sweep.
- **1:08.93** · The hook restarts one beat late. A reed steals the expected low answer, then the krach lands at 1:14.29.
- **1:48.57** · In *Two mouths*, the opening rhythm returns. Listen for the long high answer across a gap in the bass on the second pass.

Edit a scene and open **Voice → Fine controls**. **Strike** brings the vowel into the first 90 ms of the attack. **Fray** keeps a pitched, ragged edge audible between accents. **Drive → Kick pressure** softens peaks where the kick layers meet, leaving the backing alone. The Joint FX stem includes the difference. Dry routing or zero Wet bypasses pressure.

In the checkout, open **Open Undertongue.html** beside **ZAAGDAW.html** to go straight to Chain. This launcher keeps its own local session. Click **Undertongue** to restore the built-in arrangement. Long songs can start playing while later scenes render. A queued WAV always prints the complete song.

## Earlier performances

Open **Chain**, choose **[Velvet Teeth](examples/Velvet%20Teeth.chain.json)** for a 174 BPM zaag or **[Low Tide Radio](examples/Low%20Tide%20Radio.chain.json)** for a 166 BPM krach, then press **Play chain**. Click the waveform or a scene name to cue a section.

Use **A · 0.4** for the original take, **B · 0.5** for the new performance and **C · New voice on 0.4** to isolate the patch change. C keeps the old notes, hit overrides, backing, FX and level settings. After matching, switch at the current playback position or loop the opening, answer or return. Each loop has its own loudness match. **Save chain** and **Export WAV** use the complete selected take at its written level. Reload the built-in song to compare again after an edit.

| What to play | Listen for |
| --- | --- |
| Velvet Teeth | The kick sings alone from 0:00. The pluck arrives at 0:03.79. The second answer at 0:13.21 ends in two dry taps. A silent beat sets up 0:27.59. |
| Low Tide Radio | The upper pattern changes over one low note at 0:13.01. Catch the false opening at 0:20.60 and the real one at 0:23.13. |
| [Pressure Test](examples/Pressure%20Test.chain.json) | At 0:05.33 the subdivisions step through 2, 3, 4 and 6. Listen for the slow sweep at 0:08 and the pinned return at 0:13.33. |

Use **Edit** to take a row into the instrument. Return to **Chain → Update scene** to put your changes back. **Add current scene** makes an independent copy instead. Set repeats and move rows with the arrows. **Carry** sends a final **Drag tail** over the next downbeat. **Drag + carry** changes the last hit to create that tail. **Cut** releases at the boundary. Press **Join** to start two beats before the transition and hear the landing.

**Save chain** writes an editable project including any loaded samples. **Open** restores it. Chains can contain 16 scenes and 96 bars at one sample rate, with different tempos. **Export WAV** prints the entire chain. **Stems ZIP** supports up to 96 bars and includes aligned tracks, the master, the project and a reconstruction guide.

## Play the upper texture

Choose **Chain → Pressure Test**. Edit the Ratchet row, select a Hold, press Space and open **Voice → Gesture**. Drag the four points for **Resonance**, **Grit** or **Articulation**. The tail keeps running through a Hold. **Hear hit** cues that beat during playback or previews it once when stopped. **Shove** sets a short pitched push behind the shared attack. **Pin next** protects the numbered attack by fading earlier kick tails before it, including a carry from another scene.

The **Patches** menu applies a shared synth and a gesture on the selected beat. Try Piston for punch, Copper for a bright sweep, Ratchet for broken-up accents, Undercurrent for a sustained swell and Snapback for a quick answer.

## Three ways into the instrument

1. **Rubber Choir** opens on a four-bar loop. Capture A with the copy button. Select beat 11, choose **This hit** and drag the cream points. Switch between A and B while the phrase runs.
2. Pick **Jawbreaker** for a torn, swelling zaag or **Undertow** for a held krach. **Character → Impact** blends in a crack or a pitched knock. Select a hit and open its gear to move **Grind pitch only** over the low body. The session menu also includes the 0.1 and 0.2 takes, **Trapdoor** and **Quicksand**.
3. Load **Switchback**, click near bar 11 in the overview and listen past bar 13. Try **Swerve → Straight**, then **Gap**. The return stays in place. Save a favourite with a listening note or export a stem pack.

## Sound and routing

Use **Voice → Fine controls** to send the grind through three moving resonances with **Throat**. **Flow** lets more of the grind ring between pulses. Set **Upper pulses per beat** to 1½ for six accents over four beats of bass. The hit gear controls **Throat depth** on a strike. On a **Hold**, it sets **Grind chop** and the number of subdivisions without restarting the preceding oscillator. Try the last Hold of the third bar in **Short circuit**. **Support → Reed** gives the reply a bent, frayed edge.

Two kick engines, a four-point contour with five mappings, per-hit cuts and rolls, an optional sample slot, four supporting voices, loop-aware triad voicing, selective or joint distortion, independent accent and flutter clocks, and up to eight sidechain routes. Save JSON and export 32-bit float WAV at 44.1 or 48 kHz. Single scenes are mono. Chains with width export in stereo. Scenes span 1, 2, 4, 8 or 16 bars in 4/4.

**Support → Load backing** replaces accompaniment levels and related sidechains. The pluck answers on offbeats, brass follows Reply hits when available and the wash ducks under the kick. Kick-only routes keep their slots.

## Build and verify

Use Node.js 24 or later in this directory. The checked-in HTML already includes the fonts, icons and worker. [Third-party notices](THIRD_PARTY.txt) are embedded in it.

```sh
npm ci
npm run check
npm test
npm run build
npm run ui:test
npm run ui:studio
npm run ui:automation
npm run ui:live
npm run ui:cyd
npm run ui:motion
npm run ui:matrix
npm run ui:compare
npm run ui:performance
npm run ui:stereo
npm run ui:attack
npm run ui:surge
npm run render
npm run songs -- --stems
npm run audition -- --verify
```

The UI check launches an installed Chrome with muted output. Set the BROWSER environment variable to msedge to use Edge. The last command uses FFmpeg for an independent measurement. Omit `-- --verify` to generate the comparisons without FFmpeg. Run `npm run render -- path/to/score.json` to print a single scene, or `npm run songs -- --stems path/to/song.chain.json` to print a chain with stems.

The example WAVs, listening sets and custom renders stay under the ignored `renders/` directory. **A saved score or stem pack includes any sample you load.** All built-in sounds are original synthesis. No private recordings, separation models or external services are used at runtime.

[Epic 01](https://github.com/techrote/ZAAGDAW/issues/1) · [Implementation plan](docs/EPIC.md) · [Adversarial review](docs/REVIEW.md) · [Audition protocol](docs/AUDITION.md)
