# ZAAGDAW S3 Motion

This is a separate ESP32-S3-Matrix instrument. Its single native USB CDC port sends motion and touch events to the ZAAGDAW host. S3-R3 adds [matrix feedback and optional WLED Audio Sync](../../docs/MATRIX.md) on the same port. Boot starts with the LEDs dark and Wi-Fi off. USB carries control and analysis data only. No mouse or USB audio interface is exposed. The [CYD firmware](../CydPad) targets a different board.

## Play

Connect the S3 with its data cable. Leave the gold contacts untouched for the first second. Support the edges, leaving a little slack in the cable. To centre a comfortable grip, hold BOOT for about one second, release it, then keep still. Avoid pressing RESET while touching BOOT unless you intend to enter download mode.

In ZAAGDAW choose the S3 Motion controller and its port. Check the neutral and touch meters with the controller disarmed. Tilt left and right, then toward and away from yourself. Use reverse if an axis feels backwards. Check that both touch groups release before arming. With a clutch mapping, touch and hold the group while moving the board, release to freeze the value and return your wrist to centre before the next phrase.

At startup and after **Recover**, the firmware estimates gyro offsets over 96 successive stable samples. This board measured 10.59°/s at rest on one axis, above the original quiet threshold. Gravity direction, acceleration magnitude, angular speed and gyro spread must all remain within bounds during estimation. Keep still until the neutral counter reaches 32. The offsets stay fixed during play. BOOT and the host recenter command capture a fresh neutral after 32 quiet samples without relearning the gyro offsets. The deliberate press window is 600–4000 ms, measured on release. Recover reinitialises both sensors, so lift your fingers off all touch contacts first. Both calibrations are in RAM.

## S3-R3 feedback protocol

Check the manifest's `extensions` array before sending either optional request. Keep the USB reader draining even when playback is stopped. The sampling task consumes up to 256 bytes per 4 ms tick. The host splits full frames into at most 384 bytes per write, allows 7 ms for the 512-byte receive FIFO to drain and drops superseded frames. USB motion remains the priority.

* `zaagdaw/lights` takes a flat object with `rgb` (192 row-ordered RGB bytes as lower-case hex, or an empty string at zero brightness), `limit` (integer 0–64), `grb` (boolean), `fft` (16 bytes of lower-case hex), `raw` and `smooth` (integers 0–255), `peak` (boolean), `mag` (integer 0–65535) and `hz` (integer 1–11025). A zero limit keeps the audio data flowing while the display stays dark.
* `zaagdaw/wled` takes `ssid` (1–32 UTF-8 bytes), `key` (8–63 bytes or empty for an open network) and `port` (1–65535). An empty payload stops Wi-Fi and requests a black frame. Subsequent LED frames can relight the matrix. The station uses RAM storage with Wi-Fi NVS and PHY calibration storage disabled. Do not log serial traffic during setup.
* Both requests return `matrix` and `radio` driver availability, the last completed LED frame's `max` and `sum`, `wifi` (0 off, 1 joining, 2 online, 3 failed) and `sent` (24-bit send count). An acknowledgement can precede the effect on the LEDs. A new hello, USB unmount or 3.5 seconds without requests stops both outputs.
* GPIO14 drives a separate RMT DMA task. [matrix_pixels.h](main/matrix_pixels.h) limits every LED's R+G+B to 64 and the whole frame to 768 before byte-order conversion. The latest-only mailbox expires at 350 ms. The lower-priority [radio worker](main/radio.c) ignores audio older than 120 ms and spaces packets by at least 20 ms. See [USB measurements](../../docs/S3-TELEMETRY.md) and [packet and lifecycle checks](../../docs/S3-RADIO-TEST.md).

## Source build

Use an ESP-IDF 6.1.0 shell with Git. Start from a fresh build directory and the supplied sdkconfig.defaults. A retained pre-R3 sdkconfig can override the RAM-only radio settings. Run these commands from this directory.

```sh
git clone --no-checkout https://github.com/techrote/ESP32-QMI8658C-TiltMouse.git .donor
git -C .donor checkout --detach 2be851985fefb55bc0df3063b66896c4ec900092
idf.py -D IDF_TARGET=esp32s3 build
```

For an existing donor checkout, pass `-D TILTMOUSE_DIR=/absolute/path/to/checkout` on the build command. CMake verifies the revision and uses just the board, QMI8658, orientation, touch input and touch fusion components. Keep that checkout clean. [Donor context](https://github.com/techrote/ESP32-QMI8658C-TiltMouse/blob/2be851985fefb55bc0df3063b66896c4ec900092/RAG.md) and [integration notes](https://github.com/techrote/ESP32-QMI8658C-TiltMouse/blob/2be851985fefb55bc0df3063b66896c4ec900092/docs/TM-006-INTEGRATION.md) cover the sensing and timing decisions.

Before flashing a development board preserve a verified full flash image and its settings privately. Confirm the target by USB location, chip identity and serial. Enter ROM download mode by holding BOOT, tapping RESET, then releasing BOOT. Windows may assign a new port to each USB identity. Use `idf.py -p PORT flash` with the verified ROM port only. Tap RESET with BOOT released to start the app. The app advertises **ZAAGDAW S3 Motion** with the board's base MAC as uppercase hex serial.

## Check one board

Close other users of the port first. From a Python environment with pyserial, replace PORT with the **application** port and SERIAL with the actual USB serial.

```sh
python check.py --port PORT --serial SERIAL --seconds 15
```

Move through both axes, touch each group alone and lift. Inspect the measured ranges and transitions. A steady idle stream proves acquisition and serial transport. Touch, movement, editor routing and saved automation each require a separate observation. Use `--recenter` to request a neutral capture or `--recover` to restart both drivers. The script checks the protocol and device identity before either command.

## Sensor and transport details

* The QMI8658C driver verifies WHO_AM_I 0x05 on GPIO11/12 at 0x6A or 0x6B. Independent capacitive inputs use GPIO1–3 and 5–7. GPIO4 stays a reference. Never wire the contacts together.
* The estimator uses measured sample times and gravity correction. The gyro is reported in degrees per second. No absolute yaw is inferred. A fixed half-turn about X is selected at calibration for the opposite face. Recenter after turning the board over.
* Nominal periods are 4 ms for sensor polling and 8 ms for touch and telemetry. A sensor gap above 50 ms invalidates neutral. A missing input expires after 100 ms. Faults suppress controls and force recalibration. Driver retries are spaced at least 100 ms apart after three failures.
* The port uses WebRACK control v1 JSON lines. Open at 115200, request `hello` then `manifest/get`. Check `deviceId` equals `zaagdaw-motion` and use its tilt, touch and gyro event outputs. Poll `telemetry/get` at least once per second. Streaming stops after 3.5 seconds of request inactivity. `zaagdaw/recenter` and `zaagdaw/recover` take empty payloads. S3-R3 accepts compact commands up to 767 bytes before LF. Use the original 511-byte limit for earlier firmware.
* Each telemetry payload carries sequence, device milliseconds, calibration epoch, readiness, pitch and roll in degrees from neutral, angular rates, acceleration magnitude in g, left/right holds and diagnostics. `addr` is the IMU address in decimal, `cal` counts quiet samples up to 32 and `fault` uses bit 1 for IMU and bit 2 for touch (values 1 and 2). `tl` and `tr` are the strongest normalized evidence per group, from 0 to 8. One channel at 2.0 or two at 0.9 can press a group. Separate thresholds govern release, with two samples of debounce.
