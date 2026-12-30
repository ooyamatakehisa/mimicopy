import wave
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import Mock, patch

import numpy as np

from app.preview import mixer_preview
from app.separator import CHUNK_SAMPLES, SAMPLE_RATE, StemSeparator


class PreviewTest(TestCase):
    def test_streams_complete_stereo_pairs_with_a_stable_duration(self) -> None:
        with TemporaryDirectory() as directory:
            output = Path(directory) / "test.mp3"
            preview = output.with_name(".test.mp3.preview.wav")
            audio = np.arange(12, dtype=np.float32).reshape(2, 6) / 16
            with mixer_preview(output, 2, SAMPLE_RATE) as append:
                assert append is not None
                for index in range(2):
                    row = audio[index : index + 1]
                    append(row[:, :2], row[:, 2:4].T, row[:, 4:].T)
                    with wave.open(str(preview), "rb") as wav:
                        self.assertEqual(wav.getnframes(), 2)
                        self.assertEqual(wav.getnchannels(), 6)
                        self.assertEqual(wav.getframerate(), SAMPLE_RATE)
                        samples = np.frombuffer(wav.readframes(2), dtype="<i2")
                        np.testing.assert_array_equal(
                            samples, audio[: index + 1].ravel() * 32768
                        )
            self.assertFalse(preview.exists())

    def test_removes_partial_preview_on_failure(self) -> None:
        with TemporaryDirectory() as directory:
            output = Path(directory) / "test.mp3"
            with self.assertRaisesRegex(RuntimeError, "inference failed"):
                with mixer_preview(output, 2, SAMPLE_RATE) as append:
                    assert append is not None
                    append(np.zeros((1, 2)), np.zeros((2, 1)), np.zeros((2, 1)))
                    raise RuntimeError("inference failed")
            self.assertEqual(list(Path(directory).iterdir()), [])

    def test_publishes_only_final_samples_across_irregular_last_overlap(self) -> None:
        separator = StemSeparator.__new__(StemSeparator)
        separator.overlap = 0.25
        audio = np.zeros((8 * SAMPLE_RATE, 2), dtype=np.float32)
        chunks = []
        # Give each segment distinct values so a premature fade-out is visible.
        part = np.ones((2, CHUNK_SAMPLES), dtype=np.float32)
        audio.fill(0.1)
        separator.window = np.ones(1)
        real, imag = Mock(), Mock()
        real.get_any_name.return_value = "out_spec_real"
        imag.get_any_name.return_value = "out_spec_imag"
        spectra = np.ones((1, 6, 1), dtype=np.float32)
        separator.compiled = Mock(return_value={real: spectra, imag: spectra})
        with (
            patch("app.separator.stft_stereo", return_value=spectra),
            patch("app.separator.istft_target", side_effect=[
                part, -part, part * 2, -part * 2, part * 3, -part * 3,
            ]),
        ):
            stem, rest = separator._separate_target_and_remainder(
                audio,
                "guitar",
                on_preview=lambda source, target, remainder: chunks.append(
                    (len(source), target.copy(), remainder.copy())
                ),
            )
        self.assertEqual([n for n, _, _ in chunks], [3 * SAMPLE_RATE, SAMPLE_RATE, 4 * SAMPLE_RATE])
        np.testing.assert_array_equal(np.hstack([c[1] for c in chunks]), stem)
        np.testing.assert_array_equal(np.hstack([c[2] for c in chunks]), rest)
