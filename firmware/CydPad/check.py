"""Exercise the CYD-R2 visual return on one selected USB port. Requires pyserial."""

import argparse
import json
import statistics
import time
from contextlib import suppress

import serial


FEEDBACK = "zaagdaw/feedback"
PERIOD = 1 / 14


def check_point(data):
    if not isinstance(data, dict) or type(data.get("down")) is not bool or not all(
        type(data.get(axis)) in (float, int) and 0 <= data[axis] <= 1 for axis in ("x", "y")
    ):
        raise ValueError("Invalid XY telemetry")
    return data["down"]


def verify(port, seconds, cycle, turn=False):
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
        and manifest.get("firmware") == "CYD-R2"
        and isinstance(extensions, list)
        and FEEDBACK in extensions
    ):
        raise ValueError("Expected a ZAAGDAW CYD-R2 with visual feedback")

    if turn and "zaagdaw/appearance" not in extensions:
        raise ValueError("The installed firmware lacks the appearance extension")

    print("CYD-R2 identified. Sending a synthetic 210 BPM pulse. Swipe and lift to test touch.", flush=True)
    labels = {"x": "Tilt", "y": "Grain"}
    stats = []
    orientation = None
    previous = None
    try:
        if ask("zaagdaw/axes", labels) != labels:
            raise ValueError("Axis labels did not match")
        check_point(ask("telemetry/get"))
        start = due = time.monotonic()
        while due < start + seconds:
            time.sleep(max(0, due - time.monotonic()))
            now = time.monotonic()
            elapsed = now - start
            if elapsed >= seconds:
                break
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
                raise ValueError("Expected CYD-R2 frame and touch poll counters")
            stats.append((result["fps"], result["samples"], fx, elapsed))
            due += PERIOD
            if due < time.monotonic():
                due = time.monotonic() + PERIOD  # Never burst to make up late requests.
        final_down = check_point(ask("telemetry/get"))
    finally:
        with suppress(OSError, ValueError):
            ask(FEEDBACK, dict(phase=0, level=0, flags=0, fx=0))
            if turn:
                ask("zaagdaw/appearance", dict(rotation=0, invert=False, colors=[]))
            ask("zaagdaw/axes", {"x": "X", "y": "Y"})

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
    parser.add_argument("--port", required=True, help="Port of the calibrated CYD-R2")
    parser.add_argument("--seconds", type=float, default=9, help="Test length, 1 to 600 seconds")
    parser.add_argument("--cycle", action="store_true", help="Show each of the three effects in turn")
    parser.add_argument("--turn", action="store_true", help="Rotate in four steps and use Ember in portrait, then reset the display")
    args = parser.parse_args()
    if not 1 <= args.seconds <= 600:
        parser.error("Choose between 1 and 600 seconds.")
    try:
        with serial.Serial(args.port, 115200, timeout=0.1, write_timeout=1) as stream:
            verify(stream, args.seconds, args.cycle, args.turn)
    except (OSError, ValueError) as error:
        raise SystemExit(str(error))
