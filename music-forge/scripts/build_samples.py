#!/usr/bin/env python3
"""Rebuild the bundled sample pack in samples/ from scratch (deterministic, CC0).

Every sample here is synthesized by this script with numpy/scipy: no third-party
recordings, so the pack is license-clean (public domain / CC0-1.0).
Run from the music-forge folder:  python3 scripts/build_samples.py
"""
from __future__ import annotations

import json
import sys
import wave
from pathlib import Path

import numpy as np
from scipy import signal

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "samples"
SR = 44100


def t(n):
    return np.arange(n) / SR


def midi_freq(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def env_exp(n, rate):
    return np.exp(-t(n) * rate)


def fade(x, fin=0.002, fout=0.05):
    x = x.copy()
    a, b = int(fin * SR), int(fout * SR)
    if a > 1:
        x[:a] *= np.linspace(0, 1, a)
    if b > 1 and len(x) > b:
        x[-b:] *= np.linspace(1, 0, b)
    return x


def norm(x, peak=0.9):
    m = np.max(np.abs(x))
    return x * (peak / m) if m > 0 else x


def lp(x, fc, order=2):
    return signal.sosfilt(signal.butter(order, fc, btype="lowpass", fs=SR, output="sos"), x)


def hp(x, fc, order=2):
    return signal.sosfilt(signal.butter(order, fc, btype="highpass", fs=SR, output="sos"), x)


def bp(x, lo, hi, order=2):
    return signal.sosfilt(signal.butter(order, [lo, hi], btype="bandpass", fs=SR, output="sos"), x)


def piano(rng):  # C4
    f = midi_freq(60)
    n = int(3.0 * SR)
    tt = t(n)
    x = np.zeros(n)
    B = 0.0004
    for k in range(1, 24):
        fk = k * f * np.sqrt(1 + B * k * k)
        if fk > SR * 0.45:
            break
        amp = 1.0 / k ** 1.6
        decay = 1.2 + 0.9 * k
        detune = 1.0006 if k <= 3 else 1.0
        x += amp * np.sin(2 * np.pi * fk * tt + rng.uniform(0, 6.28)) * np.exp(-tt * decay)
        x += 0.5 * amp * np.sin(2 * np.pi * fk * detune * tt) * np.exp(-tt * decay * 0.8)
    hammer = lp(rng.uniform(-1, 1, n), 3000) * np.exp(-tt * 120) * 0.3
    return fade(norm(x + hammer), 0.001, 0.2)


def harp(rng):  # C4
    f = midi_freq(60)
    n = int(2.5 * SR)
    tt = t(n)
    x = np.zeros(n)
    for k in range(1, 16):
        if k * f > SR * 0.45:
            break
        x += np.sin(2 * np.pi * k * f * tt) / k ** 1.3 * np.exp(-tt * (1.5 + 1.2 * k))
    return fade(norm(x), 0.001, 0.2)


def strings_pizz(rng):  # C3
    f = midi_freq(48)
    n = int(1.6 * SR)
    period = int(round(SR / f))
    buf = lp(rng.uniform(-1, 1, period), 4000)
    out = np.zeros(n)
    prev = buf
    for i in range(int(np.ceil(n / period))):
        seg = prev[: max(0, min(period, n - i * period))]
        out[i * period:i * period + len(seg)] = seg
        prev = 0.9955 * 0.5 * (prev + np.roll(prev, 1))
    body = bp(out, 150, 2500) * 0.6 + out * 0.6
    return fade(norm(body * env_exp(n, 1.2)), 0.001, 0.1)


def organ(rng):  # C4
    f = midi_freq(60)
    n = int(3.0 * SR)
    tt = t(n)
    x = np.zeros(n)
    for mult, amp in ((0.5, 0.6), (1, 1.0), (2, 0.8), (3, 0.5), (4, 0.35), (6, 0.2), (8, 0.15)):
        x += amp * np.sin(2 * np.pi * f * mult * tt)
    x *= np.minimum(1, tt / 0.02)
    x *= 1 + 0.01 * np.sin(2 * np.pi * 6 * tt)
    return fade(norm(x), 0.005, 0.15)


def choir(rng):  # A3
    f = midi_freq(57)
    n = int(3.0 * SR)
    tt = t(n)
    src = np.zeros(n)
    for det in (0.994, 1.0, 1.006):
        for k in range(1, 40):
            if k * f > 6000:
                break
            src += np.sin(2 * np.pi * k * f * det * tt + rng.uniform(0, 6.28)) / k
    x = np.zeros(n)
    for fc, bw, g in ((700, 130, 1.0), (1150, 150, 0.6), (2600, 200, 0.25), (3300, 250, 0.1)):
        x += g * bp(src, fc - bw, fc + bw)
    x *= np.minimum(1, tt / 0.25)
    x *= 1 + 0.015 * np.sin(2 * np.pi * 5.0 * tt) * np.minimum(1, tt / 0.6)
    return fade(norm(x), 0.01, 0.3)


def flute(rng):  # C5
    f = midi_freq(72)
    n = int(2.5 * SR)
    tt = t(n)
    vib = 1 + 0.006 * np.sin(2 * np.pi * 5.0 * tt) * np.minimum(1, tt / 0.4)
    ph = 2 * np.pi * f * np.cumsum(vib) / SR
    x = np.sin(ph) + 0.25 * np.sin(2 * ph) + 0.08 * np.sin(3 * ph)
    breath = bp(rng.uniform(-1, 1, n), 2000, 7000) * 0.04
    x = (x + breath) * np.minimum(1, tt / 0.06)
    return fade(norm(x), 0.005, 0.15)


def guitar(rng):  # E3
    f = midi_freq(52)
    n = int(2.2 * SR)
    period = int(round(SR / f))
    buf = rng.uniform(-1, 1, period)
    buf = np.convolve(buf, np.ones(4) / 4, mode="same")
    out = np.zeros(n)
    prev = buf
    for i in range(int(np.ceil(n / period))):
        seg = prev[: max(0, min(period, n - i * period))]
        out[i * period:i * period + len(seg)] = seg
        prev = 0.997 * 0.5 * (prev + np.roll(prev, 1))
    body = out + 0.5 * bp(out, 90, 220)
    return fade(norm(body * env_exp(n, 0.8)), 0.001, 0.15)


def kick(rng):
    n = int(0.5 * SR)
    tt = t(n)
    f = 45 + 120 * np.exp(-tt * 30)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * 7)
    x += hp(rng.uniform(-1, 1, n), 2000) * np.exp(-tt * 500) * 0.2
    return fade(norm(np.tanh(1.5 * x)), 0.0005, 0.05)


def snare(rng):
    n = int(0.35 * SR)
    tt = t(n)
    tone = (np.sin(2 * np.pi * 180 * tt) + 0.5 * np.sin(2 * np.pi * 330 * tt)) * np.exp(-tt * 25)
    noise = hp(rng.uniform(-1, 1, n), 1500) * np.exp(-tt * 15)
    return fade(norm(0.5 * tone + 0.6 * noise), 0.0005, 0.05)


def hihat(rng):
    n = int(0.15 * SR)
    tt = t(n)
    metal = sum(np.sign(np.sin(2 * np.pi * fr * tt)) for fr in (3200, 4150, 5400, 6700, 7300, 8800))
    x = hp(0.5 * rng.uniform(-1, 1, n) + 0.1 * metal, 7000, 4) * np.exp(-tt * 40)
    return fade(norm(x), 0.0005, 0.02)


def crash(rng):
    n = int(2.5 * SR)
    tt = t(n)
    metal = sum(np.sign(np.sin(2 * np.pi * fr * tt + rng.uniform(0, 6))) for fr in (2900, 3700, 4500, 5800, 6600, 8100))
    x = hp(0.6 * rng.uniform(-1, 1, n) + 0.08 * metal, 4000, 2) * np.exp(-tt * 1.8)
    return fade(norm(x), 0.001, 0.3)


PACK = {
    "piano": (piano, "C4", "melodic"),
    "harp": (harp, "C4", "melodic"),
    "strings_pizz": (strings_pizz, "C3", "melodic"),
    "organ": (organ, "C4", "melodic"),
    "choir": (choir, "A3", "melodic"),
    "flute": (flute, "C5", "melodic"),
    "guitar": (guitar, "E3", "melodic"),
    "kick": (kick, "C2", "drum"),
    "snare": (snare, "D2", "drum"),
    "hihat": (hihat, "F#2", "drum"),
    "crash": (crash, "C#3", "drum"),
}


def write(path, x):
    pcm = np.clip(np.round(x * 32767), -32768, 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def main():
    OUT.mkdir(exist_ok=True)
    manifest = {}
    for i, (name, (fn, root, kind)) in enumerate(PACK.items()):
        rng = np.random.default_rng(1000 + i)
        x = fn(rng)
        write(OUT / (name + ".wav"), x)
        manifest[name] = {"file": name + ".wav", "root": root, "type": kind, "license": "CC0-1.0",
                          "origin": "synthesized by scripts/build_samples.py (no third-party audio)"}
        print("wrote samples/%s.wav  %.2fs  root %s" % (name, len(x) / SR, root))
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    (OUT / "LICENSE.md").write_text(
        "# Sample pack license\n\n"
        "All WAV files in this folder were generated procedurally by scripts/build_samples.py\n"
        "using numpy/scipy synthesis. They contain no third-party recordings and are released\n"
        "into the public domain under CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/).\n\n"
        "If you add external samples, record their source and license in manifest.json.\n")


if __name__ == "__main__":
    sys.exit(main())
