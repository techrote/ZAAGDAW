# XY pad and the ESP32 CYD

Open **XY / USB** in the offline editor. Start with **Saw** for Tilt and Grain or **Krach roll** for Rate and Flutter. Hold a note or start playback. Arm **Write** during playback and drag the pad to record both controls into the automation lanes. The mouse, touchscreen, keyboard arrows and optional USB controller use the same mappings. Shift makes finer keyboard adjustments.

Each axis accepts a parameter and two limits in that parameter’s units. X travels left to right. Y travels bottom to top. Click ⇄ to reverse an axis or choose **Off** to move just one parameter. Changing to a parameter already in use swaps the axes. The browser remembers the mappings when local storage is available. Only recorded movements travel with the score.

## Draw a beat

Select a sounding synth beat in the sequence, then choose **XY / USB → Draw beat**. The active lane opens first. Choose another from the list if needed. Move horizontally through one beat and vertically through the parameter range. You can do this with the transport stopped, or draw while the phrase loops.

Lift to commit one stroke. The existing handover time stays in place. Close the pad to see the result in the main envelope editor or use Undo. Closing returns the USB controller to **XY control**, so you can keep performing without drawing over the selected beat.

![A two-peak Split curve drawn on the first beat in Rubber Choir](pad-draw.png)

## Load effects over USB on CYD-R3

Use the one-time [firmware installation](#build-and-upload) for R3 if the board still runs R1 or R2. Subsequent scene loads and recalls work while the gesture and transport streams are running. Some USB serial bridges reset when a port first opens.

1. Choose **XY / USB → WebRACK v1**, allow messages and **Connect CYD**. Press **Afterglow** to load [eight editable blends](../examples/Afterglow.fx.json). Click a numbered slot to play it. **Undo bank** restores the previous set until the next store.
2. Click a library thumbnail. The pad auditions the change in a separate RAM slot marked with a star. **A** and **B** choose which layer to edit. Pick a second look under B. **Mix** runs from A alone to B alone. Speed, Scale and Bend affect only the selected layer. Try combining **Rain script** with **Lumenopolis**.
3. Set a five-colour palette or use **Keep colors** when trying new A layers. B shares the palette. The scene name and the slot's tooltip identify the combination. Previews are stills of the individual effects at their factory settings.
4. Pick an empty slot to store the current patch. To replace a filled slot, press **Store** and click its number, or Shift-click. Changing the sound controls or writing automation never replaces an FX slot. **Pad FX** returns to the original onboard choices.
5. **Export** saves the eight slots in a separate `.fx.json` file. Store a preview first if you want to keep it. **Import** validates the whole bank before replacing anything. With browser storage available, the editor remembers the local bank and stages it on reconnect.

The board holds eight patches and one preview **in RAM**. After disconnecting, allow 3.5 seconds for the board to resume ZXY. Tap BOOT to step through saved slots and the original effects. Turning off the power clears RAM. A browser can only recall the patches in its own saved or imported bank. Use Export to move it between computers or local HTML copies.

![Offline controller with the FX browser, numbered slots and palette](cyd-library.png)

Fields covers interference, flames, glyphs, particles and organic patterns. Prism covers projected wire shapes, geometric ribbons and harmonic curves. Worlds covers skylines, seas, storms, gates, terrain and moving creatures. Each contains twelve touch-responsive routines with three presets apiece. These are pad adaptations, including approximations of the donor's simulations and volumetric scenes. The original scene IDs are searchable. The [December CYD-VISI0NS atlas](https://github.com/techrote/CYD-VISI0NS/tree/cbb630b118cbea45c24cf95589c8a60cc28c2f00/docs/fx-atlas/release-2026-12) supplies their source references.

## Play edge to edge on CYD-R2

Every pixel of the calibrated screen plays, including the percentages and status text. The ring marks the transmitted position. Lift and drag again to start a fresh trail. In **Draw beat**, the stroke stays visible until the next stroke or a mode change. Percentages show the outgoing position in the pad range. The editor shows the mapped value.

| Loom | Aurora | Vault |
|---|---|---|
| ![Braided cyan and pink strands](cyd-fx-1.png) | ![Green and violet curtains](cyd-fx-2.png) | ![Copper and blue gates](cyd-fx-3.png) |
| Pull the crossing point. Fast swipes spread the fibres. | Fold the two banks around your finger. Level stretches the lights. | Steer through the gates. Playback advances one rib per beat. |

These previews come from the firmware renderer with a simulated swipe. The display runs locally. Only control data crosses USB.

| BOOT while running | Result |
|---|---|
| Tap | Cycle the three effects in **Follow pad** or ZXY. |
| Tap twice within 360 ms | Turn the display and pad together by a quarter turn. |
| Hold for about a second and release | Toggle **Fine**. Pick up the previous position and travel a quarter as far as the finger. |
| Hold for two seconds and release | Start calibration in the original landscape orientation. Complete all four targets. |

Rotation and Fine changes take effect after you lift. Normal play never needs a tap on a screen button. On CYD-R1 only, tap the old **FULL** header for Fine.

## Pick a USB mode

The [CydPad firmware](../firmware/CydPad) supports both modes over one USB data cable. The board starts in ZXY mode.

| Mode | Gesture reporting | Return channel |
|---|---|---|
| **ZXY** | Compact one-way input, approximately 100 samples per second at most | The computer only reads. The board shows physical X and Y position. |
| **WebRACK v1** | Negotiated two-way control, up to 50 held samples per second plus touch and release | Axis labels and telemetry on R1 and R2. R2 can also receive the beat, level, display settings and mode indicators. |

1. Finish touchscreen calibration first. Close any serial monitor or other application using the port.
2. In a desktop browser with [Web Serial](https://developer.chrome.com/docs/capabilities/serial), choose the mode. For WebRACK v1, confirm that the selected device runs compatible ZAAGDAW firmware.
3. Click **Connect CYD** and select the board’s serial port. If opening the port resets the board, allow time for startup. Try the pad before arming Write.
4. Close the XY dialog to work in the editor while the USB pad remains active. Reopen it and click **Disconnect** to release the port. The browser never scans, reflashes or automatically reconnects devices. After a two-way session, the board returns to ZXY within 3.5 seconds of the last request.

If the browser does not offer Web Serial, the on-screen pad still works. For a missing port, check the USB data cable and the board's USB serial driver. The original board uses a CH340 bridge.

## Set the display from the editor

Choose **XY / USB → WebRACK v1 → Pad display**. Allow messages to the ZAAGDAW firmware, then connect. Choose **Landscape**, **Portrait CW**, **Landscape flipped** or **Portrait CCW**. **Invert display** accommodates panels that show a pale negative instead of the deep blue background. Leave it off on the original board tested here.

- **Follow pad** leaves effect selection on BOOT. **Use pad colors** lets each effect use its own palette. Turn this off and edit the Follow pad gradient to use one look as you tap through effects.
- Choose a named effect to recall and edit its individual palette. The centre stop sets the background. Each side moves from a midtone to a bright tip, one side for each light source. Click a colour or type its six-digit hex value. Try **Ember** on Aurora and reverse the banks.
- Adjust **Hue** and **Brightness** across all five stops. Double-click a slider to reset it. Editing an individual stop keeps the adjusted colours and resets the sliders. **Save gradient** stores one favourite per effect, so you can explore a preset and use **Recall** to return.
- **Apply to all** copies a gradient to the other effects and Follow pad. Use **Undo all** to recover the previous set. Browser storage, when available, remembers these settings separately from projects. The board keeps the last gradient and orientation in RAM until an update or reboot. The pad returns to its local effect when a two-way session expires.
- A transport tick follows the beat and the editor meter drives the effect. The indicators show **LIVE**, **PLAY**, **WRITE** and **DRAW**. The board can still play when the panel is closed.

## Build and upload

Target the **original ESP32-2432S028R** with an ILI9341 LCD, XPT2046 resistive touch and 4 MB flash. Check the [board pinout](https://randomnerdtutorials.com/esp32-cheap-yellow-display-cyd-pinout-esp32-2432s028r/) before use. Other CYD variants can use incompatible controllers and wiring.

With PlatformIO Core installed, build from the repository root.

```sh
pio run --project-dir firmware/CydPad
```

R2 and R3 read the same calibration as R1. An application-only update on the standard R1 layout at `0x10000` preserves the calibration partition.

**Uploading replaces the existing firmware.** Back up any firmware and stored settings you need. Confirm the target and replace COM7 with the board’s port before running the upload.

```sh
pio run --project-dir firmware/CydPad --target upload --upload-port COM7
```

At first boot, hold each target until it changes color, then lift. The first three corners establish orientation and scale. The fourth checks the result. To recalibrate, hold **BOOT** for about two seconds while the pad is running and release it. Finish calibration before reconnecting.

A merged factory image starts at flash offset `0x0` and can replace the partition table and device settings. PlatformIO’s single `firmware.bin` is an application partition image. Use the PlatformIO upload command above for a source build.

## Controller protocol

The browser opens the selected port at 115200 baud with no flow control and a 32 KiB receive buffer. Neither mode handles audio on the board. Only the host generates sound.

- ZXY uses ASCII lines such as `ZXY 1024 3072 1` followed by LF. X and Y are integers from 0 to 4095, followed by 1 while touched or 0 when lifted. Y increases upward. A held touch sends repeated samples. The host ends contact after 300 ms without a sample.
- WebRACK v1 uses UTF-8 JSON lines with `version`, integer `id`, `type` and `payload`. The host negotiates `hello` and checks `manifest/get` for device ID `zaagdaw-xy` and a two-channel XY event output. Unsolicited telemetry has id 0, type `telemetry`, `ok:true` and a payload such as `{"x":0.25,"y":0.75,"down":true}`. The `telemetry/get` request also returns that payload. The ZAAGDAW extension `zaagdaw/axes` sets and echoes two printable labels, `x` and `y`, up to 20 characters each. Labels stay in RAM. This controller implements the XY subset of the contract.

### Optional WebRACK extensions

The editor uses each extension only when listed by the manifest. Either may be absent. There is one outstanding request and one latest snapshot per extension. Touch reports remain independent of display acknowledgements.

- `zaagdaw/feedback` accepts integer fields `phase` (0–255 across one beat), `level` (0–255), `flags` (play 1, Write 2, Draw 4, Live 8) and `fx` (0 local, 1 Loom, 2 Aurora, 3 Vault). Replies report `fps` and `samples` per second. Changed frames are sent at most once per 67 ms. A stale beat fades out after 450 ms.
- `zaagdaw/appearance` accepts `rotation` (0–3 quarter turns), `invert` (boolean) and `colors` (five `#rrggbb` strings or an empty list for native palettes). The pad validates the complete set before accepting it with `{"applied":true}`. The editor coalesces updates over 84 ms. Neither extension writes flash.

### Scene contract

R3 adapts [CYD-VISI0NS live scene selection](https://github.com/techrote/CYD-VISI0NS/blob/cbb630b118cbea45c24cf95589c8a60cc28c2f00/include/visions/command.h) to WebRACK. The donor's [serial OTA slots](https://github.com/techrote/CYD-VISI0NS/blob/cbb630b118cbea45c24cf95589c8a60cc28c2f00/src/platform/esp32/serial_ota.h) switch complete firmware images and restart the board. ZAAGDAW sends compact data to the resident renderer. Adding a new rendering routine requires a firmware build. Sharing new combinations of the existing routines requires only a bank file.

Only send `zaagdaw/scenes` after successful negotiation and a matching extension. A full packet uses the following payload.

```json
{"slot":1,"play":true,"a":[25,0,88,56,42],"b":[6,2,110,40,50],"mix":26,"colors":["#a0ffff","#16c9da","#05081a","#da2c81","#ffc6ed"]}
```

Each layer lists routine 1–36, variant 0–2, speed 1–200, scale 1–100 and bend 0–100. Mix ranges from 0 to 100. A validated patch replaces the selected slot at a frame boundary. Set `play` to false to stage another slot. `{"slot":1}` recalls a loaded slot. Slot 9 is the preview, slot 0 releases the bank. `{"slot":1,"clear":true}` empties slot 1. Replies include slot, active index, the eight-bit occupation mask and uptime in milliseconds. The editor checks acknowledgements and coalesces edits. Rejected scene commands leave touch and beat reporting available.

The native [thumbnail tool](../firmware/CydPad/test/gallery.cpp) accepts the compiled firmware headers. With its executable built, run `node scripts/cydGallery.ts path/to/gallery.exe` before `npm run build`. The resulting image sheet is embedded in the offline editor.

### Recheck a board

Close the editor connection. Install pyserial and substitute the calibrated board's port below. The check runs a synthetic pulse, rotates through the four orientations and restores landscape and native colours. Move across the readouts and release to include touch events in the results.

```sh
python firmware/CydPad/check.py --port COM7 --seconds 32 --cycle --turn
```

On a freshly booted R3 with an empty bank, add `--bank` to exercise all eight slots and check continuous uptime. The check clears its temporary slots on exit. The 50-second R3 trial returned 700 feedback acknowledgements, 17–24 FPS and 98 touch polls per second. A separate live test drove the physical pad from the offline editor through a serial bridge. While recalling Afterglow slots it received 662 held samples and 48 releases, with Drive and Flutter written on 16 beats each. The 108 individual auditions on the same board kept the full bank intact, with 19–25 FPS, 99–100 input polls per second and increasing uptime throughout. These measurements cover the serial path and renderer counters. They do not measure optical latency.

On the R2 development CYD, 448 feedback requests in 32 seconds returned 22–25 completed LCD frames per second and 98 input polls per second after warm-up. These are firmware counters. The earlier full-screen swipe trial captured 305 held samples and four releases. The four-orientation timing run had no physical swipes. The desktop test in [preview.cpp](../firmware/CydPad/test/preview.cpp) exercises the corners, rotated coordinates and stroke interpolation. The [USB test](../firmware/CydPad/test/usb/test.cpp) uses ArduinoJson with a simulated serial stream and clock. Run `npm run ui:cyd` for the offline browser test.

### Rendering references

The [CYD-VISI0NS atlas](https://github.com/techrote/CYD-VISI0NS/blob/main/docs/fx-atlas/README.md) and the unmerged [Pulse Biomes aperture experiments](https://github.com/techrote/CYD-VISI0NS/blob/b5271a652c80dd8f44f04100ce1e496241a8c3b3/src/population/vault_performance_dynamic.inc) informed the strand, column and gate shapes. The display uses the [Roof Atlas Weave sampler](https://github.com/techrote/roof-atlas/blob/f687652a7db85ca3c0d7de56b8d26c9bfc34032c/include/sampling/weave.h) on half-resolution light fields. It alternates rounding by row and carries no previous frame. The [sampling investigation](https://github.com/techrote/roof-atlas/blob/5bd6a406db5b12b6512d496c70156c93076a4e47/docs/salt-choir/sampling.md) motivated keeping text, trail and cursor at native resolution. The LCD consumes the newest snapshot on its own core in eight-row DMA strips.

### Reference points

The [FM-1-CYDaux board configuration](https://github.com/techrote/FM-1-CYDaux/blob/064735127808c6fa12e3318c255e18d1a83152b3/firmware/board_config.hpp) and [touchscreen firmware](https://github.com/techrote/FM-1-CYDaux/blob/064735127808c6fa12e3318c255e18d1a83152b3/firmware/main.cpp) informed the independent SPI buses, four-corner calibration and BOOT behavior. The [WebRACK serial adapter](https://github.com/techrote/WebRACK/blob/d4dc0aaea15bbb6f61df88803335689c8e3d09cf/src/hardware/serial.js) and [hardware contracts](https://github.com/techrote/WebRACK/blob/d4dc0aaea15bbb6f61df88803335689c8e3d09cf/docs/hardware-protocol.md) informed the permission, framing, deadline and handshake behavior. Both modes use the ZAAGDAW firmware here.
