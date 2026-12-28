"""Pitch names, chords and time helpers."""
from __future__ import annotations

import re

NOTE_RE = re.compile(r"^([A-Ga-g])([#b]?)(-?\d)$")
_SEMITONES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
_NOTE_NAMES = ("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")

CHORD_QUALITIES = {
    "": [0, 4, 7],
    "maj": [0, 4, 7],
    "M": [0, 4, 7],
    "m": [0, 3, 7],
    "min": [0, 3, 7],
    "-": [0, 3, 7],
    "dim": [0, 3, 6],
    "o": [0, 3, 6],
    "aug": [0, 4, 8],
    "+": [0, 4, 8],
    "sus2": [0, 2, 7],
    "sus4": [0, 5, 7],
    "5": [0, 7],
    "6": [0, 4, 7, 9],
    "m6": [0, 3, 7, 9],
    "7": [0, 4, 7, 10],
    "M7": [0, 4, 7, 11],
    "m7": [0, 3, 7, 10],
    "min7": [0, 3, 7, 10],
    "dim7": [0, 3, 6, 9],
    "m7b5": [0, 3, 6, 10],
    "add9": [0, 4, 7, 14],
    "madd9": [0, 3, 7, 14],
    "9": [0, 4, 7, 10, 14],
    "maj9": [0, 4, 7, 11, 14],
    "m9": [0, 3, 7, 10, 14],
}
CHORD_QUALITIES["maj7"] = [0, 4, 7, 11]

CHORD_RE = re.compile(r"^([A-Ga-g])([#b]?)([^/]*?)(?:/([A-Ga-g][#b]?))?$")

REST_TOKENS = {"-", ".", "r", "rest", ""}
HIT_TOKENS = {"x", "X", "*"}


class MusicError(ValueError):
    """Raised for invalid song data (bad pitch, unknown instrument, ...)."""


def is_rest(tok) -> bool:
    return tok is None or (isinstance(tok, str) and tok.strip() in REST_TOKENS)


def is_hit(tok) -> bool:
    return isinstance(tok, str) and tok.strip() in HIT_TOKENS


def note_to_midi(name: str) -> int:
    """'C4' -> 60, 'Eb4' -> 63, 'F#3' -> 54. Middle C (C4) = 60."""
    if isinstance(name, (int, float)) and not isinstance(name, bool):
        m = int(name)
        if 0 <= m <= 127:
            return m
        raise MusicError(f"MIDI note out of range: {name}")
    if not isinstance(name, str):
        raise MusicError(f"invalid pitch: {name!r}")
    m = NOTE_RE.match(name.strip())
    if not m:
        raise MusicError(f"invalid pitch {name!r} (expected e.g. 'C3', 'Eb4', 'F#2' or '-')")
    letter, acc, octave = m.groups()
    semi = _SEMITONES[letter.upper()] + (1 if acc == "#" else -1 if acc == "b" else 0)
    midi = (int(octave) + 1) * 12 + semi
    if not 0 <= midi <= 127:
        raise MusicError(f"pitch out of MIDI range: {name}")
    return midi


def midi_to_note(midi: int) -> str:
    """60 -> 'C4', 63 -> 'D#4'."""
    return f"{_NOTE_NAMES[midi % 12]}{midi // 12 - 1}"


def midi_to_freq(midi: float) -> float:
    return 440.0 * 2.0 ** ((midi - 69) / 12.0)


def parse_chord(symbol: str, octave: int = 3) -> list[int]:
    """'Cm' -> [48, 51, 55] (root in the given octave). Supports slash bass: 'C/E'."""
    if not isinstance(symbol, str):
        raise MusicError(f"invalid chord: {symbol!r}")
    m = CHORD_RE.match(symbol.strip())
    if not m:
        raise MusicError(f"invalid chord {symbol!r}")
    letter, acc, quality, bass = m.groups()
    if quality not in CHORD_QUALITIES:
        raise MusicError(
            f"unknown chord quality {quality!r} in {symbol!r}; known: "
            + ", ".join(sorted(q for q in CHORD_QUALITIES if q))
        )
    root = (octave + 1) * 12 + _SEMITONES[letter.upper()] + (1 if acc == "#" else -1 if acc == "b" else 0)
    notes = [root + i for i in CHORD_QUALITIES[quality]]
    if bass:
        b = _SEMITONES[bass[0].upper()] + (1 if bass.endswith("#") else -1 if bass.endswith("b") else 0)
        bass_midi = root - ((root - b) % 12)
        if bass_midi == root:
            bass_midi -= 12
        notes = [bass_midi] + notes
    return notes


def beats_per_bar(time_signature) -> float:
    num, den = time_signature
    return float(num) * 4.0 / float(den)
