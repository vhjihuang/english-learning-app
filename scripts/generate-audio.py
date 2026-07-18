#!/usr/bin/env python3
import argparse
import json
import shutil
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np
from kokoro_onnx import Kokoro


def learning_items(scenario: dict) -> list[tuple[str, str]]:
    expressions = [(item["id"], item["text"]) for item in scenario["expressions"]]
    read_aloud = [
        (item["id"], item["sampleAnswer"])
        for item in scenario["exercises"]
        if item["type"] == "output" and item["mode"] == "read_aloud"
    ]
    return expressions + read_aloud


def write_mp3(kokoro: Kokoro, text: str, output: Path, voice: str, speed: float) -> None:
    audio, sample_rate = kokoro.create(text, voice=voice, speed=speed, lang="en-us")
    pcm = (np.clip(audio, -1, 1) * 32767).astype("<i2")
    with tempfile.NamedTemporaryFile(suffix=".wav") as wav_file:
        with wave.open(wav_file.name, "wb") as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(sample_rate)
            wav.writeframes(pcm.tobytes())
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-i",
                wav_file.name,
                "-ac",
                "1",
                "-ar",
                str(sample_rate),
                "-codec:a",
                "libmp3lame",
                "-b:a",
                "64k",
                str(output),
            ],
            check=True,
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate static MP3 audio for one scenario.")
    parser.add_argument("scenario", type=Path)
    parser.add_argument("--model", required=True, type=Path)
    parser.add_argument("--voices", required=True, type=Path)
    parser.add_argument("--output-dir", required=True, type=Path)
    parser.add_argument("--voice", default="af_heart")
    parser.add_argument("--speed", type=float, default=0.9)
    parser.add_argument("--overwrite", action="store_true")
    args = parser.parse_args()

    if shutil.which("ffmpeg") is None:
        parser.error("ffmpeg is required to encode MP3 files")
    if not args.model.is_file() or not args.voices.is_file():
        parser.error("--model and --voices must point to downloaded model files")

    scenario = json.loads(args.scenario.read_text(encoding="utf-8"))
    items = learning_items(scenario)
    args.output_dir.mkdir(parents=True, exist_ok=True)
    existing = [args.output_dir / f"{item_id}.mp3" for item_id, _ in items]
    if not args.overwrite and any(path.exists() for path in existing):
        parser.error("audio already exists; pass --overwrite to replace it")

    kokoro = Kokoro(str(args.model), str(args.voices))
    for item_id, text in items:
        write_mp3(kokoro, text, args.output_dir / f"{item_id}.mp3", args.voice, args.speed)


if __name__ == "__main__":
    main()
