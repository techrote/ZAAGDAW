# XY pad and the ESP32 CYD

Open **XY / USB** in the offline editor. Start with **Saw** for Tilt and Grain or **Krach roll** for Rate and Flutter. Hold a note or start playback. Arm **Write** during playback and drag the pad to record both controls into the automation lanes. The mouse, touchscreen, keyboard arrows and optional USB controller use the same mappings. Shift makes finer keyboard adjustments.

Each axis accepts a parameter and two limits in that parameter’s units. X travels left to right. Y travels bottom to top. Click ⇄ to reverse an axis or choose **Off** to move just one parameter. Changing to a parameter already in use swaps the axes. The browser remembers the mappings when local storage is available. Only recorded movements travel with the score.

## Draw a beat

Select a sounding synth beat in the sequence, then choose **XY / USB → Draw beat**. The active lane opens first. Choose another from the list if needed. Move horizontally through one beat and vertically through the parameter range. You can do this with the transport stopped, or draw while the phrase loops.

Lift to commit one stroke. The existing handover time stays in place. Close the pad to see the result in the main envelope editor or use Undo. Closing returns the USB controller to **XY control**, so you can keep performing without drawing over the selected beat.

![A two-peak Split curve drawn on the first beat in Rubber Choir](pad-draw.png)

## Pick a USB mode

The [CydPad firmware](../firmware/CydPad) supports both modes over one USB data cable. The board starts in ZXY mode.

| Mode | Gesture reporting | Return channel |
|---|---|---|
| **ZXY** | Compact one-way input, approximately 100 samples per second at most | The computer only reads. The board shows physical X and Y position. |
| **WebRACK v1** | Negotiated two-way control, up to 50 held samples per second plus touch and release | The editor checks device identity, sends the selected axis names and polls the board. |

The board displays physical position in percent. The editor shows the mapped value. Tap **FULL** on the board for **FINE**. Fine mode starts at the previous position and moves a quarter as far as your finger. Tap again to return to direct positioning.

1. Finish touchscreen calibration first. Close any serial monitor or other application using the port.
2. In a desktop browser with [Web Serial](https://developer.chrome.com/docs/capabilities/serial), choose the mode. For WebRACK v1, confirm that the selected device runs compatible ZAAGDAW firmware.
3. Click **Connect CYD** and select the board’s serial port. If opening the port resets the board, allow time for startup. Try the pad before arming Write.
4. Close the XY dialog to work in the editor while the USB pad remains active. Reopen it and click **Disconnect** to release the port. The browser never scans, reflashes or automatically reconnects devices. After a two-way session, the board returns to ZXY within 3.5 seconds of the last request.

If the browser does not offer Web Serial, the on-screen pad still works. For a missing port, check the USB data cable and the board's USB serial driver. The original board uses a CH340 bridge.

## Build and upload

Target the **original ESP32-2432S028R** with an ILI9341 LCD, XPT2046 resistive touch and 4 MB flash. Check the [board pinout](https://randomnerdtutorials.com/esp32-cheap-yellow-display-cyd-pinout-esp32-2432s028r/) before use. Other CYD variants can use incompatible controllers and wiring.

With PlatformIO Core installed, build from the repository root.

```sh
pio run --project-dir firmware/CydPad
```

The firmware has been cross-compiled for the ESP32 target. Browser transport checks use simulated ports. Physical calibration, timings and the complete USB link still need checking on a board.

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

### Reference points

The [FM-1-CYDaux board configuration](https://github.com/techrote/FM-1-CYDaux/blob/064735127808c6fa12e3318c255e18d1a83152b3/firmware/board_config.hpp) and [touchscreen firmware](https://github.com/techrote/FM-1-CYDaux/blob/064735127808c6fa12e3318c255e18d1a83152b3/firmware/main.cpp) informed the display strip, independent SPI buses, four-corner calibration and BOOT behavior. The [WebRACK serial adapter](https://github.com/techrote/WebRACK/blob/d4dc0aaea15bbb6f61df88803335689c8e3d09cf/src/hardware/serial.js) and [hardware contracts](https://github.com/techrote/WebRACK/blob/d4dc0aaea15bbb6f61df88803335689c8e3d09cf/docs/hardware-protocol.md) informed the permission, framing, deadline and handshake behavior. Both modes use the ZAAGDAW firmware here.
