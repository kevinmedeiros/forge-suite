"""Built-in procedural instrument presets (pure numpy, deterministic).

Every preset renders one voice: a gate of `dur` seconds followed by a release
tail. Output is mono float64, roughly within [-1, 1] before track volume.
"""
from __future__ import annotations

import numpy as np
from scipy import signal

from .theory import MusicError, midi_to_freq

SYNTH_PRESETS = [
    "pad", "pluck", "bass", "lead", "bell", "strings",
    "chip_square", "chip_triangle", "kick", "snare", "hihat", "tom", "clap",
]
DRUM_PRESETS = {"kick", "snare", "hihat", "tom", "clap"}

# Default ADSR (seconds, sustain level) per preset. Track "envelope" overrides.
DEFAULT_ENVELOPES = {
    "pad": {"attack": 0.35, "decay": 0.4, "sustain": 0.8, "release": 0.9},
    "pluck": {"attack": 0.002, "decay": 0.35, "sustain": 0.0, "release": 0.12},
    "bass": {"attack": 0.005, "decay": 0.18, "sustain": 0.65, "release": 0.08},
    "lead": {"attack": 0.01, "decay": 0.12, "sustain": 0.75, "release": 0.12},
    "bell": {"attack": 0.002, "decay": 1.2, "sustain": 0.0, "release": 0.6},
    "strings": {"attack": 0.18, "decay": 0.3, "sustain": 0.85, "release": 0.45},
    "chip_square": {"attack": 0.002, "decay": 0.05, "sustain": 0.8, "release": 0.03},
    "chip_triangle": {"attack": 0.002, "decay": 0.05, "sustain": 0.9, "release": 0.03},
}


def adsr(n_gate: int, env: dict, sr: int) -> np.ndarray:
    """ADSR envelope: gate part of n_gate samples + release tail."""
    a = max(0.0, float(env.get("attack", 0.005)))
    d = max(0.0, float(env.get("decay", 0.1)))
    s = float(np.clip(env.get("sustain", 0.8), 0.0, 1.0))
    r = max(0.003, float(env.get("release", 0.05)))  # >=3 ms: never a hard cut
    na, nd, nr = int(a * sr), int(d * sr), int(r * sr)
    gate = np.empty(n_gate)
    i = 0
    if na > 0:
        k = min(na, n_gate)
        gate[:k] = np.linspace(0.0, 1.0, na, endpoint=False)[:k]
        i = k
    if i < n_gate and nd > 0:
        k = min(nd, n_gate - i)
        curve = 1.0 - (1.0 - s) * np.linspace(0.0, 1.0, nd, endpoint=False)[:k]
        gate[i:i + k] = curve
        i += k
    if i < n_gate:
        gate[i:] = s
    level_end = gate[-1] if n_gate > 0 else 0.0
    rel = level_end * np.linspace(1.0, 0.0, nr + 1)[1:] ** 1.5
    return np.concatenate([gate, rel])


def _t(n: int, sr: int) -> np.ndarray:
    return np.arange(n) / sr


def _harmonic_numbers(freq: float, sr: int, limit: int) -> np.ndarray:
    """1, 2, 3... up to `limit`, without the harmonics close to or above Nyquist, which would alias."""
    k = np.arange(1, limit + 1)
    return k[k * freq < sr * 0.45]


_BLOCK = 8192  # samples processed at a time, so that the work arrays stay in the CPU cache


def _sum_harmonics(phase: np.ndarray, amps: np.ndarray, wave=np.sin) -> np.ndarray:
    """Sum of amps[k - 1] * wave(k * phase) for k = 1, 2, 3..., where wave is np.sin or np.cos.

    Clenshaw's recurrence gives the exact sum, up to rounding, with one sine and one cosine per
    sample instead of one per harmonic.
    """
    out = np.empty(len(phase))
    for start in range(0, len(phase), _BLOCK):
        ph = phase[start:start + _BLOCK]
        cos = np.cos(ph)
        two_cos = 2.0 * cos
        b1, b2, work = np.zeros(len(ph)), np.zeros(len(ph)), np.empty(len(ph))
        for amp in amps[::-1]:
            # b1, b2 = amp + 2 * cos * b1 - b2, b1
            np.multiply(two_cos, b1, out=work)
            work -= b2
            work += amp
            b1, b2, work = work, b1, b2
        out[start:start + _BLOCK] = b1 * np.sin(ph) if wave is np.sin else b1 * cos - b2
    return out


def _saw_bl(freq: float, n: int, sr: int, phase: float = 0.0) -> np.ndarray:
    """Band-limited saw via additive synthesis."""
    k = _harmonic_numbers(freq, sr, 79)
    return _sum_harmonics(2 * np.pi * freq * _t(n, sr) + phase, 1 / k) * (2 / np.pi)


def _square_bl(freq: float, n: int, sr: int, duty: float = 0.5, phase: float = 0.0) -> np.ndarray:
    k = _harmonic_numbers(freq, sr, 119)
    amps = 2 / (k * np.pi) * np.sin(np.pi * k * duty)  # Fourier series of a pulse with given duty
    return _sum_harmonics(2 * np.pi * freq * _t(n, sr) + phase, amps, np.cos) * 1.6


def _triangle_bl(freq: float, n: int, sr: int) -> np.ndarray:
    k = _harmonic_numbers(freq, sr, 59)
    amps = np.array([0, 1, 0, -1])[k % 4] / k ** 2  # odd harmonics only, with alternating sign
    return _sum_harmonics(2 * np.pi * freq * _t(n, sr), amps) * (8 / np.pi ** 2)


def _lowpass(x: np.ndarray, cutoff: float, sr: int, order: int = 2) -> np.ndarray:
    cutoff = float(np.clip(cutoff, 20.0, sr * 0.45))
    sos = signal.butter(order, cutoff, btype="lowpass", fs=sr, output="sos")
    return signal.sosfilt(sos, x)


def render_synth(preset: str, midi: float, dur: float, velocity: float, sr: int,
                 env: dict | None, rng: np.random.Generator) -> np.ndarray:
    if preset not in SYNTH_PRESETS:
        raise MusicError(f"unknown synth preset 'synth:{preset}'. Available: "
                         + ", ".join("synth:" + p for p in SYNTH_PRESETS))
    e = dict(DEFAULT_ENVELOPES.get(preset, {"attack": 0.001, "decay": 0.05, "sustain": 1.0, "release": 0.02}))
    if env:
        e.update({k: v for k, v in env.items() if k in ("attack", "decay", "sustain", "release")})
    n_gate = max(1, int(round(dur * sr)))
    f = midi_to_freq(midi)
    vel = float(np.clip(velocity, 0.0, 1.5))

    if preset in DRUM_PRESETS:
        return _drum(preset, midi, sr, rng) * vel

    amp = adsr(n_gate, e, sr)
    n = len(amp)
    t = _t(n, sr)

    if preset == "pad":
        x = (_saw_bl(f, n, sr) + _saw_bl(f * 1.006, n, sr, 1.3) + _saw_bl(f * 0.994, n, sr, 2.1)
             + 0.5 * np.sin(2 * np.pi * f * 0.5 * t))
        x = _lowpass(x, 900 + 1800 * vel, sr)
        x *= 0.32
    elif preset == "strings":
        x = np.zeros(n)
        for det, ph in ((0.992, 0.0), (1.0, 1.0), (1.008, 2.0), (1.004, 3.0)):
            vib = 1.0 + 0.004 * np.sin(2 * np.pi * 5.2 * t + ph) * np.clip(t / 0.4, 0, 1)
            x += _saw_bl(f * det, n, sr, ph) * vib
        x = _lowpass(x, 2200 + 1500 * vel, sr)
        x *= 0.28
    elif preset == "pluck":
        # Karplus-Strong
        period = max(2, int(round(sr / f)))
        buf = rng.uniform(-1, 1, period)
        buf = np.convolve(buf, [0.5, 0.5], mode="same")
        reps = int(np.ceil(n / period))
        out = np.empty(reps * period)
        damp = 0.996
        prev = buf.copy()
        for i in range(reps):
            out[i * period:(i + 1) * period] = prev
            prev = damp * 0.5 * (prev + np.roll(prev, 1))
        x = out[:n] * 0.9
    elif preset == "bass":
        x = 0.7 * np.sin(2 * np.pi * f * t) + 0.35 * _saw_bl(f, n, sr) + 0.2 * _square_bl(f, n, sr)
        x = _lowpass(x, 400 + 1400 * vel, sr)
        x *= 0.8
    elif preset == "lead":
        vib = 0.006 * np.sin(2 * np.pi * 5.5 * t) * np.clip((t - 0.15) / 0.2, 0, 1)
        ph = 2 * np.pi * f * np.cumsum(1.0 + vib) / sr
        x = _sum_harmonics(ph, 1 / _harmonic_numbers(f, sr, 39))
        x = _square_bl(f, n, sr, duty=0.3) * 0.5 + x * 0.4
        x = _lowpass(x, 3500 + 2500 * vel, sr)
        x *= 0.6
    elif preset == "bell":
        mod_ratio, index = 3.5, 3.0 * vel
        mod_env = np.exp(-t * 3.0)
        mod = np.sin(2 * np.pi * f * mod_ratio * t) * index * mod_env
        x = np.sin(2 * np.pi * f * t + mod) + 0.25 * np.sin(2 * np.pi * f * 2.0 * t) * np.exp(-t * 6)
        x *= 0.6
    elif preset == "chip_square":
        x = _square_bl(f, n, sr, duty=0.5) * 0.45
    elif preset == "chip_triangle":
        x = _triangle_bl(f, n, sr) * 0.8
    else:  # pragma: no cover
        raise MusicError(preset)
    return x * amp * vel


def _drum(preset: str, midi: float, sr: int, rng: np.random.Generator) -> np.ndarray:
    # Drums can be tuned: offset relative to a reference note (kick C2=36, tom C3=48).
    if preset == "kick":
        n = int(0.45 * sr)
        t = _t(n, sr)
        tune = 2 ** ((midi - 36) / 12.0)
        f = (48 + 110 * np.exp(-t * 28)) * tune
        ph = 2 * np.pi * np.cumsum(f) / sr
        body = np.sin(ph) * np.exp(-t * 7.5)
        click = rng.uniform(-1, 1, n) * np.exp(-t * 400) * 0.25
        return np.tanh(1.6 * (body + click)) * 0.9
    if preset == "snare":
        n = int(0.32 * sr)
        t = _t(n, sr)
        tune = 2 ** ((midi - 38) / 12.0)
        tone = (np.sin(2 * np.pi * 185 * tune * t) + 0.6 * np.sin(2 * np.pi * 330 * tune * t)) * np.exp(-t * 22)
        noise = rng.uniform(-1, 1, n)
        noise = signal.sosfilt(signal.butter(2, 1400, btype="highpass", fs=sr, output="sos"), noise)
        noise *= np.exp(-t * 16)
        return (0.45 * tone + 0.55 * noise) * 0.9
    if preset == "hihat":
        n = int(0.12 * sr)
        t = _t(n, sr)
        noise = rng.uniform(-1, 1, n)
        # metallic: sum of square-ish partials
        metal = sum(np.sign(np.sin(2 * np.pi * fr * t)) for fr in (3150, 4200, 5300, 6800, 7900, 9100))
        x = 0.5 * noise + 0.12 * metal
        x = signal.sosfilt(signal.butter(4, 6500, btype="highpass", fs=sr, output="sos"), x)
        return x * np.exp(-t * 45) * 0.7
    if preset == "tom":
        n = int(0.5 * sr)
        t = _t(n, sr)
        base = midi_to_freq(midi)
        f = base * (1.0 + 0.6 * np.exp(-t * 18))
        ph = 2 * np.pi * np.cumsum(f) / sr
        return np.sin(ph) * np.exp(-t * 6.5) * 0.9
    if preset == "clap":
        n = int(0.35 * sr)
        t = _t(n, sr)
        noise = rng.uniform(-1, 1, n)
        sos = signal.butter(2, [900, 3800], btype="bandpass", fs=sr, output="sos")
        noise = signal.sosfilt(sos, noise)
        env = np.zeros(n)
        for off in (0.0, 0.011, 0.022):
            i = int(off * sr)
            env[i:] += np.exp(-_t(n - i, sr) * 90)
        i = int(0.03 * sr)
        env[i:] += 0.9 * np.exp(-_t(n - i, sr) * 14)
        return noise * env * 0.6
    raise MusicError(preset)  # pragma: no cover
