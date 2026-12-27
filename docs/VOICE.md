# Inside the kick

One [strike](../src/voice.ts) has an independent front, body and upper voice. A fourth stem holds the difference from joint processing. All four sum before the master. The oscillator phase is integrated at each sample. Shape follows the duration of the strike, including any held beats. Flutter follows the beat clock. Short strikes compress the pocket and opening so the growl still gets a turn.

In Fine controls, **Contour time** at zero uses the hit duration. A nonzero value specifies milliseconds. The four equally spaced points interpolate with cubic smoothstep and hold the last value after the requested time. A shorter gate can cut the gesture off early.

**Tear** adds a second harmonic bank with a small, opening-dependent pitch drift plus low partials shared with the main voice. **Bloom** shifts gain from the early upper sound into its sustain before drive. Both are zero in the base voices used for the measurements below. Rubber Choir uses moderate amounts. Jawbreaker and Undertow push them much further. For a strict shared-root experiment use the base voice with Tear at zero.

## First listening pass

With a 43.65 Hz body at 180 BPM, try these switches while one beat loops.

- **Zaag** has a taut low knock, an instant of space and a broad, metallic vowel. The flat version leaves a steady buzz. In the moving version, the middle rises and the end folds down. Compare the same contour over a two-beat hold. I found the longer close much easier to imitate.
- **Krach** has a more persistent centre. The little repeated catches read as subdivisions of a sustained sound. Lower flutter and the underside keeps the same weight while the surface fills in. The joint treatment compresses the contrast between the two. The upper route is my starting point.
- **Weights** moves two broad regions across twelve groups of integer harmonics. Zaag fades between adjacent harmonic stacks. Krach puts extra weight on the sixth partial and moves its third harmonic in the opposite direction to the main opening. A shallow moving notch can split an already wide sound. Grain controls the underlying spread, with deterministic phase offsets rather than new white noise on every hit.
- **EQ** holds the source weights at the midpoint and sweeps a band-pass in parallel. **Level** varies the otherwise static upper amplitude. Use zero whistle and zero split if comparing just the bank with a simple gain control. **Slide** changes the low and upper pitch together. **Retune** adds three chord-derived partial groups to a shared-root residual. The first two groups move in opposite directions while the third follows a smaller interval. It is an experimental colour. A more interesting turn alone does not establish that the extra pitches improve a phrase.

These observations come from short repeated, original hits with fixed playback trim. They are exploratory, without blinding. A band can sound like it moves even when every active oscillator stays on the same harmonic grid. The [audition protocol](AUDITION.md) sets out a harder test.

## Distortion and routing

The [nonlinear stage](../src/grind.ts) takes a pre-emphasised input, applies a variable mixture of an asymmetric soft knee and a sinusoidal fold, then applies post-drive air. Its output is a difference relative to the selected dry samples, scaled by mix. With dry routing or zero mix the path is bit-identical. There is no automatic loudness compensation. Local dry audio remains available by rerendering the same patch with drive bypassed.

| Route | Processing and reconstruction |
|---|---|
| Dry | Unchanged instrument stems |
| Upper | High-pass the nonlinear difference at 165 Hz and add to the original upper |
| Band | Select 460–5,600 Hz from the upper, process, subtract the selection, reapply the same band filter to the difference and add to the original upper |
| Joint | Process the combined kick, high-pass the difference at 16 Hz and print it to the bus. Leave all three source stems intact. The sequencer calculates it after event cuts and rolls. |

The difference filters are forward/backward second-order Butterworth sections. They require offline rendering. Symmetric half-band FIR filters interpolate and decimate about the original frame indices. The factor controls the distortion stage only. The dry oscillator bank itself rolls off high partial groups below Nyquist. Finite wavetables, the attack generator, modulation and the final safety stage can each contribute their own errors.

### Gain check

One 16,000-frame strike at 48 kHz, 43.65 Hz, seed 45, default settings. Absolute amplitudes before any bus faders or master gain. A fully summed signal can exceed 1 in float. Leave headroom or enable the safety knee for playback.

| Voice | Front RMS | Body RMS | Upper RMS | Sum RMS | Peak | Mean |
|---|---:|---:|---:|---:|---:|---:|
| Zaag | .090 | .451 | .157 | .486 | 1.445 | −.0030 |
| Krach | .088 | .457 | .171 | .494 | 1.426 | −.0033 |

## Measuring foldback

Run `node scripts/alias.ts` to repeat the probes and `node --test test/voice.test.ts` for the regression tests. The table compares the standalone shaper against a 32× reference with a 191-tap Blackman-windowed half-band filter. Each pass uses the same nonlinear settings and RMS matching. Entries are 20 log₁₀ of residual RMS divided by reference RMS. More negative means a smaller residual. This combines aliases, interpolation and transition-band differences. It cannot isolate aliasing or predict audibility on its own.

The 48 kHz inputs span 16,384 frames each. Sweep goes from 55 Hz to 14.7 kHz. Pair combines 9,137 and 11,237 Hz. Patch is a dry moving Zaag upper at 43.65 Hz, seed 45. Every measured impulse peak landed at the original frame. Cost is the median of 11 warm executions under Node 24 on a Ryzen 5 2600X and varies with system load.

| Factor | FIR taps per stage | Sweep dB | Pair dB | Patch dB | µs per source frame |
|---:|---:|---:|---:|---:|---:|
| 1× | — | −8.72 | −7.82 | −18.35 | .029 |
| 2× | 23 | −22.06 | −26.70 | −28.45 | .082 |
| 2× | 47 | −24.60 | −28.78 | −33.08 | .102 |
| **2×** | **95** | **−26.40** | **−29.24** | **−39.73** | **.146** |
| 4× | 23 | −23.93 | −30.24 | −28.46 | .191 |
| 4× | 47 | −28.51 | −36.39 | −33.13 | .252 |
| 4× | 95 | −35.51 | −44.71 | −40.06 | .384 |
| 8× | 23 | −23.93 | −30.24 | −28.45 | .392 |
| 8× | 47 | −28.51 | −36.40 | −33.13 | .547 |
| 8× | 95 | −35.53 | −44.76 | −40.06 | .874 |

The default is 2× with 95 taps. In the stress comparison at full drive and heavy fold, 1× added an especially scratchy high fizz. I heard little advantage in 8× over 4× on the normal hit. The 4× setting gives useful extra suppression on high tones. Doubling the factor again barely changed the measured errors here. These settings are options, not a claim that 2× is transparent. The complete default beat, including source synthesis, took about 11–12 ms on the measurement machine.

### Band confinement and DC

Measured via the squared DFT bins of the effect difference over the same finite inputs. The shoulder region runs from 230–460 Hz and 5.6–11.2 kHz. Percentages refer to the effect difference, which can be very small for an out-of-band source. The last two columns measure the separate upper-route result at its actual gain.

| Input | Far outside | Shoulders | Inside | Upper RMS change | Upper mean amplitude |
|---|---:|---:|---:|---:|---:|
| Sweep | 0.0164% | 26.3623% | 73.6213% | −1.017 dB | −72.84 dBFS |
| Pair | 0.9924% | 98.3378% | 0.6698% | 0.000 dB | −122.18 dBFS |
| Patch | 0.0041% | 3.7074% | 96.2884% | −0.921 dB | −100.74 dBFS |

The two-tone input sits almost entirely outside the selected region. The transition is deliberately gradual. Use the original top in dry mode if the difference only fills a gap that should remain empty.
