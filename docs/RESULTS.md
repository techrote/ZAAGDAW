# Epic 01 · What I kept

**Start with Jawbreaker.** Two opening kicks say something like “rr-WAH”, the third stays put, and the fourth ends so early that the next one feels twice as long. In **Undertow** the surface pulses through a held low instead. Those are the two versions I would put in front of a player first.

I listened at normal speed to the generated mono audio, including the complete Switchback scene, repeated returns and selected passages from the comparison sets. I checked neutral take labels against the reveal files afterward for the contour, gait, drive, harmony and payoff comparisons. I knew the instruments and helped design the tests. These are working decisions from that listening pass. They do not establish a personal preference for the musician or a result across listeners.

## Decisions by milestone

### 01 · Give the kick a mouth

In the four-bar **Contour** test, listen at 3.00, 3.67 and 4.67 seconds. The zaag that read most clearly to me as a rounded “wah” was E, opening weights. C had a much narrower honk. A pulled the floor along with it. I could group B, F and G as nearly stationary but could not reliably tell which two were identical. B and F were the repeat, G was amplitude alone. I would keep a level control in the experiment and the weight curve in the instrument.

The result changed with the source. On krach, D and F made the same conspicuous pitch swoop. The quieter curled answer G had more of a separate voice than E. G was upper tuning. Keep that colour available. A single flat score for “movement” would miss the difference between a voice turning and the whole floor bending.

For the controlled weight experiment, Tear is off, Root follow is full, and oscillators share the same root. The deliberately rougher demo patches use an additional drifting bank. Switching it off leaves the punch and body unchanged.

### 02 · More than one speed

At 180 BPM the fast catches in zaag Gait D left a slower four-beat accent easy to follow. B put an actual second attack under each beat. That change took over my count. C and E left a buzz hanging after the shove fell away. The fast catches were flutter. Keep the subdivision clock independent of the slow accent, of the repeat count and of the gate on the low.

On **Rubber Choir**, hear the short hit at 4.33 s, the little pitched interruption at 4.67 s, the hollow rasp at 5.00 s and the full return at 5.33 s. The last two events both omit the kick body, yet I hear the step through them. A moment of high sound can carry the pulse of the missing low.

### 03 · Keep the dry path

In krach Drive, the two shared-bus passes B and E sounded denser but had less distinction between the knock and catches inside the tail. Dry A and band D both kept that separation. The case for an extra processor was weak here. In the instrument I kept upper drive as a starting patch and made bypass one click. On Jawbreaker the shaper mix is only 24%. Most of the motion comes from the second bank and the swell.

The first draft repeated a very regular buzz. Rechecking the rough, pulsing passages of the private listening material led to **Tear** and **Bloom**. I compared two levels of shaper mix on each new voice. The lighter treatment made the late opening much easier to hear. Extreme settings can still turn hissy or mask the front. [Filter, alias and level probes](VOICE.md) describe the engineering trade.

### 04 · Pass the answer across

In zaag Handover, listen from 4.08 s across beat 15. The upper roll keeps the beat. The pluck makes a four-note reply audible. I preferred the shorter tail B over the ducked one A for the clearest notes. A and the full-tail D are much closer. Solo the third row's difference to check what the detector actually did. Keep the pocket when the continuing grind matters.

The pluck, brass and whistle share the answer lane. The chord bed, sub and tick have their own lanes. A reply can be cued ahead of its destination or read a kick's contour. The separate memory trials let you test whether the cue changed your hearing of the answer. Repeated listening here cannot establish a cold response.

### 05 · Keep voicing optional

In zaag Harmony, A and C made a bright, slightly glassy swishing layer. B made the chord changes easiest for me to place by ear. D had the steadiest anchor. Those were the voiced top, following bass and pedal respectively. For a whole eight-bar phrase I prefer selective bass movement. I would save chord tracking for a specific answer or a contrasting section. It is audible, but the extra motion alone did not earn a default.

The engine searches connected three-note voicings, including the cost of the last-to-first transition. Major and minor triads, pinned keys, explicit inversion, register limits, a cents table and directional minor scale steps cover the first pass. Individual partial tracking from mixed audio and automatic fitting remain outside the instrument.

### 06 · Let the joke end

**Switchback** runs at 185 BPM. Bars 1–4 establish the knock, 5–8 answer it, and 9–11 move to a more continuous voice. Bar 12 begins at 14.27 s. The landing is bar 13 at 15.57 s, frame 747,243 at 48 kHz. Listen to the three files ending in “Turn” in the previews folder. The landing is 2.59 s into each preview.

- **Restrained** makes the change of voice itself the event. The return feels less marked.
- **Playful** doubles the kick, stammers on the front, slips in an answer and throws four little scratches across the last beat. It made me notice the joke most on the first pass. On repeat the scratches occupy some of the space I want before the low comes back.
- **Switchback** leaves a rest after the reply. This is the one I kept as the main take. The tiny surviving tick makes the weight easier to anticipate. In the separate krach Payoff comparison, C, the full gap, also gave me the clearest restart. A and D, the carrying tail, were more useful for continuity.

The three scores change only bar 12. The returning attack and dry kick agree. A little sidechain release can differ across the first milliseconds of the return. The entire mix should not be expected to null there.

## Verification

| Check | Result in this build |
|---|---|
| Engine, transport and export tests | 63 passed. Includes subtraction tests, identity routes, roll continuity, cue isolation, fixed-ms timing, 64-bar clock bounds, scheduling, rapid switches, samples, tuning and score validation. |
| Desktop Chrome offline | The 48 kHz mix and an edited 44.1 kHz, 193 BPM mix with return matched Node with maximum absolute sample difference 0. Rebuilt stem sum matched the pre-master. Web Audio output was checked with an analyser. |
| Editor round trip | Dial drag, hit preview, undo, redo, A/B, tempo and rate changes, seek, sample re-import, JSON, hidden takes, favourites, pinning, solo and swerve tested. All panels fit at 1,280, 393 and 320 px with no network requests. |
| Example prints | 13 projects, 34 named float WAVs including previews, four stem packs. The hottest full loop measured about −2.08 dBTP on the internal meter. |
| Audition | 24 groups, 88 sources, 112 neutral presentations including one hidden repeat per group. FFmpeg found at most 0.003 LU spread among the loudness-matched groups and a maximum peak of −1.66 dBTP over the blind prints. |

Measurements describe these exact prints. The comparison gain is constant over each file. Gap, cue, handover, placement, bridge and level-control tests use a shared gain to preserve the common hits. One-shots are metered over four repetitions for loudness. The identity of the hidden repeat is reproducible. See [the protocol](AUDITION.md) before running another session.

## 07 · Where to stop

Writing the three endings exposed a specific problem. I can compare two versions of a scene in time, but I cannot queue a different saved scene after the ending to hear a transition to new material. A small ordered list of scene IDs, repeat counts and explicit cut or carry settings would solve that problem. A second timeline, recording tracks and a plug-in host can wait. The current editor stops at one 16-bar scene. Save alternatives as separate scores or favourites.

The renderer is TypeScript shared between a browser worker and Node. The proposed Rust core would have added a second build path before the sound was settled. Complete-buffer rendering makes the zero-phase filters and exact exports practical, at the cost of edit latency and memory on long scenes. Project revisions cover the whole score. Hit IDs identify beat slots and stay with those slots through a swap. The engine works in mono and the sample slot edits a whole recording. It cannot recover isolated kick layers from a finished mix.

The remaining decision belongs to the player. Which sound is repeatable enough to sing, which layer carries the slower step, and which return still works on the fifth play? Save the beat and one objection with the favourite.
