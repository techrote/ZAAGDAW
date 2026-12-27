# ZAAGDAW

Draw a vowel into a distorted kick. Let the body stay low as the grind opens, splits and closes. Give the floor a pattern, take a beat away, then bring the weight back.

**[Download ZAAGDAW.html](https://github.com/techrote/ZAAGDAW/raw/refs/heads/main/ZAAGDAW.html)** · Save the file, open it in Chrome or Edge and press **Space**. The instrument runs offline. No server, installer, plug-in or account is needed.

[Playing guide](docs/WORKBENCH.md) · [Listening decisions](docs/RESULTS.md) · [Voice and distortion measurements](docs/VOICE.md)

![The Rubber Choir session, with a four-point opening contour and the final two beats marked Reply and Hollow](docs/studio.png)

## Three ways in

1. **Rubber Choir** opens on a four-bar loop. Capture A with the copy button. Select beat 11, choose **This hit** and drag the cream points. Switch between A and B while the phrase runs.
2. Pick **Jawbreaker** from the session menu for a torn, swelling zaag. Compare **Undertow** for the held krach. Use **Fine controls** to take Tear and Bloom down to zero. The attack and low body stay put.
3. Load **Switchback**, click near bar 11 in the overview and listen past bar 13. Try **Swerve → Straight**, then **Gap**. The return stays in place. Save a favourite with a listening note or export a stem pack.

## What's in 0.1

Ten editable sessions, two kick engines, a four-point contour with five mappings, per-hit cuts and rolls, an optional sample slot, four supporting voices, loop-aware triad voicing, selective or joint distortion, independent accent and flutter clocks, and up to eight sidechain routes. Save JSON and export 32-bit float mono WAV at 44.1 or 48 kHz. Scenes span 1, 2, 4, 8 or 16 bars in 4/4.

The editor and the command-line renderer share one TypeScript engine. A worker renders complete buffers while the previous loop keeps playing. The editor targets short scenes. [The decision record](docs/RESULTS.md) covers the case for a later arrangement view.

## Build and verify

Use Node.js 24 or later in this directory. The checked-in HTML already includes the fonts, icons and worker. [Third-party notices](THIRD_PARTY.txt) are embedded in it.

```sh
npm ci
npm run check
npm test
npm run build
npm run ui:test
npm run render
npm run audition -- --verify
```

The UI check launches an installed Chrome with muted output. Set the BROWSER environment variable to msedge to use Edge. The last command uses FFmpeg for an independent measurement. Omit `-- --verify` to generate the comparisons without FFmpeg. Run `npm run render -- path/to/score.json` to print a saved project with stems.

The example WAVs, listening sets and custom renders stay under the ignored `renders/` directory. **A saved score or stem pack includes any sample you load.** All built-in sounds are original synthesis. No private recordings, separation models or external services are used at runtime.

[Epic 01](https://github.com/techrote/ZAAGDAW/issues/1) · [Implementation plan](docs/EPIC.md) · [Adversarial review](docs/REVIEW.md) · [Audition protocol](docs/AUDITION.md)
