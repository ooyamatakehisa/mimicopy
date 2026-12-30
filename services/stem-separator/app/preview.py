from __future__ import annotations

import wave
from contextlib import contextmanager
from pathlib import Path
from typing import Callable, Iterator

import numpy as np


PreviewWriter = Callable[[np.ndarray, np.ndarray, np.ndarray], None]


@contextmanager
def mixer_preview(
    output_path: Path, frames: int, sample_rate: int
) -> Iterator[PreviewWriter | None]:
    """Append finalized frames only. The WAV header declares the full timeline."""
    path = output_path.with_name(f".{output_path.name}.preview.wav")
    if not 0 < frames <= sample_rate * 7200:
        yield None
        return

    try:
        path.unlink(missing_ok=True)
        stream = path.open("xb")
    except OSError as error:
        print(f"Preview unavailable: {error}", flush=True)
        yield None
        return

    try:
        with stream, wave.open(stream, "wb") as wav:
            wav.setparams((6, 2, sample_rate, frames, "NONE", "not compressed"))
            enabled = True

            def append(original: np.ndarray, stem: np.ndarray, rest: np.ndarray) -> None:
                nonlocal enabled
                if not enabled:
                    return
                # Same stereo pairs and ordering as the completed mixer.
                channels = np.column_stack((original, stem.T, rest.T))
                pcm = np.clip(np.rint(channels * 32768), -32768, 32767)
                try:
                    wav.writeframesraw(pcm.astype("<i2").tobytes())
                    stream.flush()
                except OSError as error:
                    enabled = False
                    path.unlink(missing_ok=True)
                    print(f"Preview disabled: {error}", flush=True)

            yield append
    finally:
        path.unlink(missing_ok=True)
