# Static audio generation

The browser only receives MP3 files. Generate them in a temporary Python environment; do not add models or Python dependencies to the project.

```bash
python3 -m venv /private/tmp/kokoro-tts
/private/tmp/kokoro-tts/bin/pip install 'kokoro-onnx==0.5.0'
mkdir -p /private/tmp/kokoro-model-v1
curl -L -o /private/tmp/kokoro-model-v1/kokoro-v1.0.onnx https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx
curl -L -o /private/tmp/kokoro-model-v1/voices-v1.0.bin https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
/private/tmp/kokoro-tts/bin/python scripts/generate-audio.py data/scenarios/dining.json --model /private/tmp/kokoro-model-v1/kokoro-v1.0.onnx --voices /private/tmp/kokoro-model-v1/voices-v1.0.bin --output-dir public/audio/dining
```

Run the same command for another published scenario by replacing the scenario and output directory. The default voice is `af_heart` at speed `0.9`; output is mono MP3 at the model sample rate and 64 kbit/s. Verify the generated files and commit them with the content they cover. Remove the temporary environment and model files after generation.
