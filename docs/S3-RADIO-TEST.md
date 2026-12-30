# S3-R3 WLED verification

## Repeat the host check

From the repository root in an x64 Visual Studio Developer Command Prompt, run

```cmd
py -3.14 firmware\S3Motion\test\radio.py
```

Python 3.10+ and a C11 compiler suffice. With GCC or Clang, use `python3 firmware/S3Motion/test/radio.py` and set `CC` if necessary. The default test uses only loopback and temporary build files. Leave the board disconnected if desired.

[The test harness](../firmware/S3Motion/test/radio_host.c) compiles the production [radio worker](../firmware/S3Motion/main/radio.c) directly. It substitutes a controlled clock, scheduler, Wi-Fi driver and socket hooks. The hooks check the requested IPv4 multicast group, destination port, TTL 1 and nonblocking sends. They redirect successful sends to a real UDP socket on 127.0.0.1. A separate [Python decoder](../firmware/S3Motion/test/radio.py) checks the received bytes.

On Windows with MSVC the test passed six simulated connection attempts. Checks included startup with the radio off, invalid requests, cancellation before and during connection, RAM-only configuration, a 20 s join timeout, link loss, replacement of a running session, stop, 24 consecutive send failures and cleanup. The worker combined a short peak with the newest reading, respected 20 ms minimum spacing and discarded a frame aged 120,001 µs. Three 44-byte datagrams arrived with the expected values in all 16 bands. The test also runs [the fixed byte fixture](../firmware/S3Motion/test/wled.c).

## Packet contract

The target is WLED [Audio Sync v2](https://kno.wled.ge/advanced/audio-reactive/#audio-sync), following its [packet layout](https://github.com/wled/WLED/blob/v16.1.0/usermods/audioreactive/audio_reactive.cpp#L799-L811) and [transmit and receive logic](https://github.com/wled/WLED/blob/v16.1.0/usermods/audioreactive/audio_reactive.cpp#L1201-L1269). The S3 sends the following fields to 239.0.0.1 over UDP, default port 11988. All floats are little-endian IEEE 754 binary32.

| Byte offsets | S3-R3 output |
| --- | --- |
| 0–7 | ASCII `00002`, terminating NUL and two zero bytes |
| 8–15 | Raw and smoothed levels as two floats |
| 16–17 | Peak flag and a zero byte |
| 18–33 | Sixteen band levels from low to high, each 0–254 |
| 34–35 | Two zero bytes |
| 36–43 | Magnitude and dominant frequency in Hz as two floats |

## Two-board test in Studio 0.20

An ESP32-S3 with 4 MB quad flash and 2 MB PSRAM ran the [official WLED 16.1.0 S3 4M QSPI build](https://github.com/wled/WLED/releases/tag/v16.1.0). The application SHA-256 was `c87ab59a9f1ed714cf160d3f64fe335894cac798aec920801a38c8d1099ffd04`. All four flash regions verified. The receiver used network-only audio input (type 254), Receive (mode 2), port 11988 and a temporary private access point. Its display output stayed off. No LEDs were attached to the receiver.

The offline Gyre editor ran in Chrome with a local serial bridge connecting its Web Serial streams to the installed S3-R3. The receiver had a separate USB status reader. A failed join to a nonexistent network went through joining and failure. Cancelling and reconnecting worked. With the authorized receiver, **its own serial info** reported idle → receiving v2 → idle on Stop → receiving v2 after a new Start → idle after disconnect. WLED [checks the exact size and version before decoding](https://github.com/wled/WLED/blob/v16.1.0/usermods/audioreactive/audio_reactive.cpp#L1299-L1333) and [shows the active sync version](https://github.com/wled/WLED/blob/v16.1.0/usermods/audioreactive/audio_reactive.cpp#L1893-L1908). The second interval of the extended stationary run counted 1,299 successful sends. The receiver has no per-packet receipt counter in that status. End-to-end packet loss and receiver LED colours were not measured.

Studio computes frequency bands on the real audio sample grid using [the WLED boundaries](https://github.com/wled/WLED/blob/v16.1.0/usermods/audioreactive/audio_reactive.cpp#L504-L535), with its own gain and compression. The tests check isolated tones in every band at both 44.1 and 48 kHz. The loopback test checks all sixteen decoded values independently of the radio test. [USB, touch and timing observations](S3-TELEMETRY.md) cover the limitations during a join.

## Optional physical check

Enable this only on an authorized network. Set the WLED AudioReactive receiver to **Receive**, choose a sound-reactive effect, and match the S3 UDP port. Play music in Studio and start WLED in Motion. A rising send count means the socket accepted packets. Delivery still depends on multicast support and receiver settings.

For a headless S3 receiver with native USB Serial/JTAG, enable WLED's serial JSON API. From the repo root use Python with pyserial and substitute the receiver's own port and USB serial. The monitor prints status changes only. Press Start and Stop in Motion while it runs.

```cmd
py -3.14 firmware/S3Motion/test/wled_status.py --port PORT --serial SERIAL --seconds 45
```

To inspect the actual S3 datagrams independently, replace the two example IPv4 addresses below with the PC's local interface address and the S3's address from your network administrator or router. No Wi-Fi key belongs in this command.

```cmd
py -3.14 firmware\S3Motion\test\radio.py --listen-on 192.0.2.20 --source 192.0.2.10 --port 11988 --seconds 10
```

This mode skips compilation, joins the group on the selected interface, filters by sender and prints counts and band maxima. The script closes its socket at the end. Compare a quiet passage with a loud one. Check Stop, USB disconnect and reconnect separately. Each new session should start with Wi-Fi off. A silent LAN alone cannot prove the radio shut down.

The optional listener's filtering was checked with synthetic input. The physical run used the receiver's own serial status. No PC Wi-Fi adapter, router or household network was used.
