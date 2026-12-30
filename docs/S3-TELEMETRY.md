# S3-R3 telemetry during matrix feedback

The 280 ms gap reproduced when the old diagnostic stopped reading USB for half a second. No reports went missing in either continuous-read pass. The test used the installed S3-R3 over native CDC on Windows with Wi-Fi off. The light stimulus was a single moving pixel at 4/255. All runs had an 8 ms median device interval, zero calibration epoch changes and zero unready or fault reports.

| Pass | Reports | Longest device interval | Sequence step there | Missing reports | Longest host interval |
| --- | ---: | ---: | ---: | ---: | ---: |
| Continuously drained, dark, 5 s | 630 | 9 ms | 1 | 0 | 9.9 ms |
| Continuously drained, 25 light updates/s, 5 s | 627 | 10 ms | 1 | 0 | 17.9 ms |
| Dark, deliberate 500 ms read pause | 220 | 128 ms | 16 | 15 | 508.1 ms |
| Former readline loop, 80 updates with 40 ms sleeps | 947 | 10 ms | 1 | 0 | 51.9 ms |
| Former loop followed by 500 ms read pause | 159 | 280 ms | 35 | 34 | 550.0 ms |

The two reports spanning the 280 ms device gap arrived just 1.8 ms apart at the host. In [motion.c](../firmware/S3Motion/main/motion.c) the sequence increments once per due report before USB transmission. [wire.c](../firmware/S3Motion/main/wire.c) skips unsolicited reports when the transmit FIFO has less than 960 bytes free. Advancing by 35 steps in 280 ms is consistent with the sensor loop continuing while the host fell behind. The pause also produced losses with the matrix dark. The original run lacked sequence and arrival-time evidence, so its exact cause remains open.

**Stale light input.** With USB reads continuing, withholding LED updates for 500 ms gave a last-completed-frame status of zero peak and zero sum after the 350 ms deadline. The probe also sent an explicit black frame and rechecked zero before closing. These readings measure reported output. They do not measure optical brightness, RF operation or real-time audio.

## Offline Studio and radio load

The measurements above isolate reads. A separate run used Gyre in the offline Chrome editor, with a local USB bridge to the installed S3-R3. A full RGB line is about 565 bytes. Early single-write runs intermittently lost acknowledgements, including one expired session. The 512-byte CDC buffer and the 256-byte-per-tick reader made pacing worth testing. Sending up to 384 bytes at once with a 7 ms drain interval completed 2,347 light requests in the long USB pass. The editor now uses that pacing, expires obsolete lighting requests after 250 ms and counts their replies as heartbeats. There is no proof that buffer size alone caused the lost replies.

With Wi-Fi off and lights cycling at 4/255, the long editor pass collected 19,046 motion reports, median 8 ms and maximum 16 ms. Seventeen individual reports were skipped. No frame reported a sensor fault or lost readiness. The live clutch take saved edits on 58 beats for both Split and Grain. An earlier take that started with a finger already down correctly required a lift.

**Wireless startup can briefly recalibrate the board.** During two joins to the WLED access point the device timestamps jumped by 82 and 76 ms and the calibration epoch advanced. The sensor code enforces a 50 ms gap limit and needs 32 quiet samples again. Start WLED with the board still, then arm motion. The explicit Recover command also reinitializes the drivers and can interrupt reports for longer. These are distinct from the deliberate host read pause above.

With the board flat, Wi-Fi activity also produced weak raw left-group events. One unguarded test detected them in 630 of 1,450 online reports. To prevent spurious automation, Studio requires a firm contact of 2.0 and uses a hold threshold of 1.5 during Wi-Fi use and for 750 ms after Stop. Unfiltered signal levels remain visible. The original dual-contact thresholds still apply to wired use.

In the longer guarded stationary run the matrix and master analysis remained active through two real connections. The measured lit interval included 18,633 reports, 407 skipped reports and 36 unready reports during the two joins. Once online, all 17,068 observed reports were ready. The maximum within-session interval was 16 ms. The raw touch signal reached 1.40. Studio accepted zero touches and saved zero unwanted lane edits. Output timing is best effort. The bridge saw two lighting send intervals of about 0.4 s under load, long enough for the LED watchdog to blank the matrix. The live worklet kept producing nonzero samples. A second 110-second wireless send pass, without the parallel full test suite, sent 1,735 packets and had 13,571 ready reports with a 17 ms maximum online interval. That run also had zero accepted touches. No audio loopback measurement was made to rule out individual hardware playback glitches.

The packaged Gyre editor also replayed a previously captured clutch movement through its input path while the actual S3 drove the matrix and the receiver reported v2. That pass saved 50 beats on both lanes. It verifies routing under radio load using recorded motion. In the automated offline browser check, both feedback paths stayed enabled through WAV export after a two-lane take. The exported PCM matched the standalone renderer sample for sample. The automated check substitutes a serial peer and uses the actual Live worklet, Web Audio master and project writer.

## Repeat

Close the editor connection and run with Python and pyserial, substituting the actual S3 application port and USB serial number. The probe checks both and the 303A:4001 USB ID before opening. Leave the controller calibrated. The optional `--compare` flag adds the deliberately stalled reads and former per-byte loop. Skip that flag for normal testing. USB buffering and host timings vary by machine.

```
python firmware/S3Motion/test/lights.py --port PORT --serial SERIAL --compare
```
