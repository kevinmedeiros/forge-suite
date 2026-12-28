"""Real recorded instruments: SoundFont discovery, 'real:*' aliases and FluidSynth rendering.

'real:<name>' tracks are rendered by the external 'fluidsynth' program using a
General MIDI SoundFont made of real multi-sampled recordings (default:
MuseScore_General.sf2, MIT license). Output is stereo float audio.
"""
from __future__ import annotations

import hashlib
import os
import re
import shutil
import struct
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np

from .theory import MusicError

PACKAGE_ROOT = Path(__file__).resolve().parent.parent
LOCAL_SOUNDFONTS_DIR = PACKAGE_ROOT / "soundfonts"

# Preference order when several SoundFonts are present (best quality first).
PREFERRED_NAMES = [
    "MuseScore_General.sf2", "MuseScore_General_HQ.sf2", "GeneralUser_GS.sf2", "GeneralUser-GS.sf2",
    "FluidR3_GM.sf2", "MuseScore_General.sf3", "MuseScore_General_Full.sf3", "default-GM.sf2",
]

# real:<alias> -> (GM program 0-based, bank, is_drum_kit)
REAL_INSTRUMENTS: dict[str, tuple[int, int, bool]] = {
    "piano": (0, 0, False), "grand_piano": (0, 0, False), "bright_piano": (1, 0, False),
    "electric_piano": (4, 0, False), "harpsichord": (6, 0, False), "celesta": (8, 0, False),
    "music_box": (10, 0, False), "marimba": (12, 0, False), "xylophone": (13, 0, False),
    "tubular_bells": (14, 0, False), "dulcimer": (15, 0, False), "church_organ": (19, 0, False),
    "organ": (19, 0, False), "accordion": (21, 0, False), "harmonica": (22, 0, False),
    "nylon_guitar": (24, 0, False), "acoustic_guitar": (25, 0, False),
    "jazz_guitar": (26, 0, False), "electric_guitar": (27, 0, False),
    "muted_guitar": (28, 0, False), "overdrive_guitar": (29, 0, False),
    "acoustic_bass": (32, 0, False), "electric_bass": (33, 0, False), "finger_bass": (33, 0, False),
    "pick_bass": (34, 0, False), "fretless_bass": (35, 0, False),
    "violin": (40, 0, False), "viola": (41, 0, False), "cello": (42, 0, False),
    "contrabass": (43, 0, False), "tremolo_strings": (44, 0, False), "pizzicato": (45, 0, False),
    "pizzicato_strings": (45, 0, False), "harp": (46, 0, False), "timpani": (47, 0, False),
    "strings": (48, 0, False), "strings_slow": (49, 0, False), "synth_strings": (50, 0, False),
    "choir": (52, 0, False), "voice_oohs": (53, 0, False), "orchestra_hit": (55, 0, False),
    "trumpet": (56, 0, False), "trombone": (57, 0, False), "tuba": (58, 0, False),
    "french_horn": (60, 0, False), "horn": (60, 0, False), "brass": (61, 0, False),
    "soprano_sax": (64, 0, False), "alto_sax": (65, 0, False), "oboe": (68, 0, False),
    "english_horn": (69, 0, False), "bassoon": (70, 0, False), "clarinet": (71, 0, False),
    "piccolo": (72, 0, False), "flute": (73, 0, False), "recorder": (74, 0, False),
    "pan_flute": (75, 0, False), "shakuhachi": (77, 0, False), "whistle": (78, 0, False),
    "ocarina": (79, 0, False), "sitar": (104, 0, False), "banjo": (105, 0, False),
    "shamisen": (106, 0, False), "koto": (107, 0, False), "kalimba": (108, 0, False),
    "bagpipe": (109, 0, False), "fiddle": (110, 0, False), "shanai": (111, 0, False),
    "taiko": (116, 0, False), "melodic_tom": (117, 0, False), "steel_drums": (114, 0, False),
    "drums": (0, 128, True), "drum_kit": (0, 128, True), "percussion": (0, 128, True),
    "orchestra_drums": (48, 128, True), "orchestral_kit": (48, 128, True),
}

# GM percussion key map (channel 10)
DRUM_HITS: dict[str, int] = {
    "kick": 36, "bass_drum": 36, "kick2": 35, "snare": 38, "snare2": 40, "rim": 37, "sidestick": 37,
    "clap": 39, "hihat_closed": 42, "hihat": 42, "closed_hat": 42, "hihat_pedal": 44,
    "hihat_open": 46, "open_hat": 46, "tom_low": 45, "tom_floor": 41, "tom_mid": 47,
    "tom_high": 50, "tom": 47, "crash": 49, "crash2": 57, "ride": 51, "ride_bell": 53,
    "tambourine": 54, "splash": 55, "cowbell": 56, "vibraslap": 58, "bongo_high": 60,
    "bongo_low": 61, "conga": 62, "conga_high": 62, "conga_low": 64, "timbale": 65,
    "agogo": 67, "cabasa": 69, "maracas": 70, "shaker": 82, "clave": 75, "woodblock": 76,
    "triangle": 81, "triangle_open": 81, "triangle_mute": 80, "castanets": 85,
}
DRUM_DEFAULT_HIT = 36  # bare 'x' on a drum kit = kick


def fluidsynth_path() -> str | None:
    env = os.environ.get("MUSIC_FORGE_FLUIDSYNTH")
    if env and Path(env).exists():
        return env
    found = shutil.which("fluidsynth")
    if found:
        return found
    # common Windows / macOS install locations
    candidates = []
    for base in (os.environ.get("ProgramFiles"), os.environ.get("LOCALAPPDATA"), "C:\\tools"):
        if base:
            candidates += list(Path(base).glob("fluidsynth*/bin/fluidsynth.exe"))
    candidates += [Path("/opt/homebrew/bin/fluidsynth"), Path("/usr/local/bin/fluidsynth")]
    for c in candidates:
        if c.exists():
            return str(c)
    return None


def soundfont_search_dirs() -> list[Path]:
    dirs = [LOCAL_SOUNDFONTS_DIR, Path("/usr/share/sounds/sf2"), Path("/usr/share/sounds/sf3"),
            Path("/usr/share/soundfonts"), Path("/usr/local/share/soundfonts"),
            Path("/opt/homebrew/share/soundfonts"), Path("/usr/local/share/fluidsynth")]
    home = Path.home()
    dirs += [home / ".music-forge" / "soundfonts", home / "soundfonts",
             home / "Library" / "Audio" / "Sounds" / "Banks"]
    return dirs


def find_default_soundfont(song: dict | None = None, song_dir: Path | None = None) -> Path | None:
    """Resolve the SoundFont used by 'real:*' tracks."""
    if song and song.get("soundfont"):
        p = Path(song["soundfont"])
        if not p.is_absolute() and song_dir is not None and (song_dir / p).exists():
            return song_dir / p
        if not p.is_absolute() and (PACKAGE_ROOT / p).exists():
            return PACKAGE_ROOT / p
        return p if p.exists() else None
    env = os.environ.get("MUSIC_FORGE_SOUNDFONT")
    if env and Path(env).exists():
        return Path(env)
    for d in soundfont_search_dirs():
        if not d.is_dir():
            continue
        for name in PREFERRED_NAMES:
            if (d / name).exists():
                return d / name
        found = sorted(list(d.glob("*.sf2")) + list(d.glob("*.sf3")))
        if found:
            return found[0]
    return None


def soundfont_problem(path: Path) -> str | None:
    """Why a SoundFont file cannot be used, or None when its header is consistent with its size."""
    path = Path(path)
    if not path.is_file():
        return "it is not a file"
    size = path.stat().st_size
    with open(path, "rb") as f:
        head = f.read(12)
    # SF2/SF3 are RIFF files of type 'sfbk'; some FluidSynth builds also read DLS banks
    if len(head) < 12 or head[:4] != b"RIFF" or head[8:] not in (b"sfbk", b"DLS "):
        return "it is not a SoundFont"
    expected = struct.unpack("<I", head[4:8])[0] + 8
    if size < expected:
        return f"it is truncated ({size} of {expected} bytes)"
    return None


# SoundFont 2.04 generators (section 8.1.2)
_GEN_INSTRUMENT, _GEN_KEY_RANGE, _GEN_VEL_RANGE, _GEN_SAMPLE = 41, 43, 44, 53


def _read_preset_tables(path: Path) -> dict[bytes, bytes]:
    """The 'pdta' tables (presets, instruments and their zones), without reading the audio samples."""
    with open(path, "rb") as f:
        f.seek(12)
        while len(head := f.read(8)) == 8:
            name, size = struct.unpack("<4sI", head)
            end = f.tell() + size + (size & 1)
            if name == b"LIST" and f.read(4) == b"pdta":
                data, pos, tables = f.read(size - 4), 0, {}
                while pos + 8 <= len(data):
                    name, size = struct.unpack_from("<4sI", data, pos)
                    tables[name] = data[pos + 8:pos + 8 + size]
                    pos += 8 + size + (size & 1)
                return tables
            f.seek(end)
    raise ValueError("no preset tables")


def _zones(bags: bytes, gens: bytes, first: int, last: int, target: int) -> list[tuple[int, int, int, int, int]]:
    """(instrument or sample index, lowest key, highest key, lowest velocity, highest velocity) of each zone."""
    keys, vels = (0, 127), (0, 127)
    zones = []
    for i in range(first, last):
        (start,), (stop,) = struct.unpack_from("<H", bags, i * 4), struct.unpack_from("<H", bags, (i + 1) * 4)
        zone_keys, zone_vels, index = keys, vels, None
        for g in range(start, stop):
            generator, lo, hi = struct.unpack_from("<HBB", gens, g * 4)
            if generator == _GEN_KEY_RANGE:
                zone_keys = (lo, hi)
            elif generator == _GEN_VEL_RANGE:
                zone_vels = (lo, hi)
            elif generator == target:
                index = lo | hi << 8
        if index is not None:
            zones.append((index, *zone_keys, *zone_vels))
        elif i == first:  # a first zone without a target holds the defaults of the others
            keys, vels = zone_keys, zone_vels
    return zones


def key_ranges(path: Path, program: int, bank: int) -> list[tuple[int, int, int, int]] | None:
    """What a preset can play, as (lowest key, highest key, lowest velocity, highest velocity); a note outside every
    range makes no sound. None when the file does not have that preset or cannot be read (e.g. a DLS bank)."""
    try:
        t = _read_preset_tables(path)
        presets = [struct.unpack_from("<HHH", t[b"phdr"], pos + 20) for pos in range(0, len(t[b"phdr"]), 38)]
        for (prog, bnk, bag), (_, _, next_bag) in zip(presets, presets[1:]):
            if (prog, bnk) != (program, bank):
                continue
            ranges = []
            for inst, *outer in _zones(t[b"pbag"], t[b"pgen"], bag, next_bag, _GEN_INSTRUMENT):
                (first,), (last,) = (struct.unpack_from("<H", t[b"inst"], (inst + n) * 22 + 20) for n in (0, 1))
                for _, *inner in _zones(t[b"ibag"], t[b"igen"], first, last, _GEN_SAMPLE):
                    lo, hi = max(outer[0], inner[0]), min(outer[1], inner[1])
                    vlo, vhi = max(outer[2], inner[2]), min(outer[3], inner[3])
                    if lo <= hi and vlo <= vhi:
                        ranges.append((lo, hi, vlo, vhi))
            return ranges
    except (struct.error, KeyError, ValueError, OSError):
        pass
    return None


def is_real(inst: str) -> bool:
    low = inst.strip().lower()
    return low.startswith("real:") or low.startswith("gm:")


def real_alias(inst: str) -> str:
    return inst.strip().split(":", 1)[1].strip().lower().replace(" ", "_").replace("-", "_")


def resolve_real(inst: str) -> tuple[int, int, bool]:
    name = real_alias(inst)
    if name in REAL_INSTRUMENTS:
        return REAL_INSTRUMENTS[name]
    if name.isdigit() and 0 <= int(name) <= 127:  # real:40 = GM program 41
        return int(name), 0, False
    raise MusicError(f"unknown real instrument '{inst}'. Available: "
                     + ", ".join("real:" + k for k in sorted(REAL_INSTRUMENTS)))


def read_wav_stereo(path: Path) -> tuple[np.ndarray, int]:
    """Read a WAV as float64 array (n, channels). Handles PCM 16/24/32 and float32."""
    raw = Path(path).read_bytes()
    if raw[:4] != b"RIFF":
        raise MusicError(f"not a WAV file: {path}")
    pos, fmt, data = 12, None, None
    while pos + 8 <= len(raw):
        cid = raw[pos:pos + 4]
        size = struct.unpack("<I", raw[pos + 4:pos + 8])[0]
        body = raw[pos + 8:pos + 8 + size]
        if cid == b"fmt ":
            fmt = struct.unpack("<HHIIHH", body[:16])
            if fmt[0] == 0xFFFE and len(body) >= 26:  # WAVE_FORMAT_EXTENSIBLE
                fmt = (struct.unpack("<H", body[24:26])[0],) + fmt[1:]
        elif cid == b"data":
            data = body
        pos += 8 + size + (size & 1)
    if fmt is None or data is None:
        raise MusicError(f"invalid WAV: {path}")
    code, ch, sr, _, _, bits = fmt
    if code == 3 and bits == 32:
        a = np.frombuffer(data, dtype="<f4").astype(np.float64)
    elif code == 1 and bits == 16:
        a = np.frombuffer(data, dtype="<i2").astype(np.float64) / 32768.0
    elif code == 1 and bits == 24:
        b = np.frombuffer(data[: len(data) // 3 * 3], dtype=np.uint8).reshape(-1, 3).astype(np.int32)
        v = b[:, 0] | (b[:, 1] << 8) | (b[:, 2] << 16)
        a = np.where(v >= 1 << 23, v - (1 << 24), v).astype(np.float64) / float(1 << 23)
    elif code == 1 and bits == 32:
        a = np.frombuffer(data, dtype="<i4").astype(np.float64) / float(1 << 31)
    else:
        raise MusicError(f"unsupported WAV format code={code} bits={bits}")
    return a.reshape(-1, ch), sr


def _vlq(n: int) -> bytes:
    out = [n & 0x7F]
    n >>= 7
    while n:
        out.append((n & 0x7F) | 0x80)
        n >>= 7
    return bytes(reversed(out))


def build_midi(tracks, bpm: float, spb: float, tail_s: float, ppq: int = 960) -> bytes:
    """tracks: list of dicts {channel, bank, program, pan(0..127), volume(0..127), notes:[(on_s, off_s, key, vel)]}"""
    chunks = []
    tempo = int(round(60_000_000 / bpm))
    t0 = bytearray(b"\x00\xff\x51\x03" + struct.pack(">I", tempo)[1:] + b"\x00\xff\x2f\x00")
    chunks.append(bytes(t0))
    tps = ppq / spb  # ticks per second
    end_tick = 0
    for tr in tracks:
        ch = tr["channel"]
        msgs = [(0, 0, bytes([0xB0 | ch, 0x00, (tr["bank"] >> 7) & 0x7F])),
                (0, 0, bytes([0xB0 | ch, 0x20, tr["bank"] & 0x7F])),
                (0, 0, bytes([0xC0 | ch, tr["program"] & 0x7F])),
                (0, 0, bytes([0xB0 | ch, 0x07, tr.get("volume", 100)])),
                (0, 0, bytes([0xB0 | ch, 0x0A, tr.get("pan", 64)])),
                (0, 0, bytes([0xB0 | ch, 0x0B, tr.get("expression", 127)])),
                (0, 0, bytes([0xB0 | ch, 0x5B, tr.get("reverb", 0)])),
                (0, 0, bytes([0xB0 | ch, 0x5D, 0]))]
        for on_s, off_s, key, vel in tr["notes"]:
            on = max(0, int(round(on_s * tps)))
            off = max(on + 1, int(round(off_s * tps)))
            msgs.append((on, 2, bytes([0x90 | ch, key & 0x7F, int(np.clip(vel, 1, 127))])))
            msgs.append((off, 1, bytes([0x80 | ch, key & 0x7F, 0])))
        msgs.sort(key=lambda m: (m[0], m[1], m[2]))
        body = bytearray()
        last = 0
        for tick, _, data in msgs:
            body += _vlq(tick - last) + data
            last = tick
        end_tick = max(end_tick, last)
        body += _vlq(int(round(tail_s * tps))) + b"\xff\x2f\x00"
        chunks.append(bytes(body))
    out = b"MThd" + struct.pack(">IHHH", 6, 1, len(chunks), ppq)
    for c in chunks:
        out += b"MTrk" + struct.pack(">I", len(c)) + c
    return out


# FluidSynth reports these on stderr. Older versions still exit 0, playing another SoundFont or silence.
_SOUNDFONT_LOAD_FAILED = re.compile(r"failed to load (the )?soundfont|not a soundfont", re.IGNORECASE)
_REINSTALL_HINT = "Run 'python3 -m music_forge setup-soundfont --force' to download the reference SoundFont."


def run_fluidsynth(sf_path: Path, midi_bytes: bytes, sr: int, tail_marker: str = "") -> np.ndarray:
    exe = fluidsynth_path()
    if not exe:
        raise MusicError(
            "real instrument tracks need the 'fluidsynth' program, which is not installed. "
            "Run 'python3 -m music_forge setup-soundfont' to see install instructions for your OS.")
    if not Path(sf_path).exists():
        raise MusicError(f"SoundFont file not found: {sf_path}. Run 'python3 -m music_forge setup-soundfont'.")
    problem = soundfont_problem(sf_path)
    if problem:
        raise MusicError(f"cannot use SoundFont {sf_path}: {problem}. {_REINSTALL_HINT}")
    with tempfile.TemporaryDirectory() as td:
        mid = Path(td) / "song.mid"
        wav = Path(td) / "song.wav"
        mid.write_bytes(midi_bytes)
        for sample_format in ("float", "s16"):  # older builds may not support float output
            proc = subprocess.run([exe, "-ni", "-q", "-g", "1.0", "-r", str(sr), "-R", "0", "-C", "0",
                                   "-O", sample_format, "-F", str(wav), str(sf_path), str(mid)],
                                  capture_output=True, text=True)
            if _SOUNDFONT_LOAD_FAILED.search(proc.stderr + proc.stdout):
                raise MusicError(f"fluidsynth could not load the SoundFont {sf_path}; the file may be corrupt. "
                                 f"{_REINSTALL_HINT}")
            if proc.returncode == 0 and wav.exists():
                break
        else:
            raise MusicError(f"fluidsynth failed: {proc.stderr.strip() or proc.stdout.strip()}")
        data, wsr = read_wav_stereo(wav)
    if wsr != sr:
        raise MusicError(f"fluidsynth returned sample rate {wsr}, expected {sr}")
    if data.shape[1] == 1:
        data = np.repeat(data, 2, axis=1)
    return data[:, :2]
