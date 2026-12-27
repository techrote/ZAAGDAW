# What survived the listening pass?

**Recommendation.** Start with a kick whose low body can sustain while the rough top changes shape. Make cuts and replies equally easy to author. Test whether an independently tuned upper voice actually adds anything before making it the centre of the instrument.

## What the recordings changed

The pass covered eight full mixes, roughly 26 minutes. I listened in sequence at normal speed through decoded 24 kHz mono audio, then revisited passages as mixes, estimated parts and frequency bands. The local workbench retains stereo float at 48 kHz. The 75 marked passages and 16 closer comparisons are listening aids chosen after hearing the tracks. No human preference study or reconstruction of the original studio sessions is implied.

| What I heard | A tempting conclusion | What challenges it | What to build or test |
|---|---|---|---|
| A broad rasp appears to rise, curl over and settle on an obstinately level floor. | A second pitched chord must be moving. | Similar travel is audible when much of the entire sound sits in a single estimated bass part. Weight changes, gating and separate replies can imitate it. | Shared-root harmonic weights versus moved frequencies, a level contour and an EQ sweep. |
| A clearly struck front, delayed cushion and repeating scratch become a nearly continuous growl seconds later. | Use one fixed split into click, body and tail. | The best division changes within one piece. A sample switch can be more convincing than a morph. | Give the player independent handles and a way to cut between complete voices. |
| Three low gaps recur about 5.34 seconds apart while a short voice keeps time. | A pitched bridge must guide the dancer back. | A small exposed reply over a low-only gap can announce the arrival perfectly well. | Compare a bridge, a low-only hole, a complete rest and a direct return. |
| A slow, almost mechanical tick stays imaginable under a chattering hold. | Fast and slow layers must be independent rhythms. | A single level of attacks plus internal tremolo can suggest both. Grid coverage alone is inevitable on nested grids. | Change internal articulation, accent cycle and real onset count separately. |
| A little figure moves through whistle, imitation, brassy interruption and finally a torn low answer. | The low sound itself must encode the whole tune. | The listener has already been taught what to hear. Recognition can be a handover between instruments. | Compare a cold answer with the identical answer after matching or misleading cues. |
| A very narrow squeak or an almost ridiculous register drop makes a broad return feel enormous. | Ban narrow sounds or maximise movement on every hit. | The small, silly sound is effective in part because it ends. | Let an accent violate a default. Compare it with its continuous use. |

### The strongest challenge to the old measurement

The [Krach draft analysis](https://github.com/techrote/zaaggenz/blob/8f24371cd706afbd84a583e7186a627a4da79a38/references/krach_texture_analysis_v1.json) describes the upper band changing rapidly while low energy is stable. That is a good design prompt. It is weak evidence of a separate musical voice.

A reconstruction with 24 kHz mono, 1,024-sample periodic Hann frames and 256-sample hops matched two published ratios to six decimals. Take absolute changes in log power, then divide the median change at 2–10 kHz by the median at 20–500 Hz. The loud pool uses the upper 35% of 20 Hz–10 kHz frame power. The version matching the numbers intersects that pool with the bottom 40% of low changes over the whole track. The draft describes a sub-only selection within loud frames. The difference matters.

| Draft case | All loud | Numbers reproduced | Sub-only selection within loud | Median after shifting high band |
|---|---:|---:|---:|---:|
| A | 2.182 | 4.022115 | 5.997 | 2.972 |
| B | 2.630 | 4.114901 | 6.584 | 4.123 |

For the last column, rotate the high band by at least two seconds and recompute the loud selection at 199 offsets. B barely changes. A looks more unusual, but rotating high changes only among ordered loud frames puts its observed value inside the resulting 5th–95th percentile span of 3.833–4.120. These are surrogate ranges, not confidence intervals. The alternative selection is a sensitivity check, not a claim to have recovered the original code.

Across the eight mixes the median of the per-track ratios rises from 2.55 to 4.19 after selecting steadier lows. The ratio rises in all eight. Absolute upper movement actually drops in seven. Selecting a small denominator explains much of the effect. Stable low energy also does not establish stable pitch. Keep the audible observation. Drop the ratio as a target.

### How much trust to put in a stem

[HTDemucs](https://github.com/facebookresearch/demucs) supplied estimates for drums, bass, other and vocals. [DrumSep v2](https://huggingface.co/Acapellas/drumsep-v2-onnx) split the drum estimate again. In one comparison the lane labelled Kick went from about −14 to −44 dBFS RMS as the audible low sound grew more imposing. Elsewhere the front was almost entirely in Snare. The later, harder examples should be studied by ear across several lanes.

An explicit residual makes the WAVs sum back to the mix. That tests timing and bookkeeping. A wrong split can pass perfectly. Compare simple bands, the source mix and the estimates. Then make an original sound with known contributors and repeat the same listening test with actual isolated parts.

## Lessons from the projects

The two repositories were reviewed at source level. Their legacy suites were not rerun. Branch experiments, implementation behavior and recorded listening preferences carry different weights.

### zaaggenz

- The [initial family rejection and corrective auditions](https://github.com/techrote/zaaggenz/blob/d7e580c190d00e1d00a573a6b845c75ddddc1d4c/docs/gesture/ZG022_ZAAG_FAMILIES.md#L11-L38) favour genuinely different mechanisms. Upper Chop earned strong feedback with retained weight and hard upper articulation. This is evidence about a particular audition.
- The [later feedback on Open and Edge](https://github.com/techrote/zaaggenz/issues/232#issuecomment-5941888572) matters even though the [v3 renderer](https://github.com/techrote/zaaggenz/blob/bfd5164023693fce55fc73260096e3a91e29dd12/zaaggenz_zaag/krach_retry_v3.py#L91-L152) is from a separate development branch. Its upper oscillators follow integer multiples of the same integrated phase. Two liked versions did not need an independent chord generator. Their gain, phase, sweep and drive also differed. Test the gate alone before crediting it.
- [The prior research brief](https://github.com/techrote/zaaggenz/issues/323) already proposed competing brightness and loudness controls, plus a linked return. The [bridge implementation](https://github.com/techrote/zaaggenz/blob/d7e580c190d00e1d00a573a6b845c75ddddc1d4c/zaaggenz_linked/compile.py#L64-L87) changes the pitch inventory between versions. Hold the same tones and final approach, permute their interior order and compare silence separately. Add low re-entry to the sound itself.
- The [gesture compiler](https://github.com/techrote/zaaggenz/blob/d7e580c190d00e1d00a573a6b845c75ddddc1d4c/zaaggenz_gesture/compile.py#L62-L70) recorded deferred axes. One [phrase adapter](https://github.com/techrote/zaaggenz/blob/d7e580c190d00e1d00a573a6b845c75ddddc1d4c/zaaggenz_phrase/integration.py#L37-L43) rebound events to a common source. In the new tool, test every visible control at the rendered stem and in ordinary preview.
- Keep the [dry path plus a confined effect difference](https://github.com/techrote/zaaggenz/blob/d7e580c190d00e1d00a573a6b845c75ddddc1d4c/zaaggenz_dsp/band_router.py#L27-L50). The offline zero-phase design needs a latency-aware alternative for live use. [Early tests](https://github.com/techrote/zaaggenz/blob/d7e580c190d00e1d00a573a6b845c75ddddc1d4c/PRELIMINARY_RESEARCH_RESULTS.md) also show target-density bias and residual ghost tones. [Inverse search](https://github.com/techrote/zaaggenz/blob/d7e580c190d00e1d00a573a6b845c75ddddc1d4c/docs/inverse/ZG024E_DIAGNOSTIC_RESULT.md) tied its matched control on fresh examples. Defer automated fitting.

### codetempo

The reviewed tree still uses the name Walzer internally. Its [score and engine separation](https://github.com/techrote/codetempo/blob/45fb9de26cd9ab716c5fda67b9acb0ff6dddb4ea/docs/ARCHITECTURE.md#L21-L32) is worth borrowing. A portable score drives one renderer and an edit can take effect at a bar line while the old tail retires. [Loop-aware voicing](https://github.com/techrote/codetempo/blob/45fb9de26cd9ab716c5fda67b9acb0ff6dddb4ea/src/core/part.ts#L640-L716) treats the last chord as the predecessor of the first. Extend that idea to a full path cost with a pinned landing.

The [kick oscillator](https://github.com/techrote/codetempo/blob/45fb9de26cd9ab716c5fda67b9acb0ff6dddb4ea/native/src/v2/voice.rs#L1746-L1755) is a short swept sine with noise. The ordinary note-start settings do not express the continuous upper movement we need. Introduce intranote curves with persistent phase. Do not emulate movement by starting a new low note at every point.

## Research that changes a test

- [McDermott, Lehr and Oxenham on contour](https://mcdermottlab.mit.edu/papers/McDermott_Lehr_Oxenham_2008_relative_pitch.pdf) found recognisable contours in brightness and loudness as well as pitch. Test a brightness-only rival. Their tone sequences leave the case of one distorted tail open.
- [Sethares on spectral mappings](https://sethares.engr.wisc.edu/papers/specmap.html) gives a basis for trying targeted spectral relationships. It offers a transformation method, not a listener preference function.
- [Toiviainen and Carlson on embodied metre](https://online.ucpress.edu/mp/article/39/3/249/119731/Embodied-Meter-RevisitedEntrainment-Musical) observed motion at several metrical levels. Ask separately about fast tapping and slower movement in our faster material.
- [Sioros and colleagues on syncopation patterns](https://online.ucpress.edu/mp/article/39/5/503/182325/Syncopation-and-Groove-in-Polyphonic-MusicPatterns) compared existing patterns with altered ones in funk and rock. Use a scattered-edit control. Their result cannot prescribe where a krach fill goes.
- [Matthews and colleagues on rhythmic and harmonic complexity](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0204539) motivate separating pleasure and urge to move. Compare harmony and timing independently before combining them.
- [Kahles and colleagues on oversampling filters](https://aes.org/publications/elibrary-page/?id=20485) evaluated filter choices for nonlinear processing. Test the complete oversampling path on our own source and shaper. A factor alone is not a quality guarantee.
