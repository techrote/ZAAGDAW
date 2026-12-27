# ZAAGDAW

Draw a vowel into a distorted kick. Let the body stay low as the grind opens, splits and closes. Give the floor a pattern, take a beat away, then bring the weight back.

**[Download ZAAGDAW.html](https://github.com/techrote/ZAAGDAW/raw/refs/heads/main/ZAAGDAW.html)** · Save the file, open it in Chrome or Edge and press **Space**. The instrument runs offline. No server, installer, plug-in or account is needed.

[Playing guide](docs/WORKBENCH.md) · [Listening decisions](docs/RESULTS.md) · [Voice and distortion measurements](docs/VOICE.md)

![The Rubber Choir session, with a four-point opening contour and the final two beats marked Reply and Hollow](docs/studio.png)

## Play a song

Open **Chain**, choose **[Velvet Teeth](examples/Velvet%20Teeth.chain.json)** for a 174 BPM zaag or **[Low Tide Radio](examples/Low%20Tide%20Radio.chain.json)** for a 166 BPM krach, then press **Play chain**. Click the waveform or a scene name to cue a section.

On either built-in song, **A · 0.3** and **B · 0.4** switch performances at the current playback position. Both versions are editable. The monitor matches loudness across the whole song. Saving or exporting uses the selected version at its written level. Make a change to leave comparison mode, or reload the song to compare again.

Use **Edit** to take a row into the instrument. Return to **Chain → Update scene** to put your changes back. **Add current scene** makes an independent copy instead. Set repeats and move rows with the arrows. **Carry** sends a final **Drag tail** over the next downbeat. **Drag + carry** changes the last hit to create that tail. **Cut** releases at the boundary. Press **Join** to start two beats before the transition and hear the landing.

**Save chain** writes an editable project including any loaded samples. **Open** restores it. Chains can contain 16 scenes and 64 bars at one sample rate, with different tempos. **Export WAV** prints the entire chain. **Stems ZIP** supports up to 32 bars and includes aligned tracks, the master, the project and a reconstruction guide.

## Three ways into the instrument

1. **Rubber Choir** opens on a four-bar loop. Capture A with the copy button. Select beat 11, choose **This hit** and drag the cream points. Switch between A and B while the phrase runs.
2. Pick **Jawbreaker** for a torn, swelling zaag or **Undertow** for a held krach. **Character → Impact** blends in a crack or a pitched knock. Select a hit and open its gear to move **Grind pitch only** over the low body. The session menu also includes the 0.1 and 0.2 takes, **Trapdoor** and **Quicksand**.
3. Load **Switchback**, click near bar 11 in the overview and listen past bar 13. Try **Swerve → Straight**, then **Gap**. The return stays in place. Save a favourite with a listening note or export a stem pack.

## Sound and routing

Use **Voice → Fine controls** to send the grind through three moving resonances with **Throat**. **Flow** lets more of the grind ring between pulses. Set **Upper pulses per beat** to 1½ for six accents over four beats of bass. The hit gear controls **Throat depth** on a strike. On a **Hold**, it sets **Grind chop** and the number of subdivisions without restarting the preceding oscillator. Try the last Hold of the third bar in **Short circuit**. **Support → Reed** gives the reply a bent, frayed edge.

Two kick engines, a four-point contour with five mappings, per-hit cuts and rolls, an optional sample slot, four supporting voices, loop-aware triad voicing, selective or joint distortion, independent accent and flutter clocks, and up to eight sidechain routes. Save JSON and export 32-bit float mono WAV at 44.1 or 48 kHz. Scenes span 1, 2, 4, 8 or 16 bars in 4/4.

**Support → Load backing** replaces accompaniment levels and related sidechains. The pluck answers on offbeats, brass follows Reply hits when available and the wash ducks under the kick. Kick-only routes keep their slots.

## Build and verify

Use Node.js 24 or later in this directory. The checked-in HTML already includes the fonts, icons and worker. [Third-party notices](THIRD_PARTY.txt) are embedded in it.

```sh
npm ci
npm run check
npm test
npm run build
npm run ui:test
npm run render
npm run songs -- --stems
npm run audition -- --verify
```

The UI check launches an installed Chrome with muted output. Set the BROWSER environment variable to msedge to use Edge. The last command uses FFmpeg for an independent measurement. Omit `-- --verify` to generate the comparisons without FFmpeg. Run `npm run render -- path/to/score.json` to print a single scene, or `npm run songs -- --stems path/to/song.chain.json` to print a chain with stems.

The example WAVs, listening sets and custom renders stay under the ignored `renders/` directory. **A saved score or stem pack includes any sample you load.** All built-in sounds are original synthesis. No private recordings, separation models or external services are used at runtime.

[Epic 01](https://github.com/techrote/ZAAGDAW/issues/1) · [Implementation plan](docs/EPIC.md) · [Adversarial review](docs/REVIEW.md) · [Audition protocol](docs/AUDITION.md)
