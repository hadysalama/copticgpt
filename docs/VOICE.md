# Voice in CopticGPT

Open **Settings → Voice** or tap the microphone in the question box. Set up downloads in the browser or installed app where you plan to use them. Stay online through setup. Playback and dictation can then run in airplane mode while the browser retains the files.

| Choice | Web download | Native app download | Best use |
| --- | ---: | ---: | --- |
| Device voice | None | None | Quick reading in any language with an installed local voice, including Arabic |
| Whisper Tiny | 67 MB | 44 MB | Multilingual dictation. Choose automatic detection, English or Arabic |
| Piper · Kathleen | 88 MB | 64 MB | Fast English neural playback |
| Kokoro · Heart | 117 MB | 93 MB | More natural English playback on a device with enough memory |

Sizes are rounded up in decimal MB. The native builds already include the verified runtime. A web download includes it the first time. Downloads share the speech engine and both English voices share a pronunciation library. Installing all three adds about **224 MB** on the web or **200 MB** inside a native build before storage overhead. The device needs additional memory while running a model. Try the device voice first on older phones. Neural voices may take several seconds to load before the first sentence. Playback starts as each segment is generated.

## Dictate a question

1. Download **Whisper** once. Choose the spoken language if automatic detection misses short phrases.
2. Tap the microphone and allow access. Speak when **Listening** appears. Tap **Done** or wait for the 90-second stop. Tap **×** to discard the recording. Switching away from the app also cancels dictation.
3. Review the draft. Check names, Bible references and any Arabic or Coptic terms. Correct the words, then tap **Send** when ready.

The microphone closes before transcription. The app processes the recording in memory and adds the words to the draft. Sending the draft in an online mode shares the text with the configured chat service. Choose **CopticGPT Offline** with an installed chat model for an entirely local conversation.

## Listen to an answer

Tap the speaker under an answer. You can pause, resume or stop. Set **Playback speed** in Voice. The last English voice you download becomes the preferred one. You can switch back to a local device voice there. For Arabic and other languages, install a matching speech voice in system settings. The native apps select installed offline voices. Pausing a device voice and resuming restarts the current phrase. The browser lists only voices it identifies as local. Some platforms do not expose installed voices to the browser.

If setup fails, check free space and reopen the app online. Retrying reuses verified files. **Remove downloaded voices and dictation** clears completed and partial voice downloads, leaving your chat models, books and device voices alone.

## Implementation and checks

- The browser captures microphone samples in a silent AudioWorklet. The recognition worker uses mono 16 kHz audio. No remote inference, cloud speech API, API key or audio upload is involved.
- Only an explicit download fetches the selected assets. The manifest in `web/src/voiceAssets.json` pins byte sizes, revisions and SHA-256 hashes. The service worker serves fixed local paths from a separate cache and rechecks executable files before use. A missing voice file fails locally.
- Native builds package their executable files and keep verified model data in IndexedDB blocks. They can reopen these files without a service worker. Web downloads require HTTPS or localhost, a working service worker and Cache Storage. Both paths need WebAssembly SIMD and Web Audio for neural models. [WebKit added SIMD in Safari 16.4](https://webkit.org/blog/13966/webkit-features-in-safari-16-4/). Dictation also requires microphone permission and AudioWorklet. Use a production build to check offline operation.
- [OpenAI Whisper](https://github.com/openai/whisper) runs with the [multilingual Tiny ONNX files](https://huggingface.co/onnx-community/whisper-tiny). English voices use [Piper Kathleen](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/kathleen/low/MODEL_CARD) and [Kokoro 82M](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX). The local runtime uses [Transformers.js](https://huggingface.co/docs/transformers.js/en/custom_usage), [ONNX Runtime Web](https://onnxruntime.ai/docs/get-started/with-javascript/web.html) and [phonemizer](https://github.com/xenova/phonemizer.js).

Run `node --test tests/voice.test.ts` for asset and audio checks. For browser verification, install Playwright with the browser you want to test, run `npm run build`, then run `node tests/voice-qa.cjs --live`. Add `--webkit` to use WebKit or `--kokoro` to test Kokoro. The test uses pinned downloads and a simulated microphone. It checks offline reload, neural audio, playback controls, denied microphone access, cancellation, transcription into an existing draft and file removal. To avoid remote downloads, omit `--live` and set `VOICE_FIXTURES` to a folder containing the original remote files at their manifest paths.

Run `npm run build:mobile -- --tester` then `node tests/voice-qa.cjs --mobile --live` to test the bundled runtime. The mobile test blocks service workers, removes access to Cache Storage and denies remote requests after installation. A physical device is needed to verify the installed voice engine, microphone and audio routing.
