"""Read one explicitly selected ZAAGDAW S3 Motion port. Requires pyserial."""
import argparse
import json
import statistics
import time

import serial
from serial.tools.list_ports import comports


def verify(port, duration, command):
    request_id = 0

    def read():
        line = port.read_until(b"\n", 4096)
        if not line.endswith(b"\n"):
            return {}
        try:
            msg = json.loads(line)
        except (ValueError, UnicodeError):
            return {}
        return msg if isinstance(msg, dict) and msg.get("version") == 1 else {}

    def ask(op, payload=None):
        nonlocal request_id
        request_id += 1
        body = {"version": 1, "id": request_id, "type": op, "payload": payload or {}}
        port.write((json.dumps(body) + "\n").encode("ascii"))
        deadline = time.monotonic() + 2.5
        while time.monotonic() < deadline:
            msg = read()
            if msg.get("id") == request_id:
                if msg.get("ok") is not True:
                    raise SystemExit(f"Rejected {op}")
                return msg["payload"]
        raise SystemExit(f"Timed out waiting for {op}")

    if ask("hello", {"protocol": "webrack-control", "versions": [1]}) != {
        "protocol": "webrack-control", "version": 1
    }:
        raise SystemExit("Expected WebRACK control v1.")
    manifest = ask("manifest/get")
    if manifest.get("deviceId") != "zaagdaw-motion":
        raise SystemExit("Expected a ZAAGDAW S3 Motion controller.")
    outputs = {p["id"]: p["channels"] for p in manifest["ports"] if p["direction"] == "output"}
    if outputs.get("tilt") != 2 or outputs.get("touch") != 2:
        raise SystemExit("Missing tilt or touch group pair.")
    print(manifest["name"], manifest["firmware"], outputs, flush=True)
    initial = ask("telemetry/get")
    print("Initial", initial, flush=True)
    if command:
        ask("zaagdaw/" + command)

    start = time.monotonic()
    ping = start + 1
    frames = []
    status = None
    while time.monotonic() - start < duration:
        if time.monotonic() >= ping:
            ask("telemetry/get")
            ping = time.monotonic() + 1
        msg = read()
        if msg.get("id") != 0 or msg.get("type") != "telemetry" or not msg.get("ok"):
            continue
        f = msg["payload"]
        frames.append(f)
        context = {k: f[k] for k in ("ready", "epoch", "fault", "left", "right")}
        if status != context:
            print(f["ms"], context, "cal", f["cal"], "touch", f["tl"], f["tr"], flush=True)
            status = context

    if len(frames) < 2:
        raise SystemExit("No steady motion stream.")
    dt = [(b["ms"] - a["ms"]) % (1 << 32) for a, b in zip(frames, frames[1:])]
    print(len(frames), "frames, median", statistics.median(dt), "ms, max", max(dt), "ms")
    valid = [f for f in frames if f["ready"]]
    if not valid or not frames[-1]["ready"] or frames[-1]["fault"]:
        raise SystemExit("Controller not ready. Inspect fault and calibration.")
    if command and valid[-1]["epoch"] == initial["epoch"]:
        raise SystemExit("Calibration epoch did not change.")
    for k in ("pitch", "roll", "gx", "gy", "gz", "accel", "tl", "tr"):
        print(k, min(f[k] for f in valid), "to", max(f[k] for f in valid))
    print("Touch states", sorted(set((f["left"], f["right"]) for f in valid)))
    print("Final", frames[-1])


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--port", required=True)
    args.add_argument("--seconds", type=float, default=6)
    args.add_argument("--serial", help="Require an exact USB serial number before opening.")
    options = args.add_mutually_exclusive_group()
    for name in ("recover", "recenter"):
        options.add_argument("--" + name, dest="command", action="store_const", const=name)
    cfg = args.parse_args()
    if cfg.serial and not any(p.device == cfg.port and p.serial_number == cfg.serial for p in comports()):
        args.error("The selected port does not match the requested board.")
    if not 1 <= cfg.seconds <= 600:
        args.error("Choose between 1 and 600 seconds.")
    with serial.Serial(cfg.port, 115200, timeout=0.2, write_timeout=1) as stream:
        verify(stream, cfg.seconds, cfg.command)
