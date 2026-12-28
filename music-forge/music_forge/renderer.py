"""Deterministic song renderer: song JSON -> stereo float audio -> WAV/OGG."""
from __future__ import annotations

import hashlib
import json
import shutil
import subprocess
import tempfile
import wave
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
from scipy import signal

from .samples import render_sample, resolve_sample, sample_root_midi, sample_is_drum
from .soundfont import (DRUM_DEFAULT_HIT, DRUM_HITS, find_default_soundfont, fluidsynth_path, is_real,
                        key_ranges, resolve_real, build_midi, run_fluidsynth)
from .synth import DRUM_PRESETS, render_synth
from .theory import (MusicError, beats_per_bar, is_hit, is_rest, midi_to_note, note_to_midi, parse_chord)

DEFAULT_SR = 44100
TOP_KEYS = {"title", "description", "bpm", "time_signature", "bars", "loop", "master_volume",
            "reverb", "tracks", "seed", "sample_rate", "loop_crossfade_ms", "normalize", "comment", "soundfont"}
TRACK_KEYS = {"name", "instrument", "notes", "pattern", "chords", "volume", "pan", "envelope",
              "filter", "humanize", "step", "repeat", "octave", "velocity", "root", "transpose",
              "program", "bank", "drum", "reverb_send", "mute", "comment", "gate", "bars_per_chord",
              "chord_octave", "spread", "soundfont", "swing"}
NOTE_KEYS = {"pitch", "note", "start", "time", "bar", "beat", "duration", "dur", "velocity", "vel"}


@dataclass
class Event:
    start: float  # beats
    duration: float  # beats
    pitches: list  # midi numbers, or None for an unpitched hit
    velocity: float


@dataclass
class RenderResult:
    audio: np.ndarray  # (n, 2) float64
    sample_rate: int
    loop_samples: int
    loop: bool
    warnings: list = field(default_factory=list)
    track_peaks: dict = field(default_factory=dict)

    @property
    def peak(self) -> float:
        return float(np.max(np.abs(self.audio))) if self.audio.size else 0.0

    @property
    def duration(self) -> float:
        return len(self.audio) / self.sample_rate


# ---------------------------------------------------------------- loading

def load_song(path) -> tuple[dict, Path]:
    p = Path(path)
    try:
        song = json.loads(p.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise MusicError(f"song file not found: {p}")
    except json.JSONDecodeError as ex:
        raise MusicError(f"invalid JSON in {p}: line {ex.lineno} col {ex.colno}: {ex.msg}")
    if not isinstance(song, dict):
        raise MusicError("song JSON must be an object")
    return song, p.resolve().parent


# ---------------------------------------------------------------- validation (structure)

def _num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and np.isfinite(v)


def check_song(song: dict, song_dir: Path | None = None) -> tuple[list[str], list[str]]:
    """Static checks. Returns (errors, warnings)."""
    errors: list[str] = []
    warnings: list[str] = []
    for k in song:
        if k not in TOP_KEYS:
            warnings.append(f"unknown top-level key '{k}' (ignored)")
    bpm = song.get("bpm", 120)
    if not _num(bpm) or not 10 <= bpm <= 400:
        errors.append(f"'bpm' must be a number between 10 and 400, got {bpm!r}")
    ts = song.get("time_signature", [4, 4])
    if not (isinstance(ts, list) and len(ts) == 2 and all(isinstance(x, int) and x > 0 for x in ts)
            and ts[1] in (1, 2, 4, 8, 16)):
        errors.append(f"'time_signature' must be [numerator, denominator] like [4, 4] or [6, 8], got {ts!r}")
    bars = song.get("bars")
    if not isinstance(bars, int) or isinstance(bars, bool) or bars < 1:
        errors.append(f"'bars' must be an integer >= 1, got {bars!r}")
    if "loop" in song and not isinstance(song["loop"], bool):
        errors.append("'loop' must be true or false")
    mv = song.get("master_volume", 0.9)
    if not _num(mv) or not 0 <= mv <= 2:
        errors.append(f"'master_volume' must be a number in [0, 2], got {mv!r}")
    rv = song.get("reverb", 0)
    if isinstance(rv, dict):
        for k in rv:
            if k not in ("amount", "decay", "damping", "predelay", "size"):
                warnings.append(f"unknown reverb key '{k}'")
        if "amount" in rv and (not _num(rv["amount"]) or not 0 <= rv["amount"] <= 1):
            errors.append("reverb.amount must be in [0, 1]")
    elif not (_num(rv) and 0 <= rv <= 1):
        errors.append(f"'reverb' must be a number in [0, 1] or an object, got {rv!r}")
    sr = song.get("sample_rate", DEFAULT_SR)
    if sr not in (22050, 32000, 44100, 48000):
        errors.append(f"'sample_rate' must be one of 22050, 32000, 44100, 48000, got {sr!r}")
    tracks = song.get("tracks")
    if not isinstance(tracks, list) or not tracks:
        errors.append("'tracks' must be a non-empty list")
        return errors, warnings

    for i, tr in enumerate(tracks):
        tag = f"track[{i}]" + (f" '{tr.get('name')}'" if isinstance(tr, dict) and tr.get("name") else "")
        if not isinstance(tr, dict):
            errors.append(f"{tag} must be an object")
            continue
        for k in tr:
            if k not in TRACK_KEYS:
                warnings.append(f"{tag}: unknown key '{k}' (ignored)")
        inst = tr.get("instrument")
        if not isinstance(inst, str) or not inst:
            errors.append(f"{tag}: 'instrument' is required (e.g. 'synth:pad' or 'samples/piano.wav')")
        else:
            kind, _ = classify_instrument(inst)
            if kind == "synth":
                from .synth import SYNTH_PRESETS
                if inst.split(":", 1)[1] not in SYNTH_PRESETS:
                    errors.append(f"{tag}: unknown synth preset '{inst}'. Available: "
                                  + ", ".join("synth:" + p for p in SYNTH_PRESETS))
            elif kind == "sample":
                try:
                    resolve_sample(inst, song_dir)
                except MusicError as ex:
                    errors.append(f"{tag}: {ex}")
            elif kind in ("soundfont", "real"):
                if kind == "real":
                    try:
                        resolve_real(inst)
                    except MusicError as ex:
                        errors.append(f"{tag}: {ex}")
                    sf = find_default_soundfont(song, song_dir)
                    if sf is None:
                        errors.append(f"{tag}: no SoundFont found for '{inst}'. Run "
                                      "'python3 -m music_forge setup-soundfont'")
                else:
                    p = Path(inst.split(":", 1)[1] if ":" in inst else inst)
                    if not p.is_absolute() and song_dir is not None and (song_dir / p).exists():
                        p = song_dir / p
                    if not p.exists():
                        errors.append(f"{tag}: SoundFont file not found: {p}")
                if not fluidsynth_path():
                    errors.append(f"{tag}: '{inst}' needs the 'fluidsynth' program (not installed). "
                                  "Run 'python3 -m music_forge setup-soundfont'")
        if not any(k in tr for k in ("notes", "pattern", "chords")):
            errors.append(f"{tag}: needs one of 'notes', 'pattern' or 'chords'")
        vol = tr.get("volume", 0.8)
        if not _num(vol) or not 0 <= vol <= 2:
            errors.append(f"{tag}: 'volume' must be in [0, 2], got {vol!r}")
        pan = tr.get("pan", 0.0)
        if not _num(pan) or not -1 <= pan <= 1:
            errors.append(f"{tag}: 'pan' must be in [-1, 1], got {pan!r}")
        env = tr.get("envelope")
        if env is not None:
            if not isinstance(env, dict):
                errors.append(f"{tag}: 'envelope' must be an object with attack/decay/sustain/release")
            else:
                for k, v in env.items():
                    if k not in ("attack", "decay", "sustain", "release"):
                        warnings.append(f"{tag}: unknown envelope key '{k}'")
                    elif not _num(v) or v < 0 or (k == "sustain" and v > 1):
                        errors.append(f"{tag}: envelope.{k} invalid: {v!r}")
        flt = tr.get("filter")
        if flt is not None:
            if not isinstance(flt, dict) or flt.get("type") not in ("lowpass", "highpass"):
                errors.append(f"{tag}: 'filter' must be {{'type': 'lowpass'|'highpass', 'cutoff': Hz}}")
            elif not _num(flt.get("cutoff")) or flt["cutoff"] <= 0:
                errors.append(f"{tag}: filter.cutoff must be a positive frequency in Hz")
        hum = tr.get("humanize")
        if hum is not None and not (isinstance(hum, dict) or _num(hum) or isinstance(hum, bool)):
            errors.append(f"{tag}: 'humanize' must be a number (0..1) or an object")
        if "step" in tr and (not _num(tr["step"]) or tr["step"] <= 0):
            errors.append(f"{tag}: 'step' must be a positive number of beats")
        # musical content
        try:
            if isinstance(bars, int) and bars >= 1 and isinstance(ts, list) and len(ts) == 2:
                expand_track(tr, song)
        except MusicError as ex:
            errors.append(f"{tag}: {ex}")
        except Exception as ex:  # malformed nested data
            errors.append(f"{tag}: invalid note data ({ex})")
    return errors, warnings


def classify_instrument(inst: str) -> tuple[str, str]:
    s = inst.strip()
    low = s.lower()
    if low.startswith("synth:"):
        return "synth", s.split(":", 1)[1]
    if low.startswith(("soundfont:", "sf2:")) or low.endswith((".sf2", ".sf3")):
        return "soundfont", s
    if is_real(s):
        return "real", s
    return "sample", s


# ---------------------------------------------------------------- event expansion

def _is_kit(tr: dict, kind: str, inst: str) -> bool:
    if "drum" in tr:
        return bool(tr["drum"])
    if kind == "real":
        return resolve_real(inst)[2]
    return False


def _drum_name(s: str):
    k = s.strip().lower().replace(" ", "_").replace("-", "_")
    return DRUM_HITS.get(k)


def _pattern_step_events(tok, start: float, step: float, gate: float, vel: float, drum: bool,
                         transpose: int, kit: bool = False) -> list[Event]:
    out: list[Event] = []
    if isinstance(tok, dict):
        v = float(tok.get("velocity", tok.get("vel", vel)))
        d = float(tok.get("duration", tok.get("dur", step * gate)))
        inner = tok.get("pitch", tok.get("note", tok.get("chord")))
        if isinstance(inner, str) and not is_rest(inner) and not is_hit(inner) and not NOTE_LIKE(inner):
            pitches = [m + transpose for m in parse_chord(inner)]
        else:
            return _pattern_step_events(inner, start, d / gate if gate else step, gate, v, drum, transpose, kit)
        return [Event(start, d, pitches, v)]
    if isinstance(tok, list):
        for sub in tok:
            out += _pattern_step_events(sub, start, step, gate, vel, drum, transpose, kit)
        return out
    if is_rest(tok):
        return out
    if is_hit(tok):
        return [Event(start, step * gate, [DRUM_DEFAULT_HIT if kit else None], vel)]
    if isinstance(tok, (int, float)) and not isinstance(tok, bool):
        return [Event(start, step * gate, [note_to_midi(tok) + transpose], vel)]
    if isinstance(tok, str):
        s = tok.strip()
        v = vel
        if ":" in s:  # "C3:0.6" velocity suffix, or "x:0.6"
            s, vs = s.rsplit(":", 1)
            v = float(vs)
            s = s.strip()
            if is_hit(s):
                return [Event(start, step * gate, [DRUM_DEFAULT_HIT if kit else None], v)]
        if kit and _drum_name(s) is not None:
            return [Event(start, step * gate, [_drum_name(s)], v)]
        if NOTE_LIKE(s):
            return [Event(start, step * gate, [note_to_midi(s) + transpose], v)]
        # chord symbol inside a pattern, e.g. "Cm"
        return [Event(start, step * gate, [m + transpose for m in parse_chord(s)], v)]
    raise MusicError(f"invalid pattern step: {tok!r}")


def NOTE_LIKE(s: str) -> bool:
    from .theory import NOTE_RE
    return bool(NOTE_RE.match(s.strip()))


def expand_track(tr: dict, song: dict) -> list[Event]:
    ts = song.get("time_signature", [4, 4])
    bpb = beats_per_bar(ts)
    total_beats = bpb * int(song.get("bars", 1))
    vel = float(tr.get("velocity", 0.85))
    transpose = int(tr.get("transpose", 0))
    gate = float(tr.get("gate", 0.95))
    kind, name = classify_instrument(tr.get("instrument", "synth:pad"))
    drum = bool(tr.get("drum", False)) or (kind == "synth" and name in DRUM_PRESETS)
    kit = kind in ("real", "soundfont") and _is_kit(tr, kind, tr.get("instrument", ""))
    events: list[Event] = []

    if "pattern" in tr:
        pat = tr["pattern"]
        if isinstance(pat, str):  # compact string: "x-x- x-x-" tokens separated by spaces
            pat = pat.split()
        if not isinstance(pat, list) or not pat:
            raise MusicError("'pattern' must be a non-empty list")
        step = float(tr.get("step", 0.5))
        plen = len(pat) * step
        repeat = tr.get("repeat", True)
        n_rep = int(np.ceil(total_beats / plen - 1e-9)) if repeat else 1
        for r in range(n_rep):
            for j, tok in enumerate(pat):
                st = r * plen + j * step
                if st >= total_beats - 1e-9:
                    break
                events += _pattern_step_events(tok, st, step, gate, vel, drum, transpose, kit)

    if "chords" in tr:
        chords = tr["chords"]
        if not isinstance(chords, list) or not chords:
            raise MusicError("'chords' must be a non-empty list")
        octave = int(tr.get("chord_octave", tr.get("octave", 3)))
        explicit = all(isinstance(c, dict) for c in chords)
        if explicit:
            for c in chords:
                sym = c.get("chord", c.get("symbol"))
                st = _note_start(c, bpb)
                d = float(c.get("duration", c.get("dur", bpb)))
                v = float(c.get("velocity", c.get("vel", vel)))
                pitches = _chord_pitches(sym, octave, transpose)
                events.append(Event(st, d * gate, pitches, v))
        else:
            if "bars_per_chord" in tr:
                span = float(tr["bars_per_chord"]) * bpb
            else:
                span = total_beats / len(chords)
            n_rep = int(np.ceil(total_beats / (span * len(chords)) - 1e-9)) if tr.get("repeat", True) else 1
            for r in range(n_rep):
                for j, sym in enumerate(chords):
                    st = (r * len(chords) + j) * span
                    if st >= total_beats - 1e-9:
                        break
                    if is_rest(sym):
                        continue
                    pitches = _chord_pitches(sym, octave, transpose)
                    events.append(Event(st, min(span, total_beats - st) * gate, pitches, vel))

    if "notes" in tr:
        notes = tr["notes"]
        if not isinstance(notes, list):
            raise MusicError("'notes' must be a list")
        for nd in notes:
            if isinstance(nd, list):  # compact ["C4", start, duration, velocity?]
                if len(nd) < 3:
                    raise MusicError(f"compact note must be [pitch, start, duration, velocity?], got {nd!r}")
                nd = {"pitch": nd[0], "start": nd[1], "duration": nd[2],
                      **({"velocity": nd[3]} if len(nd) > 3 else {})}
            if not isinstance(nd, dict):
                raise MusicError(f"note must be an object, got {nd!r}")
            for k in nd:
                if k not in NOTE_KEYS:
                    raise MusicError(f"unknown note key '{k}'")
            p = nd.get("pitch", nd.get("note"))
            st = _note_start(nd, bpb)
            d = float(nd.get("duration", nd.get("dur", 1.0)))
            if d <= 0:
                raise MusicError(f"note duration must be > 0, got {d}")
            v = float(nd.get("velocity", nd.get("vel", vel)))
            if is_rest(p):
                continue
            if is_hit(p):
                pitches = [DRUM_DEFAULT_HIT if kit else None]
            elif kit and isinstance(p, str) and _drum_name(p) is not None:
                pitches = [_drum_name(p)]
            elif isinstance(p, list) and kit:
                pitches = [_drum_name(x) if isinstance(x, str) and _drum_name(x) is not None
                           else note_to_midi(x) for x in p]
            elif isinstance(p, list):
                pitches = [note_to_midi(x) + transpose for x in p]
            elif isinstance(p, str) and not NOTE_LIKE(p):
                pitches = [m + transpose for m in parse_chord(p, int(tr.get("octave", 3)))]
            else:
                pitches = [note_to_midi(p) + transpose]
            events.append(Event(st, d, pitches, v))

    for e in events:
        if e.start < -1e-9:
            raise MusicError(f"event starts before 0 (start={e.start})")
    return events


def _chord_pitches(sym, octave: int, transpose: int) -> list:
    if isinstance(sym, list):
        return [note_to_midi(x) + transpose for x in sym]
    if isinstance(sym, str) and NOTE_LIKE(sym):
        return [note_to_midi(sym) + transpose]
    return [m + transpose for m in parse_chord(sym, octave)]


def _note_start(nd: dict, bpb: float) -> float:
    if "start" in nd:
        return float(nd["start"])
    if "time" in nd:
        return float(nd["time"])
    if "bar" in nd:  # 1-based bar, beat within bar is 0-based
        return (float(nd["bar"]) - 1.0) * bpb + float(nd.get("beat", 0.0))
    raise MusicError("note needs 'start' (beats) or 'bar'")


# ---------------------------------------------------------------- DSP helpers

def _apply_filter(x: np.ndarray, flt: dict | None, sr: int) -> np.ndarray:
    if not flt:
        return x
    cutoff = float(np.clip(flt["cutoff"], 10.0, sr * 0.45))
    order = int(flt.get("order", 2))
    sos = signal.butter(order, cutoff, btype=flt["type"], fs=sr, output="sos")
    return signal.sosfilt(sos, x, axis=0)


def _pan_gains(pan: float) -> tuple[float, float]:
    pan = float(np.clip(pan, -1, 1))
    angle = (pan + 1.0) * np.pi / 4.0
    return float(np.cos(angle)), float(np.sin(angle))


def _reverb_ir(sr: int, decay: float, damping: float, predelay: float, seed: int) -> np.ndarray:
    """Synthetic stereo impulse response: decorrelated decaying noise, darkened over time."""
    rng = np.random.default_rng(seed)
    n = int(decay * sr)
    t = np.arange(n) / sr
    ir = np.zeros((n + int(predelay * sr), 2))
    env = np.exp(-6.9 * t / max(decay, 1e-3))
    for ch in range(2):
        noise = rng.standard_normal(n) * env
        # progressive damping: blend with lowpassed version as time passes
        lp = signal.sosfilt(signal.butter(2, 2500, btype="lowpass", fs=sr, output="sos"), noise)
        mix = np.clip(t / max(decay, 1e-3) * damping, 0, 1)
        ir[int(predelay * sr):, ch] = noise * (1 - mix) + lp * mix
    # a few early reflections
    for k, (dt, g) in enumerate(((0.011, 0.5), (0.019, 0.4), (0.029, 0.35), (0.041, 0.3))):
        i = int((predelay + dt) * sr)
        if i < len(ir):
            ir[i, k % 2] += g
            ir[i + int(0.003 * sr), (k + 1) % 2] += g * 0.7
    fade = int(0.005 * sr)
    ir[:fade] *= np.linspace(0, 1, fade)[:, None]
    ir /= np.sqrt(np.sum(ir ** 2, axis=0, keepdims=True)) + 1e-12
    return ir


def _seed_for(*parts) -> int:
    h = hashlib.sha256("|".join(str(p) for p in parts).encode()).digest()
    return int.from_bytes(h[:8], "little")


# ---------------------------------------------------------------- SoundFont / real instruments

def _sf_file_for(tr, kind, iname, song, song_dir) -> Path:
    if kind == "real":
        sf = find_default_soundfont({"soundfont": tr["soundfont"]} if tr.get("soundfont") else song, song_dir)
        if sf is None:
            raise MusicError("no SoundFont found. Run 'python3 -m music_forge setup-soundfont'")
        return Path(sf)
    p = Path(iname.split(":", 1)[1] if ":" in iname else iname)
    if not p.is_absolute() and song_dir is not None and (song_dir / p).exists():
        p = song_dir / p
    return p


def _render_sf_track(tr, kind, iname, events, song, song_dir, sr, loop_samples, loop_beats, spb, bpm,
                    loop, h_rng, h_time, h_vel, ti, warnings) -> np.ndarray:
    sf = _sf_file_for(tr, kind, iname, song, song_dir)
    if kind == "real":
        program, bank, kit = resolve_real(iname)
        if "drum" in tr and bool(tr["drum"]) != kit:
            kit = bool(tr["drum"])
            bank = 128 if kit else 0
    else:
        kit = bool(tr.get("drum", False))
        program = int(tr.get("program", 0))
        bank = int(tr.get("bank", 128 if kit else 0))
    program = int(tr.get("program", program))
    bank = int(tr.get("bank", bank))
    channel = 9 if kit else 0

    notes = []
    loop_s = loop_samples / sr
    for ev in events:
        if ev.start >= loop_beats - 1e-9 and loop:
            warnings.append(f"track[{ti}]: event at beat {ev.start} is past the end; skipped")
            continue
        dt = 0.0
        vel = ev.velocity
        if h_rng is not None:
            dt = float(h_rng.uniform(-h_time, h_time))
            vel = vel * (1.0 + float(h_rng.uniform(-h_vel, h_vel)))
        # subtle beat accent: downbeats slightly stronger (only when humanize is on)
        on = ev.start * spb + dt
        if on < 0:
            on = on + loop_s if loop else 0.0
        off = on + max(0.02, ev.duration * spb)
        v = int(np.clip(round(vel * 127), 1, 127))
        for p in ev.pitches:
            key = int(p) if p is not None else DRUM_DEFAULT_HIT
            if not 0 <= key <= 127:
                raise MusicError(f"track[{ti}]: pitch {key} at beat {ev.start:g} is outside the MIDI range 0-127; "
                                 "check 'transpose' and 'octave'")
            notes.append((on, off, key, v))
            if loop and on + max(0.02, ev.duration * spb) > loop_s and False:
                pass
    pan = float(tr.get("pan", 0.0))
    midi = build_midi([{"channel": channel, "bank": bank, "program": program,
                        "pan": int(round((pan + 1) * 63.5)), "notes": notes}], bpm, spb, tail_s=8.0)
    audio = run_fluidsynth(sf, midi, sr)
    ranges = key_ranges(sf, program, bank)
    if ranges is not None:
        silent = [key for _, _, key, v in notes
                  if not any(lo <= key <= hi and vlo <= v <= vhi for lo, hi, vlo, vhi in ranges)]
        if silent:
            names = ", ".join(midi_to_note(k) for k in sorted(set(silent)))
            plays = f" (it plays {midi_to_note(min(r[0] for r in ranges))} to " \
                    f"{midi_to_note(max(r[1] for r in ranges))})" if ranges else ""
            warnings.append(f"track[{ti}]: {len(silent)} of {len(notes)} notes make no sound: {names} outside the range "
                            f"of {tr['instrument']}{plays}")
    # keep loop body + tail; trim trailing silence in the tail
    if len(audio) < loop_samples:
        audio = np.concatenate([audio, np.zeros((loop_samples - len(audio), 2))])
    tail = audio[loop_samples:]
    env = np.max(np.abs(tail), axis=1) if len(tail) else np.zeros(0)
    idx = np.nonzero(env > 1e-5)[0]
    keep = int(idx[-1]) + 1 if len(idx) else 0
    audio = audio[:loop_samples + keep].copy()
    if keep:
        fo = min(keep, int(0.02 * sr))
        audio[-fo:] *= np.linspace(1, 0, fo)[:, None]
    return audio


# ---------------------------------------------------------------- render

def render_song(song: dict, song_dir: Path | None = None) -> RenderResult:
    errors, warnings = check_song(song, song_dir)
    if errors:
        raise MusicError("invalid song:\n  - " + "\n  - ".join(errors))
    sr = int(song.get("sample_rate", DEFAULT_SR))
    bpm = float(song.get("bpm", 120))
    bpb = beats_per_bar(song.get("time_signature", [4, 4]))
    bars = int(song["bars"])
    loop = bool(song.get("loop", True))
    seed = int(song.get("seed", 0))
    spb = 60.0 / bpm  # seconds per beat
    loop_samples = int(round(bars * bpb * spb * sr))
    loop_beats = bars * bpb

    tracks = song["tracks"]
    rendered: list[tuple[dict, np.ndarray, float]] = []  # (track, stereo buffer, reverb send)
    max_tail = 0

    for ti, tr in enumerate(tracks):
        if tr.get("mute"):
            continue
        events = expand_track(tr, song)
        kind, iname = classify_instrument(tr["instrument"])
        rng = np.random.default_rng(_seed_for(seed, ti, tr.get("name", ""), "voice"))
        hum = tr.get("humanize")
        h_time = h_vel = 0.0
        h_rng = None
        if hum:
            if isinstance(hum, dict):
                h_time = float(hum.get("timing_ms", 8.0)) / 1000.0
                h_vel = float(hum.get("velocity", 0.08))
                hseed = hum.get("seed", 0)
            else:
                amt = 1.0 if hum is True else float(hum)
                h_time, h_vel, hseed = 0.008 * amt, 0.08 * amt, 0
            h_rng = np.random.default_rng(_seed_for(seed, ti, "humanize", hseed))

        env = tr.get("envelope")
        voices: list[tuple[int, np.ndarray, float]] = []  # (start sample, mono, pan offset)

        if kind in ("soundfont", "real"):
            tbuf = _render_sf_track(tr, kind, iname, events, song, song_dir, sr, loop_samples,
                                    loop_beats, spb, bpm, loop, h_rng, h_time, h_vel, ti, warnings)
            tbuf = _apply_filter(tbuf, tr.get("filter"), sr)
            tbuf = tbuf * float(tr.get("volume", 0.8))
            rendered.append((tr, tbuf, float(tr.get("reverb_send", 1.0))))
            max_tail = max(max_tail, len(tbuf) - loop_samples)
            continue
        else:
            sample_path = resolve_sample(iname, song_dir) if kind == "sample" else None
            root = sample_root_midi(sample_path, tr.get("root")) if sample_path else 60
            drum = bool(tr.get("drum", sample_is_drum(sample_path) if sample_path else False)) or \
                (kind == "synth" and iname in DRUM_PRESETS)
            for ev in events:
                if ev.start >= loop_beats - 1e-9 and loop:
                    warnings.append(f"track[{ti}]: event at beat {ev.start} is past the end; skipped")
                    continue
                st_beats = ev.start
                vel = ev.velocity
                if h_rng is not None:
                    dt = float(h_rng.uniform(-h_time, h_time))
                    vel = vel * (1.0 + float(h_rng.uniform(-h_vel, h_vel)))
                else:
                    dt = 0.0
                start = int(round(st_beats * spb * sr + dt * sr))
                if start < 0:
                    start = start + loop_samples if loop else 0
                dur = max(0.01, ev.duration * spb)
                npitch = len(ev.pitches)
                for pi, p in enumerate(ev.pitches):
                    vrng = np.random.default_rng(_seed_for(seed, ti, round(st_beats, 6), p, pi))
                    if kind == "synth":
                        midi = p if p is not None else (36 if iname == "kick" else 48 if iname == "tom" else 38)
                        x = render_synth(iname, midi, dur, vel / (np.sqrt(npitch) if npitch > 1 else 1.0),
                                         sr, env, vrng)
                    else:
                        midi = p if p is not None else root
                        pitched = not drum and p is not None
                        x = render_sample(sample_path, midi, root, dur, vel / (np.sqrt(npitch) if npitch > 1 else 1.0),
                                          sr, env, pitched=pitched)
                    spread = 0.0
                    if npitch > 1 and tr.get("spread"):
                        spread = float(tr["spread"]) * ((pi / (npitch - 1)) * 2 - 1)
                    voices.append((start, x, spread))

        # track buffer: long enough for the longest voice
        end = max([s + len(x) for s, x, _ in voices] + [loop_samples])
        tbuf = np.zeros((end, 2))
        base_pan = float(tr.get("pan", 0.0))
        for s, x, spread in voices:
            gl, gr = _pan_gains(np.clip(base_pan + spread, -1, 1))
            tbuf[s:s + len(x), 0] += x * gl
            tbuf[s:s + len(x), 1] += x * gr
        tbuf = _apply_filter(tbuf, tr.get("filter"), sr)
        tbuf *= float(tr.get("volume", 0.8))
        send = float(tr.get("reverb_send", 1.0))
        rendered.append((tr, tbuf, send))
        max_tail = max(max_tail, end - loop_samples)

    rv = song.get("reverb", 0)
    if _num(rv):
        rv = {"amount": float(rv)}
    rv = rv or {}
    amount = float(rv.get("amount", 0.0))
    decay = float(rv.get("decay", 1.8))
    damping = float(rv.get("damping", 1.0))
    predelay = float(rv.get("predelay", 0.01))

    tail_extra = int((decay + predelay) * sr) if amount > 0 else 0
    total = loop_samples + max_tail + tail_extra + sr // 10
    mix = np.zeros((total, 2))
    wet_in = np.zeros((total, 2))
    peaks = {}
    for tr, tbuf, send in rendered:
        n = min(len(tbuf), total)
        mix[:n] += tbuf[:n]
        wet_in[:n] += tbuf[:n] * send
        peaks[tr.get("name", tr["instrument"])] = float(np.max(np.abs(tbuf))) if tbuf.size else 0.0

    if amount > 0:
        ir = _reverb_ir(sr, decay, damping, predelay, _seed_for(seed, "reverb"))
        wet = np.stack([signal.fftconvolve(wet_in[:, c], ir[:, c])[:total] for c in range(2)], axis=1)
        mix += wet * amount

    xf = int(float(song.get("loop_crossfade_ms", 0)) * sr / 1000.0)
    if loop:
        out = mix[:loop_samples].copy()
        tail = mix[loop_samples:]
        # wrap the tail (releases + reverb) around to the start
        pos = 0
        while pos < len(tail):
            chunk = tail[pos:pos + loop_samples]
            out[:len(chunk)] += chunk
            pos += loop_samples
        if xf > 0:
            # optional seam smoothing: fade the wrapped head in from the audio that
            # preceded the loop end (only useful for non-periodic material)
            xf = min(xf, loop_samples // 4)
            w = (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, xf)))[:, None]
            pre = mix[loop_samples - xf:loop_samples]
            out[:xf] = pre * (1 - w) + out[:xf] * w
    else:
        # one-shot: keep the tail until it decays below -80 dB
        tail = mix[loop_samples:]
        env = np.max(np.abs(tail), axis=1) if len(tail) else np.zeros(0)
        idx = np.nonzero(env > 1e-4)[0]
        keep = int(idx[-1]) + 1 if len(idx) else 0
        out = mix[:loop_samples + keep].copy()
        fo = min(len(out), int(0.01 * sr))
        if fo > 1:
            out[-fo:] *= np.linspace(1, 0, fo)[:, None]

    out *= float(song.get("master_volume", 0.9))
    norm = song.get("normalize")
    if norm:
        target = 0.89 if norm is True else float(norm)
        pk = float(np.max(np.abs(out))) if out.size else 0.0
        if pk > 0:
            out *= target / pk
    if not np.all(np.isfinite(out)):
        raise MusicError("render produced NaN/Inf samples")
    return RenderResult(out, sr, loop_samples, loop, warnings, peaks)


# ---------------------------------------------------------------- output

def write_wav(path, audio: np.ndarray, sr: int) -> Path:
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    pcm = np.clip(np.round(audio * 32767.0), -32768, 32767).astype("<i2")
    with wave.open(str(p), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())
    return p


def ogg_available() -> str | None:
    try:
        import soundfile as sf
        if "OGG" in sf.available_formats():
            return "soundfile"
    except Exception:
        pass
    if shutil.which("ffmpeg"):
        return "ffmpeg"
    return None


OGG_BLOCK_FRAMES = 65536


def write_ogg(path, audio: np.ndarray, sr: int, quality: float = 6.0) -> Path:
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    backend = ogg_available()
    if backend == "soundfile":
        import soundfile as sf
        clipped = np.clip(audio, -1, 1)
        # In blocks: libsndfile's Vorbis encoder overflows the stack when it gets about a minute at once.
        with sf.SoundFile(str(p), "w", samplerate=sr, channels=clipped.shape[1], format="OGG",
                          subtype="VORBIS") as f:
            for start in range(0, len(clipped), OGG_BLOCK_FRAMES):
                f.write(clipped[start:start + OGG_BLOCK_FRAMES])
        return p
    if backend == "ffmpeg":
        with tempfile.TemporaryDirectory() as td:
            tmp = write_wav(Path(td) / "tmp.wav", audio, sr)
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(tmp), "-c:a", "libvorbis",
                            "-q:a", str(quality), str(p)], check=True)
        return p
    raise MusicError("OGG export needs 'soundfile' (pip install soundfile) or ffmpeg on PATH")


def seam_metrics(audio: np.ndarray) -> dict:
    """How continuous is the loop point: jump between last and first sample vs typical sample-to-sample slope."""
    if len(audio) < 3:
        return {"seam_jump": 0.0, "typical_jump_p999": 0.0, "ratio": 0.0}
    d = np.abs(np.diff(audio, axis=0))
    typical = float(np.percentile(d, 99.9))
    seam = float(np.max(np.abs(audio[0] - audio[-1])))
    return {"seam_jump": seam, "typical_jump_p999": typical, "ratio": seam / typical if typical > 0 else 0.0}
