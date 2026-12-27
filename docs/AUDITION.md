# First audition · Can you mouth the turn?

Run `npm run audition` for the original comparison sets in `renders/audition`. Each colour and trial has a blind folder, source prints, scores, a reveal key and a playback manifest. Start with [the protocol](#run-in-short-passes) before opening the [listening decisions](RESULTS.md), which contain spoilers.

## What to deliver first

One editable session, two different source colours, a one-shot view, an aligned four-bar loop and one extra bar after the turn so the listener hears the payoff. The player switches versions without moving the playhead. No audition needs more than a few choices at once.

Begin at 180 BPM in 4/4. A beat lasts a third of a second. At 48 kHz that is 16,000 frames. Test a longer held version and another tempo after the first pass. These are convenient engineering fixtures.

| Span | Sound | What remains fixed |
|---|---|---|
| Bars 1–2 | A plainly articulated original kick. Enough room to hear its end. | Source, weight cycle, pulse and gain |
| Bar 3 | Repeat with one answer that opens late and falls back. | Onsets and low body |
| Bar 4 | Put one intervention in a fixed late slot. Try one at a time. | Position of the following downbeat |
| Bar 5 | Bring back bar 1. Print this in the audition render even if the editor loops at four. | The entire returning event, including its attack |

Keep a direct one-shot comparison outside that context. A shape that reads only after a cue is a useful composition result. Record it separately from a voice that speaks on its own.

## Run in short passes

**A · Hear before naming.** Use a steady front and body. Compare a flat upper bank, the same bank with moving weights and an ordinary moving EQ with similar overall brightness travel. Keep the main amplitude envelope, source phase and average level as close as practicable. Ask for the shape in the listener’s own syllables or a quick drawn line before revealing the labels. Repeat with the second source colour and reverse the order. Save the time where the gesture becomes obvious or gets lost.

**B · Is the chord doing work?** Compare the strongest version from A to one with frequency motion in two broad upper groups. Preserve the amount of upper energy, active time and general brightness path. Add a loudness-only variant of the flat sound on a separate comparison pass. If the extra groups only make a sharper whistle, keep the cheaper sound and examine whether the desired turn belongs across several hits.

**C · Move without speeding up.** Play the same pattern with a short body, a long body, then a long body with internal flutter. Remove the fast layer partway through and ask whether the slow count survives. Next add true onsets with similar apparent density. Let the listener tap the fast part and then move at a slower rate. Record which switch changed the gait, which simply added fizz and whether the low still feels dependable.

**D · Set up the joke.** Compare the straight phrase, a missing low with the top continuing, a complete gap and a tiny rough reply. Reuse the exact return. Ask where the expected hit was and when the groove felt back. Separate amusement, impact of return and ability to keep moving. Repeat the favourite after it becomes familiar.

**E · Test a linked bridge later.** Use the same multiset of intermediate tones, onset times, durations, levels and timbre, with the same penultimate and final event. Rearrange just the interior tones to compare a directed approach with a detour. Check jump sizes as a possible confound. Run a separate pair where a withheld low emerges under a continuing tail. Include a plain rest as the inexpensive alternative.

**F · Test memory later.** Use one original rough answer preceded by silence, a matching bright cue, or a cue with the same rhythm and a different contour. For cold comparisons use fresh material before exposing the matching version. A repeated clip cannot be made unfamiliar by shuffling labels.

## Keep comparisons honest

1. Fix the recipe, renderer version, phase, random seeds, reset policy, sample rate and exact play range. Save dry, front, body, upper, support and output as applicable. If a shared nonlinearity is used, print its output too.
2. Compare unity-gain stems before listening trims. A pinned component must subtract to zero, and the changed component must differ during the intended region. Check the edited preview against the saved render after compensating declared latency. Test a source swap and a null edit.
3. Measure identical repeated phrases for loudness. Start within 0.3 LU using one playback gain per version and back all versions down together for at least 1 dB of true-peak headroom. Check the match by ear. Avoid per-hit normalisation and limiting. A rest changes total energy, so hold the shared hits at the same gain in the gap test and report the resulting loudness difference.
4. Use neutral identifiers, vary presentation order, include a hidden repeat and keep the level-only lure separate from the matched trials. Reject comparisons whose main difference is a level error. Listen quietly and in mono as well as in stereo.
5. Take a favourite, a time and a concrete objection. Do not ask the listener to grade an engineering dashboard. After reveal, use self-identifying filenames and embedded title, revision, artist and preset ID. Retain the untrimmed renders and a small playback manifest.

## Decision record

| Question | What to record |
|---|---|
| What could you imitate? | The syllable or drawing, time of the turn, and whether it survived a change of source |
| What did you move to? | Fast articulation, slower count, point where either disappeared |
| Did the return land? | Expected hit, perceived return, any confusion or amusement |
| Would you keep it? | Favourite, objection, and the one edit worth making next |

If the plain version wins, keep it. If brightness alone wins, build a better shape editor. If upper revoicing repeatedly makes an answer clearer across both colours without sacrificing weight, advance it. If the difference exists only in the phrase, prioritise the supporting voice and its timing. The goal is a useful creative choice, not a population claim.
