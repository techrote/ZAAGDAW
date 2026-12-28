# Stereo chorus return

Use an Upper, Reply, Chord bed or Upper FX return stem as a send to WebRACK's TIDAL chorus. The result is one stereo, fully wet float WAV. Import it at frame zero beside the original mix and raise its fader to taste. Leave the dry kick and low end in the original mix.

For an in-app stereo mix, use **Chain → FX width** on a scene with chorus or harmony. The adapter also accepts these stereo stem packs. With `--lane aux` it reads the centred Upper FX return. The separate width pair stays out of the send. Keep the additional TIDAL return muted when checking reconstruction against the original master.

## Local setup

This optional tool uses Node.js 24 and the existing ZAAGDAW dependencies. The offline instrument runs independently. Supply a trusted local copy of [WebRACK at 932c783](https://github.com/techrote/WebRACK/tree/932c78379177dbd9e4ee7f0faa65aeb6986bf4b0). The required DSP is on [draft PR 5](https://github.com/techrote/WebRACK/pull/5). Its [README](https://github.com/techrote/WebRACK/blob/932c78379177dbd9e4ee7f0faa65aeb6986bf4b0/README.md) says the overall project licence is undecided. ZAAGDAW ships no WebRACK source.

From the ZAAGDAW directory, these PowerShell commands use GitHub CLI to fetch only the four required files into a fresh ignored directory. Skip this step if you already have the pinned checkout.

```powershell
$ref = '932c78379177dbd9e4ee7f0faa65aeb6986bf4b0'
$root = (New-Item -ItemType Directory -Path 'renders/webrack-src' -ErrorAction Stop).FullName
New-Item -ItemType Directory -Path "$root/src/dsp" | Out-Null
foreach ($file in 'package.json','src/graph.js','src/dsp/core.js','src/dsp/embedded-delay.js') {
  $blob = gh api "repos/techrote/WebRACK/contents/${file}?ref=${ref}" | ConvertFrom-Json
  if ($LASTEXITCODE) { throw "Cannot fetch $file" }
  [IO.File]::WriteAllBytes((Join-Path $root $file), [Convert]::FromBase64String($blob.content))
}
```

## Print a return

Export **Stems ZIP** from Chain or a single scene. Point `--stems` to the ZIP or to an extracted directory containing `manifest.json`. Choose `upper`, `pluck`, `pad` or `aux`. Use a new output filename.

```powershell
node scripts/webrack.mjs --rack renders/webrack-src --stems "renders/songs/custom/Crosscurrent - Stems.zip" --lane upper --out "renders/Crosscurrent - TIDAL.wav"
node test/webrack-adapter.mjs --rack renders/webrack-src
```

The script feeds the selected WAV as printed, with a −12 dB send trim. Use `--trim-db=-18` to reduce it. It reads the stereo tap immediately after TIDAL at 100% wet, before WebRACK's muted master. The source fader and master settings are never reapplied. Neither the source master nor the reconstruction residual enters the send.

The output preserves the input sample rate and frame count. The chorus keeps its natural modulation delay. The return ends at the last source frame, so late echoes can be cut off. Silent lanes omitted by the editor cannot be used. The impulse check exercises both input formats and checks stereo separation, timing and gain.
