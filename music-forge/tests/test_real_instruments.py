import hashlib
import importlib.util
import json
import shutil
import struct
import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from music_forge import renderer, soundfont  # noqa: E402
from music_forge.renderer import check_song, load_song, render_song, seam_metrics  # noqa: E402
from music_forge.soundfont import (DRUM_HITS, REAL_INSTRUMENTS, find_default_soundfont,  # noqa: E402
                                   fluidsynth_path)
from music_forge.theory import MusicError  # noqa: E402

needs_sf = pytest.mark.skipif(not fluidsynth_path() or find_default_soundfont() is None,
                              reason="FluidSynth or a SoundFont is not installed (run setup-soundfont)")
REAL_DEMOS = [ROOT / "songs" / f"{name}.json" for name in ("dungeon_orchestral", "tavern_acoustic", "crowns_of_twilight")]


def song(tracks, **kw):
    s = {"bpm": 120, "time_signature": [4, 4], "bars": 2, "loop": True, "master_volume": 0.9, "tracks": tracks}
    s.update(kw)
    return s


def expected_len(s, sr=44100):
    num, den = s.get("time_signature", [4, 4])
    return round(s["bars"] * num * 4 / den * 60 / s["bpm"] * sr)


def test_environment_has_fluidsynth_and_soundfont():
    assert fluidsynth_path(), "fluidsynth missing"
    sf = find_default_soundfont()
    assert sf is not None and sf.stat().st_size > 10_000_000


def test_real_aliases_cover_requested_instruments():
    for name in ["piano", "strings", "cello", "violin", "harp", "flute", "oboe", "french_horn",
                 "acoustic_guitar", "nylon_guitar", "electric_bass", "choir", "timpani", "drums"]:
        assert name in REAL_INSTRUMENTS
    assert REAL_INSTRUMENTS["drums"][2] is True
    for hit in ["kick", "snare", "hihat_closed", "hihat_open", "ride", "crash", "tom_low", "tom_mid", "shaker"]:
        assert hit in DRUM_HITS


@needs_sf
@pytest.mark.parametrize("inst", ["real:piano", "real:strings", "real:cello", "real:violin", "real:harp",
                                  "real:flute", "real:oboe", "real:french_horn", "real:nylon_guitar",
                                  "real:acoustic_guitar", "real:electric_bass", "real:choir", "real:timpani"])
def test_melodic_real_presets_render(inst):
    s = song([{"instrument": inst, "notes": [["C3", 0, 1], ["E3", 1, 1], ["G3", 2, 2]]}], reverb=0.1)
    a = render_song(s).audio
    assert np.all(np.isfinite(a))
    assert np.max(np.abs(a)) > 0.02, inst
    assert np.max(np.abs(a)) <= 1.0
    assert len(a) == expected_len(s)


@needs_sf
def test_drum_channel_named_hits():
    hits = ["kick", "hihat_closed", "snare", "hihat_open", "kick", "ride", "snare", "crash"]
    s = song([{"instrument": "real:drums", "pattern": hits, "step": 0.5}])
    a = render_song(s).audio
    assert np.max(np.abs(a)) > 0.05
    assert len(a) == expected_len(s)
    # different named hits produce different sounds
    k = render_song(song([{"instrument": "real:drums", "notes": [["kick", 0, 0.5]]}], bars=1)).audio
    c = render_song(song([{"instrument": "real:drums", "notes": [["crash", 0, 0.5]]}], bars=1)).audio
    n = min(len(k), len(c))
    assert not np.allclose(k[:n] / np.abs(k).max(), c[:n] / np.abs(c).max(), atol=1e-3)
    bad = song([{"instrument": "real:cello", "pattern": ["kick", "-", "-", "-"]}])
    errors, _ = check_song(bad, ROOT)
    assert errors  # drum names only valid on kit tracks


@needs_sf
def test_real_render_deterministic():
    s, d = load_song(REAL_DEMOS[1])
    a = render_song(s, d).audio
    b = render_song(json.loads(REAL_DEMOS[1].read_text()), d).audio
    assert np.array_equal(a, b)


@needs_sf
@pytest.mark.parametrize("path", REAL_DEMOS, ids=lambda p: p.stem)
def test_real_demos_loop_clean_stereo_rich(path):
    s, d = load_song(path)
    assert all(t["instrument"].startswith("real:") for t in s["tracks"])
    res = render_song(s, d)
    a = res.audio
    assert np.all(np.isfinite(a))
    assert len(a) == expected_len(s) == res.loop_samples
    assert res.peak <= 1.0 and res.peak > 0.3
    m = seam_metrics(a)
    assert m["ratio"] <= 1.5, m
    # real stereo image (channels not identical)
    assert np.corrcoef(a[:, 0], a[:, 1])[0, 1] < 0.999
    # non-silent and spectrally rich: energy in low, mid and upper-mid bands
    mono = a.mean(1)
    sp = np.abs(np.fft.rfft(mono)) ** 2
    f = np.fft.rfftfreq(len(mono), 1 / res.sample_rate)
    tot = sp.sum()
    for lo, hi in [(30, 200), (200, 1000), (1000, 5000)]:
        assert sp[(f >= lo) & (f < hi)].sum() / tot > 0.005, (path.stem, lo, hi)


@needs_sf
def test_real_tail_wraps_to_loop_start():
    s = song([{"instrument": "real:harp", "notes": [["C4", 7, 1]]}], reverb=0)
    a = render_song(s).audio
    s2 = dict(s, loop=False)
    b = render_song(s2).audio
    head = slice(0, 44100)
    assert np.sqrt(np.mean(a[head] ** 2)) > 1e-3
    assert np.sqrt(np.mean(b[head] ** 2)) < 1e-4


@needs_sf
def test_real_pan_and_humanize():
    left = render_song(song([{"instrument": "real:cello", "pan": -1, "notes": [["C3", 0, 2]]}])).audio
    assert np.max(np.abs(left[:, 0])) > 0.05 and np.max(np.abs(left[:, 1])) < 1e-3
    base = {"instrument": "real:nylon_guitar", "pattern": ["E3", "G3", "B3", "E4"] * 2,
            "humanize": {"timing_ms": 15, "velocity": 0.15, "seed": 1}}
    a = render_song(song([base])).audio
    b = render_song(song([json.loads(json.dumps(base))])).audio
    other = json.loads(json.dumps(base))
    other["humanize"]["seed"] = 2
    c = render_song(song([other])).audio
    assert np.array_equal(a, b) and not np.array_equal(a, c)


@needs_sf
def test_cli_real_demo_render_and_validate(tmp_path):
    v = subprocess.run([sys.executable, "-m", "music_forge", "validate", str(REAL_DEMOS[0]), "--json"],
                       cwd=ROOT, capture_output=True, text=True)
    assert v.returncode == 0, v.stdout + v.stderr
    assert json.loads(v.stdout)["exact_loop_length"]
    r = subprocess.run([sys.executable, "-m", "music_forge", "render", str(REAL_DEMOS[0]),
                        "-o", str(tmp_path / "d.wav"), "--ogg"], cwd=ROOT, capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    assert (tmp_path / "d.wav").exists() and (tmp_path / "d.ogg").exists()


def test_unknown_real_alias_reported():
    errors, _ = check_song(song([{"instrument": "real:kazoo_xyz", "pattern": ["C4"]}]), ROOT)
    assert any("unknown real instrument" in e for e in errors)


def test_instruments_lists_real():
    r = subprocess.run([sys.executable, "-m", "music_forge", "instruments", "--json"],
                       cwd=ROOT, capture_output=True, text=True)
    info = json.loads(r.stdout)
    assert "real:cello" in info["real"] and "kick" in info["drum_hits"]


def test_setup_soundfont_check():
    r = subprocess.run([sys.executable, "-m", "music_forge", "setup-soundfont", "--check"],
                       cwd=ROOT, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
    assert "ready for real:* instruments" in r.stdout


@pytest.mark.parametrize("track", [
    {"notes": [["C9", 0, 1]], "transpose": 12},
    {"notes": [["C0", 0, 1]], "transpose": -24},
    {"chords": ["C"], "octave": 9, "transpose": 5},
])
def test_pitch_outside_midi_range_is_an_error(monkeypatch, track):
    """MIDI only has keys 0-127; anything else used to wrap around and play a completely different note."""
    monkeypatch.setattr(renderer, "fluidsynth_path", lambda: "fluidsynth")
    monkeypatch.setattr(renderer, "find_default_soundfont", lambda *a: Path("any.sf2"))
    monkeypatch.setattr(renderer, "run_fluidsynth", lambda sf, midi, sr: np.zeros((sr, 2)))
    with pytest.raises(MusicError, match="outside the MIDI range"):
        render_song(song([{"instrument": "real:piano", **track}]))
    # the limits themselves are valid
    render_song(song([{"instrument": "real:piano", "notes": [["G8", 0, 1]], "transpose": 12}]))
    render_song(song([{"instrument": "real:piano", "notes": [["C0", 0, 1]], "transpose": -12}]))


def riff_soundfont(body: bytes) -> bytes:
    """A file with a consistent SoundFont header around whatever body is given."""
    return b"RIFF" + struct.pack("<I", len(body) + 4) + b"sfbk" + body


@pytest.mark.parametrize("content, reason", [
    (b"<html>404 Not Found</html>", "not a SoundFont"),
    (b"", "not a SoundFont"),
    (riff_soundfont(b"x" * 4000)[:1000], "truncated"),
])
def test_corrupt_soundfont_is_an_error(tmp_path, monkeypatch, content, reason):
    bad = tmp_path / "bad.sf2"
    bad.write_bytes(content)
    monkeypatch.setattr(soundfont, "fluidsynth_path", lambda: "fluidsynth")
    with pytest.raises(MusicError, match=reason):
        soundfont.run_fluidsynth(bad, b"", 44100)


@pytest.mark.skipif(not fluidsynth_path(), reason="FluidSynth is not installed")
def test_soundfont_that_fluidsynth_cannot_load_is_an_error(tmp_path):
    """Older FluidSynth versions exit 0 and render with another SoundFont, or silence; newer ones exit 1."""
    bad = tmp_path / "bad.sf2"
    bad.write_bytes(riff_soundfont(b"junk" * 1000))
    s = song([{"instrument": "real:piano", "notes": [["C4", 0, 1]]}], soundfont=str(bad))
    with pytest.raises(MusicError, match="could not load the SoundFont"):
        render_song(s)


def run_setup(monkeypatch, folder, served: bytes, sha256: str, *args) -> int:
    """Run setup-soundfont against a local file instead of the real download server."""
    source = folder / "served.bin"
    source.write_bytes(served)
    monkeypatch.setattr(soundfont, "LOCAL_SOUNDFONTS_DIR", folder / "soundfonts")
    monkeypatch.setattr(soundfont, "fluidsynth_path", lambda: "fluidsynth")
    monkeypatch.setattr(soundfont, "soundfont_search_dirs", lambda: [folder / "soundfonts"])
    monkeypatch.delenv("MUSIC_FORGE_SOUNDFONT", raising=False)
    spec = importlib.util.spec_from_file_location("setup_soundfonts", ROOT / "scripts" / "setup_soundfonts.py")
    script = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(script)
    script.SOUND_FONT.update(url=source.as_uri(), license_url=source.as_uri(), sha256=sha256)
    return script.main(list(args))


def test_setup_rejects_download_with_wrong_checksum(tmp_path, monkeypatch, capsys):
    good, other = riff_soundfont(b"good" * 100), riff_soundfont(b"evil" * 100)
    good_sha = hashlib.sha256(good).hexdigest()
    installed = tmp_path / "soundfonts" / "MuseScore_General.sf2"

    assert run_setup(monkeypatch, tmp_path, other, good_sha) == 1
    out = capsys.readouterr().out
    assert "sha256 mismatch" in out and "ready for real" not in out
    assert list((tmp_path / "soundfonts").iterdir()) == [], "a rejected download must not stay on disk"

    assert run_setup(monkeypatch, tmp_path, good, good_sha) == 0
    assert installed.read_bytes() == good

    # a failed --force must not destroy the good file that was already there
    assert run_setup(monkeypatch, tmp_path, other, good_sha, "--force") == 1
    assert installed.read_bytes() == good


def test_setup_replaces_corrupt_installed_soundfont(tmp_path, monkeypatch, capsys):
    good = riff_soundfont(b"good" * 100)
    good_sha = hashlib.sha256(good).hexdigest()
    installed = tmp_path / "soundfonts" / "MuseScore_General.sf2"
    installed.parent.mkdir()
    installed.write_bytes(good[:100])

    assert run_setup(monkeypatch, tmp_path, good, good_sha, "--check") == 1
    assert "truncated" in capsys.readouterr().out
    assert run_setup(monkeypatch, tmp_path, good, good_sha) == 0
    assert installed.read_bytes() == good


def test_setup_says_how_to_get_the_reference_soundfont(tmp_path, monkeypatch, capsys):
    """Linux packages bring their own SoundFont, and then nothing is downloaded: that must not go unnoticed."""
    good = riff_soundfont(b"good" * 100)
    good_sha = hashlib.sha256(good).hexdigest()
    folder = tmp_path / "soundfonts"
    folder.mkdir()
    (folder / "FluidR3_GM.sf2").write_bytes(riff_soundfont(b"other" * 100))

    assert run_setup(monkeypatch, tmp_path, good, good_sha) == 0
    out = capsys.readouterr().out
    assert "FluidR3_GM.sf2" in out and "setup-soundfont --force" in out

    assert run_setup(monkeypatch, tmp_path, good, good_sha, "--force") == 0
    out = capsys.readouterr().out
    assert "soundfont: OK" in out and "MuseScore_General.sf2" in out and "--force" not in out


def test_extracted_windows_release_is_found_without_path(tmp_path, monkeypatch):
    """The README tells Windows users to extract the official zip into %LOCALAPPDATA% and nothing else."""
    exe = tmp_path / "fluidsynth-v2.6.4-win10-x64-cpp11" / "bin" / "fluidsynth.exe"
    exe.parent.mkdir(parents=True)
    exe.write_bytes(b"")
    monkeypatch.delenv("MUSIC_FORGE_FLUIDSYNTH", raising=False)
    monkeypatch.setenv("PATH", "")
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    assert fluidsynth_path() == str(exe)


@needs_sf
def test_notes_the_instrument_cannot_play_are_reported():
    silent_notes = 0
    for inst in ("real:contrabass", "real:choir", "real:piano", "real:drums"):
        for note in ("C3", "C6", "C8"):
            res = render_song(song([{"instrument": inst, "notes": [[note, 0, 1]]}], bars=1))
            silent = np.max(np.abs(res.audio)) < 1e-5
            reported = [w for w in res.warnings if "no sound" in w]
            assert bool(reported) == bool(silent), (inst, note, res.warnings)
            silent_notes += silent
    assert silent_notes, "at least C8 is outside the drum kit"


@needs_sf
def test_silent_note_warning_says_which_notes_and_track(tmp_path, capsys):
    s = song([{"name": "ok", "instrument": "real:piano", "notes": [["C4", 0, 1]]},
              {"name": "beat", "instrument": "real:drums", "notes": [["kick", 0, 1], ["C8", 1, 1], ["C8", 2, 1]]},
              {"name": "off", "instrument": "real:drums", "mute": True, "notes": [["C8", 0, 1]]}])
    warnings = render_song(s).warnings
    assert len(warnings) == 1, warnings
    assert warnings[0].startswith("track[1]") and "2 of 3 notes" in warnings[0] and "C8" in warnings[0]
    assert "real:drums" in warnings[0]

    from music_forge.cli import main
    path = tmp_path / "beat.json"
    path.write_text(json.dumps(s), encoding="utf-8")
    assert main(["validate", str(path)]) == 0
    assert warnings[0] in capsys.readouterr().out


def tiny_soundfont(preset_zones, instrument_zones) -> bytes:
    """A SoundFont with one preset (program 5, bank 0) and one instrument. A zone is a list of (generator, lo, hi)."""
    def chunk(name, data):
        return name + struct.pack("<I", len(data)) + data

    def bags_and_gens(zones):
        bags, gens = b"", b""
        for zone in [*zones, []]:
            bags += struct.pack("<HH", len(gens) // 4, 0)
            gens += b"".join(struct.pack("<HBB", *g) for g in zone)
        return bags, gens + bytes(4)

    pbag, pgen = bags_and_gens(preset_zones)
    ibag, igen = bags_and_gens(instrument_zones)
    phdr = b"".join(struct.pack("<20sHHHIII", name, prog, 0, bag, 0, 0, 0)
                    for name, prog, bag in ((b"tiny", 5, 0), (b"EOP", 0, len(preset_zones))))
    inst = b"".join(struct.pack("<20sH", name, bag) for name, bag in ((b"tiny", 0), (b"EOI", len(instrument_zones))))
    pdta = b"pdta" + b"".join(chunk(n, d) for n, d in (
        (b"phdr", phdr), (b"pbag", pbag), (b"pmod", bytes(10)), (b"pgen", pgen), (b"inst", inst),
        (b"ibag", ibag), (b"imod", bytes(10)), (b"igen", igen), (b"shdr", bytes(46))))
    body = b"sfbk" + chunk(b"LIST", b"INFO" + chunk(b"ifil", struct.pack("<HH", 2, 1))) + \
        chunk(b"LIST", b"sdta" + chunk(b"smpl", bytes(101)) + b"\0") + chunk(b"LIST", pdta)
    return b"RIFF" + struct.pack("<I", len(body)) + body


def test_key_ranges_follow_the_soundfont_zones(tmp_path):
    key, vel, use_instrument, use_sample = 43, 44, 41, 53
    path = tmp_path / "tiny.sf2"
    path.write_bytes(tiny_soundfont(
        [[(key, 20, 90)], [(use_instrument, 0, 0)], [(key, 100, 110), (use_instrument, 0, 0)]],
        [[(vel, 10, 127)], [(key, 0, 60), (use_sample, 0, 0)], [(key, 70, 127), (vel, 1, 50), (use_sample, 0, 0)]]))
    # first zone = defaults for the others; preset and instrument ranges are intersected
    assert sorted(soundfont.key_ranges(path, 5, 0)) == [(20, 60, 10, 127), (70, 90, 1, 50), (100, 110, 1, 50)]
    assert soundfont.key_ranges(path, 6, 0) is None, "FluidSynth picks another preset, so nothing can be said"


@pytest.mark.parametrize("content", [b"", b"RIFF\x04\0\0\0sfbk", b"RIFF\x04\0\0\0DLS ", None])
def test_key_ranges_of_an_unreadable_file_are_unknown(tmp_path, content):
    path = tmp_path / "odd.sf2"
    whole = tiny_soundfont([[(41, 0, 0)]], [[(53, 0, 0)]])
    path.write_bytes(whole[:-120] if content is None else content)
    assert soundfont.key_ranges(path, 5, 0) is None
