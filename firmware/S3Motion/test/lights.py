"""Measure S3-R3 telemetry and a single dim pixel. Requires pyserial. No network."""
import argparse
import json
from statistics import median
from time import monotonic, sleep

from serial import Serial
from serial.tools.list_ports import comports


LIGHTS = "zaagdaw/lights"
OFF = dict(rgb="", limit=0, grb=False, fft="00"*16, raw=0, smooth=0, mag=0, hz=1, peak=False)


def pixel(i):
    rgb = bytearray(192)
    offset = 3 * ((i * 3) % 64)
    rgb[offset:offset+3] = bytes([32, 180, 255])
    return dict(OFF, rgb=rgb.hex(), limit=4)


class Probe:
    def __init__(self, port):
        self.port = port
        self.seq = 0
        self.buffer = bytearray()
        self.samples = []
        self.read_by_line = False

    def read(self):
        if self.read_by_line:
            chunk = self.port.readline()
        else:
            chunk = self.port.read(max(1, self.port.in_waiting))
        now = monotonic()
        self.buffer.extend(chunk)
        response = None
        while b"\n" in self.buffer:
            line, _, self.buffer = self.buffer.partition(b"\n")
            try:
                reply = json.loads(line)
            except ValueError:
                # An already-open stream may start mid-line at hello.
                if self.seq == 1:
                    continue
                raise
            if reply.get("id") == 0:
                self.samples.append((now, reply["payload"]))
            elif reply.get("id") == self.seq:
                response = reply
        return response

    def ask(self, kind, payload, expect=True):
        self.seq += 1
        message = dict(version=1, id=self.seq, type=kind, payload=payload)
        self.port.write((json.dumps(message, separators=(",", ":")) + "\n").encode())
        end = monotonic() + 1
        while monotonic() < end:
            reply = self.read()
            if reply:
                if reply.get("ok") is not expect:
                    raise ValueError(kind + " status mismatch")
                return reply.get("payload")
        raise TimeoutError(kind)

    def listen_until(self, end):
        while monotonic() < end:
            self.read()

    def lights(self, frame):
        ack = self.ask(LIGHTS, frame)
        assert ack["matrix"] and not ack["wifi"] and not ack["sent"]
        assert 0 <= ack["max"] <= 4 and 0 <= ack["sum"] <= 12
        return ack["max"], ack["sum"]

    def summarize(self, label):
        times, samples = zip(*self.samples)
        pairs = list(zip(samples, samples[1:]))
        dt = [(b["ms"] - a["ms"]) % 2**32 for a, b in pairs]
        seq = [(b["seq"] - a["seq"]) % 2**32 for a, b in pairs]
        gaps = [(b - a)*1000 for a, b in zip(times, times[1:])]
        worst = dt.index(max(dt))
        missed = sum(step - 1 for step in seq)
        epoch = sum(a["epoch"] != b["epoch"] for a, b in pairs)
        bad = sum(bool(f["fault"]) or not f["ready"] for f in samples)
        print(f"{label}: {len(times)} frames in {times[-1]-times[0]:.2f}s, "
              f"device ms median/max {median(dt):g}/{dt[worst]}, "
              f"seq step at max {seq[worst]}, skipped {missed}, "
              f"host max {max(gaps):.1f} ms, host at device max {gaps[worst]:.1f} ms, "
              f"epoch changes {epoch}, unready/fault {bad}", flush=True)
        assert min(seq) > 0 and len(dt) > 50 and not bad and not epoch
        self.samples = self.samples[-1:]

    def run(self, compare):
        self.ask("hello", dict(protocol="webrack-control", versions=[1]))
        board = self.ask("manifest/get", {})
        if (board["deviceId"] != "zaagdaw-motion" or board["firmware"] != "S3-R3"
                or LIGHTS not in board.get("extensions", [])):
            raise RuntimeError("Expected ZAAGDAW S3-R3")
        try:
            self.lights(OFF)
            self.ask(LIGHTS, dict(OFF, limit=65, rgb="000000"*64), expect=False)
            self.samples.clear()
            for i in range(5):
                self.ask("telemetry/get", {})
                self.listen_until(monotonic() + 1)
            self.summarize("Continuous, dark")
            start = monotonic()
            peaks = []
            for i in range(125):
                peaks.append(self.lights(pixel(i))[0])
                self.listen_until(start + (i + 1)*.04)
            self.summarize("Continuous, 25 fps")
            assert max(peaks) == 4
            # The status reports the last completed frame. Keep reading USB
            # but withhold new LED data past the separate 350 ms timeout.
            self.listen_until(monotonic() + .50)
            assert self.lights(OFF) == (0, 0)
            print("LED peak 4/255, expired to zero after 500 ms, Wi-Fi off", flush=True)
            if compare:
                self.listen_until(monotonic() + .10)
                sleep(.50)
                self.listen_until(monotonic() + .75)
                self.summarize("Dark, 500 ms read pause")
                self.read_by_line = True
                # Reproduce the old probe's sleeps and per-byte readline().
                for i in range(80):
                    self.lights(pixel(i))
                    sleep(.04)
                self.summarize("Readline, 40 ms sleeps")
                sleep(.50)
                assert self.lights(OFF) == (0, 0)
                self.read_by_line = False
                self.listen_until(monotonic() + .75)
                self.summarize("Readline, 500 ms read pause")
        finally:
            self.read_by_line = False
            self.lights(OFF)
            self.listen_until(monotonic() + .10)
            assert self.lights(OFF) == (0, 0)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", required=True)
    parser.add_argument("--serial", required=True)
    parser.add_argument("--compare", action="store_true",
                        help="Include a deliberate host read stall and the former readline loop")
    args = parser.parse_args()
    if not any(p.device == args.port and p.serial_number == args.serial and p.vid == 0x303a
               and p.pid == 0x4001 for p in comports()):
        raise SystemExit("Serial or board mismatch")
    with Serial(args.port, 115200, timeout=.08, write_timeout=1) as port:
        Probe(port).run(args.compare)
