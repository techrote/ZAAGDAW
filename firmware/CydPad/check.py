"""Exercise the CYD-R2/R3 visual return on one selected USB port. Requires pyserial."""

import argparse
import json
import statistics
import time
from contextlib import suppress

import serial


FEEDBACK = "zaagdaw/feedback"
SCENES = "zaagdaw/scenes"
PERIOD = 1 / 14
DEMOS = [(1, 16), (7, 22), (12, 31), (13, 26), (19, 10), (23, 34), (29, 5), (36, 24)]


class SceneTrial:
    """Stage in empty RAM, then recall by index during beat and touch traffic."""

    def __init__(self, ask):
        self.ask = ask
        self.loaded = self.selected = 0
        self.uptime = None
        self.elapsed_ms = 0

    def command(self, slot, active, mask, **options):
        reply = self.ask(SCENES, dict(slot=slot, **options))
        for key, expected in dict(slot=slot, active=active, mask=mask).items():
            if type(reply.get(key)) is not int or reply[key] != expected:
                raise ValueError(f"Slot {slot} expected {key}={expected}, received {reply!r}")
        uptime = reply.get("uptime")
        if type(uptime) is not int or not 0 <= uptime <= 0xffffffff:
            raise ValueError("Expected board uptime in milliseconds")
        if self.uptime is not None:
            delta = (uptime - self.uptime) & 0xffffffff  # unsigned millis() rollover
            if delta >= 0x80000000:
                raise ValueError("Board uptime moved backwards during scene changes")
            self.elapsed_ms += delta
        self.uptime = uptime

    def stage(self):
        # A full overwrite would erase existing slots without a readback command.
        # Start on a fresh bank and never write the editor's audition slot 9.
        self.command(0, 0, 0)
        colors = ["#a0ffff", "#16c9da", "#05081a", "#da2c81", "#ffc6ed"]
        for i, (a, b) in enumerate(DEMOS):
            self.loaded = i + 1  # Include a possibly lost ACK in cleanup.
            self.command(
                self.loaded, 0, (1 << self.loaded) - 1,
                play=False, mix=18 + 9 * i, colors=colors if i % 2 == 0 else colors[::-1],
                a=[a, i % 3, 60 + 14 * i, 48 + i * 6, i * 13],
                b=[b, (i + 1) % 3, 170 - 12 * i, 98 - i * 5, 100 - i * 11],
            )
        print("Eight dual-layer RAM scenes staged. Recalling them without a restart.", flush=True)

    def select(self, slot):
        if slot != self.selected:
            self.command(slot, slot, 255)
            self.selected = slot
            print(f"Slot {slot} active, board uptime {self.uptime} ms", flush=True)

    def clear(self):
        if self.loaded:
            # Continue cleaning up after individual failures. Never clear a slot
            # that was occupied before the trial.
            failures = []
            try:
                self.command(0, 0, (1 << self.loaded) - 1)
            except (OSError, ValueError) as exc:
                failures.append(str(exc))
            for slot in range(self.loaded, 0, -1):
                try:
                    self.command(slot, 0, (1 << (slot - 1)) - 1, clear=True)
                except (OSError, ValueError) as exc:
                    failures.append(str(exc))
            if failures:
                raise ValueError("Slot cleanup was not confirmed. " + failures[0])
            print(f"Returned to slot 0 and cleared trial slots. Uptime advanced {self.elapsed_ms} ms.")


def check_point(data):
    if not isinstance(data, dict) or type(data.get("down")) is not bool or not all(
        type(data.get(axis)) in (float, int) and 0 <= data[axis] <= 1 for axis in ("x", "y")
    ):
        raise ValueError("Invalid XY telemetry")
    return data["down"]


def verify(port, seconds, cycle, turn=False, bank=False):
    request_id = 0
    downs = releases = 0
    held = False
    ranges = {"x": [1, 0], "y": [1, 0]}

    def ask(op, payload=None):
        nonlocal request_id, downs, releases, held
        request_id += 1
        request = dict(version=1, id=request_id, type=op, payload=payload or {})
        port.write((json.dumps(request, separators=(",", ":")) + "\n").encode("ascii"))
        deadline = time.monotonic() + 2
        while time.monotonic() < deadline:
            line = port.read_until(b"\n", 4096)
            if not line.endswith(b"\n"):
                continue
            try:
                msg = json.loads(line)
            except (ValueError, UnicodeError):
                continue  # Boot output or an input-only ZXY packet.
            if not isinstance(msg, dict) or msg.get("version") != 1:
                continue
            data = msg.get("payload")
            if msg.get("id") == 0 and msg.get("type") == "telemetry" and msg.get("ok") is True:
                held = check_point(data)
                downs += int(held)
                releases += int(not held)
                if held:
                    for key, limits in ranges.items():
                        limits[0] = min(limits[0], data[key])
                        limits[1] = max(limits[1], data[key])
            if msg.get("id") == request_id:
                if msg.get("ok") is not True or not isinstance(data, dict):
                    raise ValueError(f"Rejected or invalid {op} response")
                return data
        raise TimeoutError(f"{op} timed out. Check the port, firmware and calibration.")

    for attempt in range(2):
        try:
            hello = ask("hello", {"protocol": "webrack-control", "versions": [1]})
            break
        except TimeoutError:
            if attempt:
                raise
    if hello.get("protocol") != "webrack-control" or hello.get("version") != 1:
        raise ValueError("Expected WebRACK control v1")
    manifest = ask("manifest/get")
    extensions = manifest.get("extensions")
    if not (
        manifest.get("deviceId") == "zaagdaw-xy"
        and manifest.get("firmware") in ("CYD-R2", "CYD-R3")
        and isinstance(extensions, list)
        and FEEDBACK in extensions
    ):
        raise ValueError("Expected a ZAAGDAW CYD-R2 or R3 with visual feedback")

    if bank and (manifest["firmware"] != "CYD-R3" or SCENES not in extensions):
        raise ValueError("The bank test requires CYD-R3 with RAM scenes")
    if turn and "zaagdaw/appearance" not in extensions:
        raise ValueError("The installed firmware lacks the appearance extension")

    print(f"{manifest['firmware']} identified. Sending a synthetic 210 BPM pulse. Swipe and lift to test touch.", flush=True)
    trial = SceneTrial(ask) if bank else None
    labels = {"x": "Tilt", "y": "Grain"}
    stats = []
    orientation = None
    previous = None
    try:
        if ask("zaagdaw/axes", labels) != labels:
            raise ValueError("Axis labels did not match")
        check_point(ask("telemetry/get"))
        if trial:
            trial.stage()
        start = due = time.monotonic()
        while due < start + seconds:
            time.sleep(max(0, due - time.monotonic()))
            now = time.monotonic()
            elapsed = now - start
            if elapsed >= seconds:
                break
            if trial:
                trial.select(min(trial.selected + 1, 1 + int(8 * elapsed / seconds)))
            if turn:
                rotation = int(4 * elapsed / seconds)
                if rotation != orientation:
                    orientation = rotation
                    print(f"At {elapsed:.2f}s selecting orientation {rotation * 90} degrees", flush=True)
                    colors = ["#fff0b0", "#ec7521", "#160607", "#ce1849", "#ffb48a"] if rotation % 2 else []
                    reply = ask("zaagdaw/appearance", dict(rotation=rotation, invert=False, colors=colors))
                    if reply.get("applied") is not True:
                        raise ValueError("Appearance request failed")
            fx = 1 + int(3 * elapsed / seconds) if cycle else 0
            if fx != previous:
                print(f"At {elapsed:.2f}s selecting FX {fx}", flush=True)
                previous = fx
            phase = round(elapsed * 210 / 60 * 256) % 256
            level = round(255 * (1 - phase / 256) ** 3)
            result = ask(FEEDBACK, dict(phase=phase, level=level, flags=1, fx=fx))
            if not all(type(result.get(k)) is int and result[k] >= 0 for k in ("fps", "samples")):
                raise ValueError("Expected CYD frame and touch poll counters")
            stats.append((result["fps"], result["samples"], fx, elapsed))
            due += PERIOD
            if due < time.monotonic():
                due = time.monotonic() + PERIOD  # Never burst to make up late requests.
        final_down = check_point(ask("telemetry/get"))
        if trial:
            if trial.selected != 8:
                raise ValueError("The trial ended before slot 8, increase --seconds")
            if not trial.elapsed_ms:
                raise ValueError("Board uptime failed to advance")
    finally:
        with suppress(OSError, ValueError):
            ask(FEEDBACK, dict(phase=0, level=0, flags=0, fx=0))
            if turn:
                ask("zaagdaw/appearance", dict(rotation=0, invert=False, colors=[]))
            ask("zaagdaw/axes", {"x": "X", "y": "Y"})
        if trial:
            trial.clear()

    if not stats:
        raise ValueError("No feedback acknowledgements")
    print(f"Received {len(stats)} visual acknowledgements in {seconds:g}s")
    # Counters become valid on the next 1 s sample after the LCD's first full second.
    # Count zeros after that interval so a stalled LCD remains visible.
    stable = [row for row in stats if row[3] >= 2.2] or stats
    for key, values in zip(("Display FPS", "Touch polls/s"), zip(*stable)):
        print(key, "min/median/max", min(values), statistics.median(values), max(values))
    print(f"Observed {downs} down samples and {releases} releases in unsolicited telemetry.")
    if downs:
        for key, (lo, hi) in ranges.items():
            print(f"{key.upper()} covered {lo:.1%} to {hi:.1%}")
    if final_down:
        print("Contact still held at end. Lift during the run to check release.")
    elif held:
        raise ValueError("Contact ended without a release event")
    elif not downs:
        print("No press observed. Touch response remains untested.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", required=True, help="Port of the calibrated CYD-R2 or R3")
    parser.add_argument("--seconds", type=float, default=9, help="Test length, 1 to 600 seconds")
    parser.add_argument("--cycle", action="store_true", help="Show each of the three effects in turn")
    parser.add_argument("--turn", action="store_true", help="Rotate in four steps and use Ember in portrait, then reset the display")
    parser.add_argument("--bank", action="store_true", help="Require an empty R3 bank, stage eight A+B scenes, recall each and clear")
    args = parser.parse_args()
    if not 1 <= args.seconds <= 600:
        parser.error("Choose between 1 and 600 seconds.")
    try:
        with serial.Serial(args.port, 115200, timeout=0.1, write_timeout=1) as stream:
            verify(stream, args.seconds, args.cycle, args.turn, args.bank)
    except (OSError, ValueError) as error:
        raise SystemExit(str(error))
