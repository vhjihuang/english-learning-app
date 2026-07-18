# Greeting audio

These files are development-time TTS output committed as static web assets.

For the reproducible generation command, see [the audio generation guide](../README.md).

- Generator: [`kokoro-onnx` 0.5.0](https://github.com/thewh1teagle/kokoro-onnx), MIT
- Model: [`onnx-community/Kokoro-82M-v1.0-ONNX`](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX), Apache-2.0
- Model file: `kokoro-v1.0.int8.onnx`, SHA-256 `fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478`
- Voice and speed: `af_heart`, `0.9`
- Output: mono 24 kHz MP3, 64 kbit/s
- Text source: published expressions in `data/scenarios/greeting.json`

The model and Python generation environment are not shipped with the app. The browser Web Speech API remains the playback fallback.
