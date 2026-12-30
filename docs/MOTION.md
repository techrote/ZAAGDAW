# Playing S3 Motion

**Gyre** is a short, playable introduction. Select it from the scene list and play once with the controller disarmed. Listen for the wide answer at 4.8 seconds, the interruption from 9.6 seconds and the return at 14.4 seconds. The two written answers come from hand-authored tilt poses processed through the same mapper and automation writer as a live take. The project stores editable envelopes, so it travels without the board. Use the first four bars for your own answer.

## First touch

1. Use the [S3 firmware and setup instructions](../firmware/S3Motion). Connect only the intended Waveshare ESP32-S3-Matrix. Rest it on a nonconductive surface with the gold contacts clear. Give the USB cable some slack.
2. Open ZAAGDAW.html in desktop Chrome or Edge. Choose **Motion → Connect S3** and the application port. Check for the S3 identity, sensor address and **Neutral 32/32**. The connection starts disarmed. Move the board and check the ring before enabling sound.
3. Support the short edges with a light grip and let the cable hang loosely. Rest your forearms. Keep fingers away from GPIO1–7 while establishing a comfortable resting pose. Click **Recentre** or hold BOOT for about a second and release. Stay still while the counter fills.
4. Choose **Rubber Choir** and **Hold left**. Press **Arm motion**. Hold a sounding note using **Hold note** or play the phrase. Touch the left group and gently roll the board to move Split. Tip it toward and away from you for Grain. Lift your finger, return your wrist to centre and touch again. The solid dot picks up from the last value. The ring follows your physical pose.
5. Choose **Write** to record motion. Touched lanes appear below the active sequence row. Close the panel to watch them while performing. Stop to finish the pass and disarm, then use **Save** for the project. One Undo removes a pass. Turn Live off to hear the full render before printing.

The controller uses USB serial. It sends no keyboard, pointer or audio reports. The computer generates sound. A MIDI keyboard can play the same patch. MIDI, CYD and motion inputs can coexist, but assigning multiple sources to one parameter can overwrite the last move.

## Shape the response

| Preset | Roll | Pitch | Try this |
| --- | --- | --- | --- |
| Rubber Choir | Split | Grain | Open the braid as you rise, then let it scrape on the way down. |
| Krach | Rate | Flutter | Speed up the edge while keeping the body planted. |
| Hollow | Reversed Fold | Wet | Pull a pocket out of a sustained tail, then return to centre. |
| Lift | Chorus | Harmoniser | Catch a short answer with width and a second pitch. |

Pick other lanes and set both endpoints in the displayed units. Reverse either axis if your grip runs the other way. **Absolute** relates displacement from the pickup pose to the available range. Higher sensitivity uses less wrist travel. Increase deadzone for a quieter centre, raise the curve exponent for gentler small moves or add smoothing for a softer sweep. **Rate** keeps moving while tilted and stops near the pickup pose. **Always live** removes the clutch while armed.

## Put the contacts to work

GPIO1–3 and GPIO5–7 are two independent groups. GPIO4 stays a separator. Touch the exposed contacts with a fingertip. Do not wire the pins together. Check that the individual group meters rise and release before assigning a note. One strong contact or two moderate contacts can qualify. These are group controls, not seven independent keys.

The right group starts **Off** because a supporting finger can brush it when you tilt the bare board. To play a sustained F1 with the right hand, set **Right → Hold note** and select F1. The example below shows this configuration during a physical test.

![The S3 Motion panel while the left clutch is engaged, with a trace across Split and Grain](s3-clutch.png)

- **Hold note** gates a selected note for the length of a touch. **Trigger** gives a short attack. Played notes are for live monitoring.
- **Hold Write** starts a pass while held and ends only a pass it started. Use this on one side with a clutch on the other, or with Always live.
- **Hold effect** raises a chosen parameter while touched. Choose a different parameter from the tilt axes. With Write active this movement is recorded as automation.
- **Recentre** requests a new neutral. **Off** leaves the group inactive.
- **Flick** adds an optional note accent from a quick twist about the board normal. It uses angular rate, with a cooldown and a return-to-rest threshold. It does not track a compass heading.

## Draw and recover

Select an unlocked sounding beat, then **Motion → Draw beat**. Choose the desired lane and arm. Hold the designated group or the on-screen pen while rolling across the beat. Pitch controls height. Release to commit. Drawing uses absolute position and works with playback stopped. Close the drawing view to return to performance disarmed. Rests, samples and locked beats are protected.

**Panic** releases sounding notes. A stale stream releases held actions and new contact needs a lift first. Disconnect disarms the panel. Reconnect explicitly and check the neutral and touch meters before arming. If the counters stall or a contact stays high, set the board down with contacts clear and use **Recover** to restart the sensor drivers, learn the bias and recalibrate. The matrix starts dark. S3-R3 adds the [8×8 preview, lighting controls and WLED Audio Sync](MATRIX.md). The two outputs start independently. Neither one arms motion or starts the transport. The host displays position, clutch, touch evidence, acceleration, gyro activity and faults.

Live monitoring and the full offline render can differ. See the [Live guide](WORKBENCH.md#play-and-record-live) for recording scope, Touch and Latch.
