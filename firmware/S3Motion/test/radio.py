"""Exercise S3-R3 over loopback, or explicitly listen on an authorized LAN."""

import argparse
from ipaddress import IPv4Address
import os
from pathlib import Path
import shutil
import socket
import struct
import subprocess
import tempfile
import time

HERE = Path(__file__).resolve().parent
# Compare to WLED's audioSyncPacket, including the two padding regions.
# The sync marker is six bytes including its trailing NUL.
V2 = struct.Struct("<6s2xffBB16s2xff")


def decode(packet):
    if len(packet) != 44 or packet[6:8] != bytes(2) or packet[34:36] != bytes(2):
        raise ValueError("Unexpected S3-R3 packet size or padding")
    marker, raw, smooth, peak, reserved, bands, mag, hz = V2.unpack(packet)
    if marker != b"00002\0" or reserved != 0:
        raise ValueError("Unexpected Audio Sync v2 header or reserved field")
    if not (0 <= raw <= 255 and 0 <= smooth <= 255 and peak <= 1 and max(bands) <= 254
            and 0 <= mag <= 65535 and 1 <= hz <= 11025):
        raise ValueError("Invalid S3-R3 audio fields")
    return raw, smooth, peak, bands, mag, hz


def listen(interface, source, port, seconds):
    group = IPv4Address("239.0.0.1")
    counts = peaks = active = 0
    maxima = [0] * 16
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sink:
        sink.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sink.bind((str(interface) if os.name == "nt" else str(group), port))
        sink.setsockopt(socket.IPPROTO_IP, socket.IP_ADD_MEMBERSHIP, group.packed + interface.packed)
        end = time.monotonic() + seconds
        while (remaining := end - time.monotonic()) > 0:
            sink.settimeout(remaining)
            try:
                packet, origin = sink.recvfrom(1024)
            except TimeoutError:
                break
            if origin[0] != str(source):
                continue
            _, _, peak, bands, _, _ = decode(packet)
            maxima = list(map(max, maxima, bands))
            counts += 1
            peaks += peak
            active += int(any(bands))
    if not counts:
        raise SystemExit("No S3 packets on this interface from the selected sender")
    print(f"Received {counts} v2 packets in {seconds} s, {active} with nonzero bands, {peaks} peaks")
    print("Band maxima low to high", *maxima)


def compile_test(directory, source):
    output = directory / (source + (".exe" if os.name == "nt" else ""))
    code = HERE / (source + ".c")
    if os.name == "nt" and shutil.which("cl"):
        command = ["cl", "/nologo", "/std:c11", "/O2", "/W4", "/I.", str(code), "/Fe:" + str(output)]
    else:
        command = [os.environ.get("CC", "cc"), "-std=gnu11", "-Wall", "-Wextra", "-O2",
                   "-I.", str(code), "-o", str(output)]
        if os.name == "nt":
            command.append("-lws2_32")
    subprocess.run(command, check=True, cwd=directory)
    return output


def run():
    if not __debug__:
        raise RuntimeError("Run without -O to enable the protocol assertions")
    with tempfile.TemporaryDirectory() as temp, socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sink:
        directory = Path(temp)
        # The test supplies IDF function doubles in radio_host.c. Only provide
        # placeholders for expected headers so new dependencies fail loudly.
        headers = ["esp_event.h", "esp_log.h", "esp_netif.h", "esp_timer.h", "esp_wifi.h",
                   "esp_wifi_default.h", "freertos/FreeRTOS.h", "freertos/task.h", "lwip/sockets.h"]
        if os.name == "nt":
            headers.append("unistd.h")
        for header in headers:
            file = directory / header
            file.parent.mkdir(exist_ok=True)
            file.touch()
        subprocess.run([compile_test(directory, "wled")], check=True, timeout=10)
        host = compile_test(directory, "radio_host")
        sink.bind(("127.0.0.1", 0))
        sink.settimeout(1)
        subprocess.run([host, str(sink.getsockname()[1])], check=True, timeout=10)
        for level, beat in [(93, 1), (42, 0), (51, 0)]:
            packet, origin = sink.recvfrom(1024)
            assert origin[0] == "127.0.0.1"
            raw, smooth, peak, bands, mag, hz = decode(packet)
            assert (raw, smooth, peak, mag, hz) == (level, 64, beat, 12.5, 440)
            assert bands == bytes(min(i * 17, 254) for i in range(16))
        sink.settimeout(0.1)
        try:
            sink.recvfrom(1024)
        except TimeoutError:
            pass
        else:
            raise AssertionError("Unexpected extra datagram after stop or expiry")
        print("UDP loopback decoded three WLED Audio Sync v2 datagrams with all 16 bands")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--listen-on", type=IPv4Address, help="PC interface address for multicast")
    parser.add_argument("--source", type=IPv4Address, help="Expected S3 sender address")
    parser.add_argument("--port", type=int, default=11988)
    parser.add_argument("--seconds", type=int, default=10)
    args = parser.parse_args()
    if args.listen_on is None and args.source is None:
        run()
    else:
        for ip in (args.listen_on, args.source):
            if ip is None or ip.is_unspecified or ip.is_multicast or ip.is_reserved:
                parser.error("Supply unicast IPv4 addresses for both --listen-on and --source")
        if not (1 <= args.port <= 65535 and 1 <= args.seconds <= 300):
            parser.error("Use port 1–65535 and duration 1–300 seconds")
        listen(args.listen_on, args.source, args.port, args.seconds)
