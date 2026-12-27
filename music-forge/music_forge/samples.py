"""Sample loading and pitch shifting for bundled / user WAV samples."""
from __future__ import annotations

import json
import wave
from functools import lru_cache
from pathlib import Path

import numpy as np
from scipy import signal

from .theory import MusicError, note_to_midi

PACKAGE_ROOT = Path(__file__).resolve().parent.parent
BUNDLED_SAMPLES_DIR = PACKAGE_ROOT / "samples"


def read_wav(path: Path) -> tuple[np.ndarray, int]:
    """Read PCM WAV (8/16/24/32-bit) or float WAV -> mono float64 in [-1, 1]."""
    try:
        with wave.open(str(path), "rb") as w:
            ch, width, sr, n = w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes()
            raw = w.readframes(n)
    except wave.Error:
        return _read_float_wav(path)
    if width == 1:
        data = (np.frombuffer(raw, dtype=np.uint8).astype(np.float64) - 128.0) / 128.0
    elif width == 2:
        data = np.frombuffer(raw, dtype="<i2").astype(np.float64) / 32768.0
    elif width == 3:
        b = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 3).astype(np.int32)
        v = b[:, 0] | (b[:, 1] << 8) | (b[:, 2] << 16)
        v = np.where(v >= 1 << 23, v - (1 << 24), v)
        data = v.astype(np.float64) / float(1 << 23)
    elif width == 4:
        data = np.frombuffer(raw, dtype="<i4").astype(np.float64) / float(1 << 31)
    else:
        raise MusicError(f"unsupported WAV sample width {width} in {path}")
    if ch > 1:
        data = data.reshape(-1, ch).mean(axis=1)
    return data, sr


def _read_float_wav(path: Path) -> tuple[np.ndarray, int]:
    import soundfile as sf  # optional; only needed for float WAVs
    data, sr = sf.read(str(path), dtype="float64", always_2d=True)
    return data.mean(axis=1), sr


@lru_cache(maxsize=None)
def _manifest(samples_dir: str) -> dict:
    p = Path(samples_dir) / "manifest.json"
    if p.exists():
        return json.loads(p.read_text())
    return {}


def sample_manifest() -> dict:
    return _manifest(str(BUNDLED_SAMPLES_DIR))


def resolve_sample(instrument: str, song_dir: Path | None) -> Path:
    """Find the WAV for 'samples/x.wav', 'x', 'x.wav' or an absolute/relative path."""
    name = instrument.strip()
    cands: list[Path] = []
    p = Path(name)
    if p.is_absolute():
        cands.append(p)
    if song_dir is not None:
        cands.append(song_dir / name)
        cands.append(song_dir.parent / name)
    cands.append(PACKAGE_ROOT / name)
    stem = Path(name).name
    cands.append(BUNDLED_SAMPLES_DIR / stem)
    if not stem.endswith(".wav"):
        cands.append(BUNDLED_SAMPLES_DIR / (stem + ".wav"))
    for c in cands:
        if c.is_file():
            return c
    raise MusicError(f"sample not found for instrument {instrument!r} (looked in samples/ and next to the song)")


def sample_is_drum(path: Path) -> bool:
    man = _manifest(str(path.parent))
    entry = man.get(path.stem) or man.get(path.name) or {}
    return entry.get("type") == "drum"


def sample_root_midi(path: Path, track_root=None) -> int:
    if track_root is not None:
        return note_to_midi(track_root)
    man = _manifest(str(path.parent))
    entry = man.get(path.stem) or man.get(path.name)
    if entry and "root" in entry:
        return note_to_midi(entry["root"])
    return 60


@lru_cache(maxsize=None)
def _load(path: str) -> tuple[np.ndarray, int]:
    return read_wav(Path(path))


def render_sample(path: Path, midi: float, root_midi: int, dur: float, velocity: float, sr: int,
                  env: dict | None, pitched: bool = True) -> np.ndarray:
    data, ssr = _load(str(path))
    if ssr != sr:
        g = np.gcd(int(ssr), int(sr))
        data = signal.resample_poly(data, sr // g, ssr // g)
    ratio = 2.0 ** ((midi - root_midi) / 12.0) if pitched else 1.0
    if abs(ratio - 1.0) > 1e-9:
        n_out = max(1, int(len(data) / ratio))
        # band-limit before downsampling-like speed-up to avoid aliasing
        src = data
        if ratio > 1.0:
            src = signal.sosfilt(signal.butter(6, min(0.45 / ratio, 0.45) * 2, btype="lowpass", output="sos"), data)
        pos = np.arange(n_out) * ratio
        data = np.interp(pos, np.arange(len(src)), src)
    x = np.array(data, dtype=np.float64)
    n_gate = max(1, int(round(dur * sr)))
    if env:
        # explicit envelope: ADSR shaped over the sample
        from .synth import adsr
        e = {"attack": 0.002, "decay": 0.0, "sustain": 1.0, "release": 0.05}
        e.update({k: v for k, v in env.items() if k in e})
        amp = adsr(n_gate, e, sr)
        if len(x) < len(amp):
            x = np.concatenate([x, np.zeros(len(amp) - len(x))])
        x = x[:len(amp)] * amp
    else:
        # natural sample decay; if the note is shorter than the sample, fade out over release
        rel = int(0.06 * sr)
        if n_gate < len(x):
            fade = np.linspace(1.0, 0.0, rel + 1)[1:]
            head = x[:n_gate]
            tail = x[n_gate:n_gate + rel] * fade[: max(0, len(x[n_gate:n_gate + rel]))]
            x = np.concatenate([head, tail])
        # tiny fade-in to avoid clicks on samples that start abruptly
        fi = min(len(x), int(0.001 * sr))
        if fi > 1:
            x[:fi] *= np.linspace(0, 1, fi)
    return x * float(np.clip(velocity, 0.0, 1.5))
