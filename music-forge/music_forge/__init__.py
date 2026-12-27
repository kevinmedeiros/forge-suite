"""Music Forge: deterministic procedural music renderer driven by JSON songs."""
__version__ = "1.0.0"

from .renderer import render_song, load_song, write_wav, write_ogg, check_song  # noqa: F401
from .theory import MusicError  # noqa: F401
