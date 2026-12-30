# S3 Matrix · ZAAGDAW 0.20

Open **Gyre** in the offline editor. Press **Motion → Play**. The Matrix section works without hardware. Start with **Split spectrum** to see sixteen bands from the actual master. For **Wrist trail**, drag on the grid to stand in for tilt and left touch while no controller is connected. The preview does not play a note or write automation.

![Gyre playing in the offline editor. The Matrix column blends Spectrum 16 with Peak caps from the master.](matrix-preview.png)

## Play the board

1. Connect the Waveshare ESP32-S3-Matrix over native USB. Leave the touch groups free and hold still while it finds neutral. Use **Connect S3** in desktop Chrome or Edge. Existing S3-R3 firmware needs no update.
2. Set brightness low and press **LEDs off** to turn the matrix on. The display follows the board even before **Arm motion**. With **Pilot lights**, tilt to move the cursor. Touch left and right for edge indicators. Arming adds axis markers. Write changes the cursor and adds an indicator.
3. For wireless feedback, set up WLED below **before arming**. Then try **Rubber Choir → Arm motion → Write**. Grip the left contacts firmly and tilt. Lift to park both values. Re-grip from a comfortable position. Stop to inspect the editable Split and Grain lanes. The physical tilt cursor can move while the musical values stay parked.
4. Closing Motion leaves active outputs running while the editor remains visible. Turn the LEDs off or stop Wi-Fi separately. **Disconnect** ends both. Every new connection starts dark with wireless disabled. Older S3 firmware keeps motion controls and a local preview. Its output buttons stay disabled. CYD modes and the 108 CYD looks remain in **XY / USB**.

## Shape a look

| Preset | Try this |
| --- | --- |
| Pilot lights | See tilt and the two touch groups while arming and writing. |
| Wrist trail | Sweep a diagonal. Adjust depth to change the length of the comet. |
| Split spectrum | Watch eight lower bands rise and eight higher bands descend. |
| Beat radar | Crossfade from the playhead to ripples driven by bass. |
| Signal rain | Mix the scrolling spectral history with falling columns. |
| Hot core | Turn a slow bed of embers into short beat flashes. |
| Orbit | Roll the board to move the two interwoven patterns. |
| Pocket monster | Tilt the face over an accent pattern and try the pads. |

Both layer menus contain 24 effects grouped by input. **A → B** at 0% solos A and 100% solos B. Each layer has its own trail and timing state. Speed and Depth control both layers where applicable. Transport-locked accents follow beat phase. The 16-bar meter shows the master, including Live and rendered playback. Audio gain scales analysis for both outputs without changing the mix. The tap never starts the audio engine or requests a microphone.

Choose a palette or edit the five colours from the two ends of the gradient toward its central shadow. **Store** replaces the selected slot and keeps the bank in browser storage where available. **Export** includes unsaved changes to the current slot. **Import** loads eight validated slots for audition. Store to persist them. Import the supplied [factory bank](https://github.com/techrote/ZAAGDAW/blob/v0.20.0/examples/Matrix%20Lights.matrix.json) to restore all eight. Names are editable in the JSON. Presets have no power, wiring or network fields.

Rotation is clockwise. Choose RGB or GRB for the actual LED order. Enable Zigzag only for alternating row wiring. These corrections affect the physical byte layout. The preview shows the expected visible image after wiring compensation. It uses the same cumulative rounding, rotation and brightness budgets as S3-R3, with a fixed display curve to make dim steps visible. It is not a photometric measurement. With output on, **Peak** and **Σ** show the last completed device frame. In preview they are predicted.

**Heat and blanking.** Start at 4–8/255. The firmware caps every channel at 64/255, each pixel's RGB sum at 64, and the entire panel's sum at 768. Broad patterns may stop getting brighter as they reach that budget. Stop if the board gets hot. See the [Waveshare board guide](https://docs.waveshare.com/ESP32-S3-Matrix). Unready or stale motion blanks the image. The device also blanks after 350 ms without fresh pixel data. These limits only apply to the S3 matrix.

## WLED Audio Sync

Set a WLED AudioReactive receiver to **Receive** with UDP port **11988**. Select an audio-reactive effect if LEDs are attached. A microphone is unnecessary. Both boards need a common 2.4 GHz network that permits multicast. A WLED access point can also host the S3 directly. On the test receiver the temporary access point is available for five minutes after power-up and remains active during use. If it is asleep, restart the receiver and join promptly. WLED may take 15 seconds to open the listener.

In **Motion → WLED Audio Sync** enter the network name and key locally, match the port and press **Start WLED**. Keep the S3 still and release the contacts. Starting Wi-Fi can briefly rebase neutral. Wait for Sending and 32/32 before playing. During wireless use a firm touch needs a group meter of 2.0 to start and 1.5 to hold. Weak group readings during radio activity remain visible on the meters. **Stop Wi-Fi** ends the session. It can blank the LEDs for one frame. The next LED update restores the look if enabled.

The fields clear on submission, close and disconnect. Credentials go over the local USB serial link to the S3's RAM. Studio never includes them in projects, banks, browser storage or logs. Avoid recording raw serial traffic. A failed join times out in about 20 seconds. Link loss closes the socket and requires another explicit Start. **Sending** counts accepted UDP sends. Check the receiver's own Info page for **UDP sound sync · receiving** and **receive mode v2**. If idle, confirm the port, AudioReactive settings and multicast support. Silence can still produce valid packets.

[Motion and drawing](MOTION.md) · [Telemetry measurements](S3-TELEMETRY.md) · [Packet layout and receiver verification](S3-RADIO-TEST.md) · [Firmware source](https://github.com/techrote/ZAAGDAW/tree/v0.20.0/firmware/S3Motion)
