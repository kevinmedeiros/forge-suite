"""Command line interface: python3 -m music_forge <command> ..."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

from . import __version__
from .renderer import (check_song, load_song, ogg_available, render_song, seam_metrics, write_ogg,
                       write_wav)
from .samples import BUNDLED_SAMPLES_DIR, sample_manifest
from .soundfont import fluidsynth_path
from .synth import SYNTH_PRESETS
from .theory import MusicError, beats_per_bar


def _render(args) -> int:
    song, song_dir = load_song(args.song)
    res = render_song(song, song_dir)
    out = Path(args.output) if args.output else Path("out") / (Path(args.song).stem + ".wav")
    if out.suffix.lower() == ".ogg":
        write_ogg(out, res.audio, res.sample_rate)
    else:
        write_wav(out, res.audio, res.sample_rate)
    written = [out]
    if args.ogg and out.suffix.lower() != ".ogg":
        written.append(write_ogg(out.with_suffix(".ogg"), res.audio, res.sample_rate))
    peak = res.peak
    for w in res.warnings:
        print(f"warning: {w}", file=sys.stderr)
    if peak > 1.0:
        print(f"warning: peak {peak:.3f} > 1.0, output clipped; lower master_volume or track volumes",
              file=sys.stderr)
    seam = seam_metrics(res.audio) if res.loop else None
    for p in written:
        msg = f"wrote {p}  {res.duration:.3f}s  {len(res.audio)} samples @ {res.sample_rate} Hz  peak {peak:.3f}"
        if res.loop:
            msg += f"  loop={'yes' if len(res.audio) == res.loop_samples else 'NO'}  seam_ratio={seam['ratio']:.2f}"
        print(msg)
    return 0


def _validate(args) -> int:
    report: dict = {"song": str(args.song)}
    try:
        song, song_dir = load_song(args.song)
    except MusicError as ex:
        print(f"ERROR: {ex}")
        return 1
    errors, warnings = check_song(song, song_dir)
    report["errors"] = errors
    report["warnings"] = warnings
    if not errors:
        try:
            res = render_song(song, song_dir)
        except MusicError as ex:
            errors.append(str(ex))
            res = None
        if res is not None:
            warnings = list(res.warnings)  # already includes everything check_song reported
            sr = res.sample_rate
            bpm = float(song.get("bpm", 120))
            expected_s = int(song["bars"]) * beats_per_bar(song.get("time_signature", [4, 4])) * 60.0 / bpm
            peak = res.peak
            seam = seam_metrics(res.audio)
            report.update({
                "sample_rate": sr,
                "loop": res.loop,
                "expected_loop_seconds": round(expected_s, 6),
                "expected_loop_samples": res.loop_samples,
                "rendered_samples": int(len(res.audio)),
                "rendered_seconds": round(res.duration, 6),
                "exact_loop_length": (len(res.audio) == res.loop_samples) if res.loop else None,
                "peak": round(peak, 4),
                "peak_dbfs": round(20 * np.log10(peak), 2) if peak > 0 else None,
                "rms": round(float(np.sqrt(np.mean(res.audio ** 2))), 4),
                "finite": bool(np.all(np.isfinite(res.audio))),
                "seam": {k: round(v, 5) for k, v in seam.items()} if res.loop else None,
                "track_peaks": {k: round(v, 4) for k, v in res.track_peaks.items()},
            })
            if peak > 1.0:
                errors.append(f"clipping: peak {peak:.3f} > 1.0; lower master_volume/track volumes")
            elif peak > 0.98:
                warnings.append(f"clipping risk: peak {peak:.3f} is very close to 1.0")
            elif peak < 0.05:
                warnings.append(f"very quiet render: peak {peak:.3f}")
            if res.loop and len(res.audio) != res.loop_samples:
                errors.append("loop length mismatch")
            if res.loop and seam["ratio"] > 1.5 and seam["seam_jump"] > 0.01:
                warnings.append(f"possible click at loop seam (seam jump {seam['seam_jump']:.4f} vs typical "
                                f"{seam['typical_jump_p999']:.4f})")
            if peak == 0:
                warnings.append("render is silent: check patterns/volumes")
            report["warnings"] = warnings
    report["ok"] = not errors
    if args.json:
        print(json.dumps(report, indent=2, ensure_ascii=False))
    else:
        for e in report["errors"]:
            print(f"ERROR: {e}")
        for w in report["warnings"]:
            print(f"warning: {w}")
        if "rendered_samples" in report:
            print(f"duration: {report['rendered_seconds']}s ({report['rendered_samples']} samples @ "
                  f"{report['sample_rate']} Hz)")
            if report["loop"]:
                print(f"loop: exact length {'OK' if report['exact_loop_length'] else 'MISMATCH'} "
                      f"(expected {report['expected_loop_samples']} samples = {report['expected_loop_seconds']}s)")
                print(f"seam: jump {report['seam']['seam_jump']} vs typical p99.9 slope "
                      f"{report['seam']['typical_jump_p999']} (ratio {report['seam']['ratio']})")
            print(f"peak: {report['peak']} ({report['peak_dbfs']} dBFS), rms {report['rms']}")
        print("OK" if report["ok"] else "FAILED")
    return 0 if report["ok"] else 1


def _instruments(args) -> int:
    man = sample_manifest()
    synths = ["synth:" + p for p in SYNTH_PRESETS]
    samples = []
    for p in sorted(BUNDLED_SAMPLES_DIR.glob("*.wav")):
        meta = man.get(p.stem, {})
        samples.append({"instrument": f"samples/{p.name}", "root": meta.get("root", "C4"),
                        "type": meta.get("type", "melodic"), "license": meta.get("license", "CC0-1.0")})
    from .soundfont import REAL_INSTRUMENTS, DRUM_HITS, find_default_soundfont, fluidsynth_path as _fp
    sf = find_default_soundfont()
    info = {
        "real": ["real:" + k for k in sorted(REAL_INSTRUMENTS)],
        "drum_hits": sorted(DRUM_HITS),
        "default_soundfont": str(sf) if sf else None,
        "synths": synths,
        "samples": samples,
        "soundfont": {"syntax": "soundfont:/path/to/file.sf2 (+ track 'program', 'bank', 'drum')",
                      "fluidsynth_installed": bool(fluidsynth_path())},
        "ogg_export": ogg_available(),
    }
    if args.json:
        print(json.dumps(info, indent=2))
        return 0
    print("REAL recorded instruments (SoundFont via FluidSynth) - recommended default:")
    names = sorted(REAL_INSTRUMENTS)
    for i in range(0, len(names), 6):
        print("  " + "  ".join("real:" + n for n in names[i:i + 6]))
    print("  drum hits for real:drums / real:orchestra_drums:")
    hits = sorted(DRUM_HITS)
    for i in range(0, len(hits), 8):
        print("    " + "  ".join(hits[i:i + 8]))
    print(f"  default SoundFont: {sf or 'NOT FOUND (run: python3 -m music_forge setup-soundfont)'}")
    print(f"  fluidsynth: {'installed' if _fp() else 'NOT installed'}")
    print()
    print("Optional synth presets (only for retro/chiptune when explicitly requested):")
    for s in synths:
        print(f"  {s}")
    print("Bundled samples (pitch-shifted to the note; drums use 'x' or any note):")
    for s in samples:
        print(f"  {s['instrument']:<28} root {s['root']:<4} {s['type']:<8} {s['license']}")
    print(f"Custom SoundFont file: soundfont:/path/file.sf2 (+ 'program', 'bank', 'drum')")
    print(f"OGG export backend: {info['ogg_export']}")
    return 0


def _setup(args) -> int:
    import runpy
    script = Path(__file__).resolve().parent.parent / "scripts" / "setup_soundfonts.py"
    argv = [a for a, on in (("--check", args.check), ("--force", args.force)) if on]
    sys.argv = [str(script)] + argv
    try:
        runpy.run_path(str(script), run_name="__main__")
    except SystemExit as ex:
        return int(ex.code or 0)
    return 0


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(prog="music_forge", description="Music Forge: JSON songs -> WAV/OGG loops")
    ap.add_argument("--version", action="version", version=f"music-forge {__version__}")
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("render", help="render a song JSON to WAV (and optionally OGG)")
    r.add_argument("song")
    r.add_argument("-o", "--output", help="output path (.wav or .ogg). Default: out/<song>.wav")
    r.add_argument("--ogg", action="store_true", help="also write an .ogg next to the WAV")
    r.set_defaults(func=_render)
    v = sub.add_parser("validate", help="check schema, samples, clipping risk and loop length")
    v.add_argument("song")
    v.add_argument("--json", action="store_true", help="machine-readable report")
    v.set_defaults(func=_validate)
    i = sub.add_parser("instruments", help="list synth presets and bundled samples")
    i.add_argument("--json", action="store_true")
    i.set_defaults(func=_instruments)
    st = sub.add_parser("setup-soundfont", help="check/install FluidSynth and download a real-instrument SoundFont")
    st.add_argument("--check", action="store_true", help="only report status")
    st.add_argument("--force", action="store_true", help="download again")
    st.set_defaults(func=_setup)
    return ap


def main(argv=None) -> int:
    args = build_parser().parse_args(argv)
    try:
        return args.func(args)
    except MusicError as ex:
        print(f"ERROR: {ex}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
