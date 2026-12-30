"""Read WLED's own AudioReactive verdict over USB. Requires pyserial."""
import argparse
import json
from time import monotonic, sleep

from serial import Serial
from serial.tools.list_ports import comports


def sound_status(port):
    # WLED's verbose JSON reply also contains identifying network data.
    # Extract only the two audio fields. Never print or save the response.
    port.reset_input_buffer()
    port.write(b'{"v":true}\n')
    buf = bytearray()
    end = monotonic() + 1.3
    while monotonic() < end and len(buf) < 65536:
        buf.extend(port.read(max(1, port.in_waiting)))
        while b"\n" in buf:
            line, _, buf = buf.partition(b"\n")
            try:
                reply = json.loads(line)
                fields = reply["info"]["u"]
                src = fields["Audio Source"]
                sync = fields["UDP Sound Sync"]
            except (ValueError, KeyError, TypeError):
                continue
            if not isinstance(src, list) or not isinstance(sync, list):
                continue
            if "UDP sound sync" not in src or "receive mode" not in sync:
                return "Check AudioReactive Receive mode"
            if " - receiving" in src:
                return "Receiving v2" if " v2" in sync else "Receiving a different version"
            if " - idle" in src:
                return "Idle"
            return "Waiting for multicast"
    return "No compatible WLED reply"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", required=True, help="WLED receiver USB serial port")
    parser.add_argument("--serial", required=True, help="Receiver USB serial identity")
    parser.add_argument("--seconds", type=int, default=15)
    args = parser.parse_args()
    if not 1 <= args.seconds <= 600:
        parser.error("Choose 1 to 600 seconds")
    device = next((p for p in comports() if p.device == args.port and
                   p.serial_number and p.serial_number.upper() == args.serial.upper() and
                   (p.vid, p.pid) == (0x303a, 0x1001)), None)
    if not device:
        parser.error("Expected the specified ESP32-S3 USB Serial/JTAG receiver")
    receiver = Serial(port=None, baudrate=115200, timeout=0.2, write_timeout=0.5)
    receiver.port = device.device
    receiver.rts = False
    receiver.dtr = True
    with receiver:
        sleep(0.35)
        start = monotonic()
        previous = None
        while monotonic() - start < args.seconds:
            state = sound_status(receiver)
            if state != previous:
                print(f"{monotonic()-start:.1f}s  {state}", flush=True)
                previous = state
            sleep(0.6)
