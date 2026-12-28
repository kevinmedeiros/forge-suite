import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from music_forge import soundfont, synth  # noqa: E402
from music_forge.renderer import (check_song, load_song, render_song, seam_metrics, write_wav)  # noqa: E402
from music_forge.samples import read_wav  # noqa: E402
from music_forge.synth import SYNTH_PRESETS  # noqa: E402
from music_forge.theory import MusicError, note_to_midi, parse_chord  # noqa: E402

SONGS = sorted((ROOT / "songs").glob("*.json"))


def base_song(**kw):
    s = {"bpm": 120, "time_signature": [4, 4], "bars": 2, "loop": True, "master_volume": 0.8,
         "tracks": [{"instrument": "synth:lead", "pattern": ["C4", "E4", "G4", "C5"]}]}
    s.update(kw)
    return s


# ---------------- theory

def test_pitch_and_chords():
    assert note_to_midi("C4") == 60
    assert note_to_midi("Eb4") == 63
    assert note_to_midi("F#3") == 54
    assert parse_chord("Cm") == [48, 51, 55]
    assert parse_chord("Ab") == [56, 60, 63]
    with pytest.raises(MusicError):
        note_to_midi("H3")


# ---------------- schema validation

def test_demo_songs_validate():
    assert len(SONGS) >= 2
    for p in SONGS:
        song, d = load_song(p)
        errors, _ = check_song(song, d)
        assert errors == [], (p.name, errors)


@pytest.mark.parametrize("mutate,needle", [
    (lambda s: s.update(bpm=-5), "bpm"),
    (lambda s: s.update(bars=0), "bars"),
    (lambda s: s.update(time_signature=[4, 3]), "time_signature"),
    (lambda s: s["tracks"][0].update(instrument="samples/does_not_exist.wav"), "sample not found"),
    (lambda s: s["tracks"][0].update(instrument="synth:nope"), "unknown synth"),
    (lambda s: s["tracks"][0].update(pattern=["C4", "H4"]), "invalid"),
    (lambda s: s["tracks"][0].update(pan=2.0), "pan"),
    (lambda s: s["tracks"][0].update(filter={"type": "bandpass", "cutoff": 100}), "filter"),
    (lambda s: s.update(tracks=[]), "tracks"),
])
def test_schema_errors(mutate, needle):
    s = base_song()
    mutate(s)
    errors, _ = check_song(s, ROOT)
    assert any(needle in e for e in errors), errors
    with pytest.raises(MusicError):
        render_song(s, ROOT)


def test_cli_validate_exit_codes(tmp_path):
    ok = subprocess.run([sys.executable, "-m", "music_forge", "validate", str(SONGS[0]), "--json"],
                        cwd=ROOT, capture_output=True, text=True)
    assert ok.returncode == 0, ok.stdout + ok.stderr
    rep = json.loads(ok.stdout)
    assert rep["ok"] and rep["exact_loop_length"]
    bad = tmp_path / "bad.json"
    bad.write_text(json.dumps(base_song(bpm=0)))
    r = subprocess.run([sys.executable, "-m", "music_forge", "validate", str(bad)],
                       cwd=ROOT, capture_output=True, text=True)
    assert r.returncode == 1 and "bpm" in r.stdout


def test_cli_validate_reports_each_warning_once(tmp_path):
    s = base_song(tracks=[{"instrument": "synth:pad", "notes": [["C4", 0, 1]], "colour": "blue"}])
    song_file = tmp_path / "s.json"
    song_file.write_text(json.dumps(s))
    r = subprocess.run([sys.executable, "-m", "music_forge", "validate", str(song_file), "--json"],
                       cwd=ROOT, capture_output=True, text=True)
    report = json.loads(r.stdout)
    assert report["ok"], report
    assert sum("unknown key 'colour'" in w for w in report["warnings"]) == 1
    assert len(report["warnings"]) == len(set(report["warnings"]))


def test_cli_module_runs_directly():
    """`python -m music_forge.cli` must behave like `python -m music_forge`."""
    def run(module):
        return subprocess.run([sys.executable, "-m", module, "instruments", "--json"],
                              cwd=ROOT, capture_output=True, text=True)
    direct, package = run("music_forge.cli"), run("music_forge")
    assert direct.returncode == 0, direct.stderr
    assert direct.stdout == package.stdout


def test_cli_instruments():
    r = subprocess.run([sys.executable, "-m", "music_forge", "instruments", "--json"],
                       cwd=ROOT, capture_output=True, text=True)
    assert r.returncode == 0
    info = json.loads(r.stdout)
    assert set("synth:" + p for p in SYNTH_PRESETS) <= set(info["synths"])
    assert any(s["instrument"] == "samples/piano.wav" for s in info["samples"])


# ---------------- rendering

@pytest.mark.parametrize("song_path", SONGS, ids=lambda p: p.stem)
def test_demo_render_clean_and_exact_loop(song_path):
    song, d = load_song(song_path)
    res = render_song(song, d)
    a = res.audio
    assert np.all(np.isfinite(a))
    assert res.peak <= 1.0, res.peak
    assert res.peak > 0.1
    assert a.shape[1] == 2
    num, den = song.get("time_signature", [4, 4])
    expected = round(song["bars"] * num * 4 / den * 60 / song["bpm"] * res.sample_rate)
    assert len(a) == expected == res.loop_samples


@pytest.mark.parametrize("song_path", SONGS, ids=lambda p: p.stem)
def test_deterministic(song_path, tmp_path):
    song, d = load_song(song_path)
    a = render_song(song, d).audio
    b = render_song(json.loads(song_path.read_text()), d).audio
    assert np.array_equal(a, b)
    write_wav(tmp_path / "a.wav", a, 44100)
    write_wav(tmp_path / "b.wav", b, 44100)
    assert (tmp_path / "a.wav").read_bytes() == (tmp_path / "b.wav").read_bytes()


def test_humanize_is_seeded():
    s1 = base_song(tracks=[{"instrument": "synth:pluck", "pattern": ["C4", "E4"] * 4,
                            "humanize": {"timing_ms": 15, "velocity": 0.2, "seed": 1}}])
    s2 = json.loads(json.dumps(s1))
    s2["tracks"][0]["humanize"]["seed"] = 2
    a = render_song(s1).audio
    b = render_song(json.loads(json.dumps(s1))).audio
    c = render_song(s2).audio
    assert np.array_equal(a, b)
    assert not np.array_equal(a, c)


@pytest.mark.parametrize("song_path", SONGS, ids=lambda p: p.stem)
def test_seamless_loop_boundary(song_path):
    song, d = load_song(song_path)
    a = render_song(song, d).audio
    m = seam_metrics(a)
    # the jump across the seam must be no bigger than ordinary sample-to-sample movement
    assert m["ratio"] <= 1.5, m
    # and the loop played twice has no discontinuity at the join
    twice = np.concatenate([a, a])
    join = np.max(np.abs(twice[len(a)] - twice[len(a) - 1]))
    assert join <= max(m["typical_jump_p999"] * 1.5, 1e-3)


def test_tail_wraps_into_loop_start():
    # a long release on the last note must reappear at the start of the loop
    s = base_song(bars=1, reverb=0, tracks=[{
        "instrument": "synth:pad", "envelope": {"attack": 0.01, "decay": 0.1, "sustain": 1.0, "release": 1.0},
        "notes": [{"pitch": "C4", "start": 3, "duration": 1}]}])
    a = render_song(s).audio
    n = len(a)
    assert np.max(np.abs(a[: n // 8])) > 0.01  # release tail wrapped to the beginning
    s_noloop = json.loads(json.dumps(s))
    s_noloop["loop"] = False
    b = render_song(s_noloop).audio
    assert len(b) > n
    assert np.max(np.abs(b[: n // 8])) < np.max(np.abs(a[: n // 8]))


def test_all_synths_render():
    for p in SYNTH_PRESETS:
        tok = "x" if p in ("kick", "snare", "hihat", "tom", "clap") else "C3"
        s = base_song(bars=1, tracks=[{"instrument": "synth:" + p, "pattern": [tok, "-", tok, "-"]}])
        a = render_song(s).audio
        assert np.all(np.isfinite(a)) and 0.01 < np.max(np.abs(a)) <= 1.0, p


def test_sample_pitch_shift():
    def dom(a, sr=44100):
        m = a.mean(1)[: sr]
        sp = np.abs(np.fft.rfft(m * np.hanning(len(m))))
        return np.fft.rfftfreq(len(m), 1 / sr)[np.argmax(sp)]
    freqs = []
    for note in ("C4", "G4"):
        s = base_song(bars=1, reverb=0, tracks=[{"instrument": "samples/piano.wav",
                                                 "notes": [{"pitch": note, "start": 0, "duration": 2}]}])
        freqs.append(dom(render_song(s).audio))
    assert abs(freqs[0] - 261.6) < 4
    assert abs(freqs[1] - 392.0) < 5


def test_filters_pan_and_chords():
    s = base_song(tracks=[{"instrument": "synth:strings", "chords": ["Cm", "G7"], "pan": -1.0,
                           "filter": {"type": "lowpass", "cutoff": 600}}])
    a = render_song(s).audio
    assert np.max(np.abs(a[:, 0])) > 0.05
    assert np.max(np.abs(a[:, 1])) < 1e-9


def test_ogg_export(tmp_path):
    r = subprocess.run([sys.executable, "-m", "music_forge", "render", str(ROOT / "songs" / "battle_theme.json"),
                        "-o", str(tmp_path / "b.wav"), "--ogg"], cwd=ROOT, capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    assert (tmp_path / "b.wav").exists()
    assert (tmp_path / "b.ogg").exists() and (tmp_path / "b.ogg").stat().st_size > 1000


def test_ogg_export_of_long_audio(tmp_path):
    """Encoding more than about a minute in a single call used to crash the interpreter inside libsndfile."""
    sf = pytest.importorskip("soundfile")
    out = tmp_path / "long.ogg"
    code = ("import sys, numpy as np\n"
            "from music_forge.renderer import write_ogg\n"
            "sr = 44100\n"
            "t = np.arange(90 * sr) / sr\n"
            "write_ogg(sys.argv[1], np.stack([np.sin(t * 1382), np.sin(t * 2073)], axis=1) * 0.5, sr)\n")
    # a subprocess, so that a crash fails this test instead of killing the whole run
    r = subprocess.run([sys.executable, "-c", code, str(out)], cwd=ROOT, capture_output=True, text=True)
    assert r.returncode == 0, f"exit {r.returncode}: {r.stderr}"
    info = sf.info(str(out))
    assert (info.frames, info.samplerate, info.channels) == (90 * 44100, 44100, 2)


@pytest.mark.parametrize("freq", [27.5, 440.0, 3000.0, 19000.0, 21000.0])
def test_band_limited_waves_match_their_fourier_series(freq):
    """The oscillators must stay equal to the plain sum of harmonics, with none near or above Nyquist."""
    sr, n = 44100, 20000
    t = np.arange(n) / sr

    def series(limit, step, term):
        return sum((term(k, 2 * np.pi * k * freq * t) for k in range(1, limit, step) if k * freq < sr * 0.45),
                   np.zeros(n))

    saw = series(80, 1, lambda k, x: np.sin(x + k * 1.3) / k) * 2 / np.pi
    square = series(120, 1, lambda k, x: 3.2 / (k * np.pi) * np.sin(np.pi * k * 0.3) * np.cos(x + k * 0.7))
    triangle = series(60, 2, lambda k, x: (-1) ** (k // 2) * np.sin(x) / k ** 2) * 8 / np.pi ** 2
    np.testing.assert_allclose(synth._saw_bl(freq, n, sr, 1.3), saw, atol=1e-9)
    np.testing.assert_allclose(synth._square_bl(freq, n, sr, 0.3, 0.7), square, atol=1e-9)
    np.testing.assert_allclose(synth._triangle_bl(freq, n, sr), triangle, atol=1e-9)
    assert (freq < sr * 0.45) == bool(np.any(saw))


def test_missing_fluidsynth_is_clear(tmp_path, monkeypatch):
    sf2 = tmp_path / "x.sf2"
    sf2.write_bytes(b"not really a soundfont")
    s = base_song(tracks=[{"instrument": "soundfont:" + str(sf2), "pattern": ["C4"]}])
    monkeypatch.setattr(soundfont, "fluidsynth_path", lambda: None)
    with pytest.raises(MusicError, match="'fluidsynth' program, which is not installed"):
        render_song(s, tmp_path)
