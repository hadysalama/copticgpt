# Offline model selection for CopticGPT

Reviewed December 25, 2026. **The first offline option is Qwen3 0.6B Q4_K_M.** This keeps the model download below 400 MB and runs on the CPU. The English study guides remain available without a model download.

## Built-in models

Under **Settings → CopticGPT Offline → On-device model**, look for **Apple Intelligence** in the [native iOS app](IOS.md) or **Browser AI** in a browser that exposes the [Prompt API](https://developer.chrome.com/docs/ai/prompt-api). Choose the built-in model to check availability. In the native app, [iOS manages the model](https://developer.apple.com/documentation/foundationmodels/systemlanguagemodel). In a compatible browser, press **Download Browser AI** if setup is needed. The browser manages that download and can reclaim its storage. Do this on Wi-Fi.

These options depend on the device, language and operating system. A Home Screen installation on iPhone runs the web version. For Arabic, try Qwen if a built-in model does not support your language. Each answer uses a fresh local session. Selecting another model or stopping the built-in model leaves imported files in place. There is no cloud fallback in Offline mode.

The [Android app](ANDROID.md) uses local model files. It excludes ML Kit GenAI because [Google's terms](https://developers.google.com/ml-kit/genai-terms) restrict use in applications likely to be accessed by minors.

For browser tests, run `node tests/browser-ai.cjs` against the web build and `node tests/mobile-qa.cjs` against the Tester mobile build. Both simulate the relevant operating-system interfaces. Run `node tests/mobile-gguf.cjs --tail-only` to exercise the final partial write on Chromium and WebKit. For actual offline generation, set `GGUF_FIXTURE` to the pinned Qwen3 0.6B Q4_K_M file and `PWA_DIST` to the mobile build's `dist` directory, then run `node tests/mobile-gguf.cjs --arabic`. These browser tests complement testing on physical devices.

## Choosing a download

Open **Settings → CopticGPT Offline → Offline guide & tools** for recommendations. The 43 pinned downloads include [Gemma 4](../web/src/gemmaCatalog.ts) and the [PocketPal selections](../web/src/pocketCatalog.ts). The four smaller starter models below have been checked separately. Other candidates require a successful compatibility check on the device before replacing a working installation. Published file hashes do not establish that every phone can run every model.

The [Gemma 4 E2B-IT Q3_K_S file](https://huggingface.co/unsloth/gemma-4-E2B-it-GGUF/blob/0314792d7f1f7e229411f620751375812bb9faf2/gemma-4-E2B-it-Q3_K_S.gguf) is 2.45 GB. This browser uses text only. The larger PocketPal package includes the separate vision projector. For a tab with limited browser storage, tap **Save to Files** then **Use from Files**. This verifies the chosen file and runs it directly until reload. Closing that file restores the saved model. Larger native model cards are listed under **More models and device requirements**.

For an iPhone file named `gemma-4-E4B-it.litertlm`, the app checks the first 16 KiB to identify the native package before allocating memory. Keep that package in its original app. Try the [3.22 GB E4B QAT UD-Q2_K_XL GGUF](https://huggingface.co/unsloth/gemma-4-E4B-it-qat-GGUF/blob/8c5a9e4fd5482e2be20fe0bf013b4c262a8f4265/gemma-4-E4B-it-qat-UD-Q2_K_XL.gguf) with **Use from Files** or switch to a smaller model. WebKit on the test machine returned an offline answer from this GGUF. A physical iPhone can have stricter memory limits.

## Starter options

On iPhone or iPad, [install the PWA](IOS.md) and launch it from the Home Screen before downloading. Choose **Settings → CopticGPT Offline → On-device model**. Use **Download model** to install one of these single-file GGUF Q4_K_M conversions from Hugging Face. The download host receives the model request. No inference API key is needed.

| Model | File size | Guidance |
| --- | ---: | --- |
| [Qwen3 0.6B](https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/blob/50968a4468ef4233ed78cd7c3de230dd1d61a56b/Qwen3-0.6B-Q4_K_M.gguf) | 397 MB | Default. Try this first for English and Arabic. |
| [SmolLM2 135M Instruct](https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF/blob/09816acd5d99df7be770d85ea30822623dab342c/SmolLM2-135M-Instruct-Q4_K_M.gguf) | 105 MB | Experimental. This small English model can misstate the guide. |
| [Gemma 3 270M IT](https://huggingface.co/unsloth/gemma-3-270m-it-GGUF/blob/c90975dbd40c0c7b275fefaae758c3415c906238/gemma-3-270m-it-Q4_K_M.gguf) | 253 MB | Experimental. It can produce an empty or unrelated answer. |
| [Gemma 3 1B IT](https://huggingface.co/unsloth/gemma-3-1b-it-GGUF/blob/f0b45be0aac41bd6a100a4b5734cad5f67255bfb/gemma-3-1b-it-Q4_K_M.gguf) | 806 MB | Larger option for devices with more available memory. |

The [download catalog](../web/src/offlineCatalog.ts) pins each conversion to a repository revision, byte length and SHA-256 checksum. All four downloaded files matched their checksums. The original [Qwen](https://huggingface.co/Qwen/Qwen3-0.6B) and [SmolLM2](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct) model cards list Apache 2.0. Review the [Gemma terms](https://ai.google.dev/gemma/terms) for the Google models.

The app keeps one active model. On browsers with writable [origin-private files](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system), it streams model bytes to a file and stores a small pointer in IndexedDB. If file storage is unavailable it uses 4 MiB records in IndexedDB. Existing chunked downloads still work. Choosing another replaces the stored model after successful setup. Canceling a download or rejecting a bad file leaves the previous installation intact. Existing Qwen downloads remain valid when the bundled [wllama](https://github.com/ngxson/wllama) runtime is unchanged. Allow about 10 MB for that runtime and additional space for temporary copies, checksum verification and inference. **Remove model** deletes the installed model independently of chat history. Browser storage can be evicted.

## Bring a compatible file

Choose **Import a GGUF or LiteRT model**, pick a file in the device file chooser, then tap **Import model**. Use trusted publishers and check the exact file against their published checksum and license first. The app checks format and runtime compatibility for user files. It cannot establish their authenticity.

- **PocketPal or another GGUF source.** Select a complete, single-file GGUF v2 or v3 instruction model with a built-in chat template. The app checks the header and attempts a local load in a worker before saving. A browser cannot directly browse another app’s private files. Export an accessible copy to Files first if the source app permits it. No custom JavaScript, split weights, adapters or separate vision projection files are imported.
- **Google LiteRT-LM.** Select a compatible [WebGPU browser model](https://huggingface.co/collections/litert-community/web-llm-models) with the .litertlm extension. This experimental route requires a working service worker, WebGPU and an initial runtime download. Wait for the offline guide cache to finish and reopen the site if needed. Validate GPU support on the actual device. A hosted Model Garden endpoint, Android-only export or arbitrary TensorFlow Lite model cannot be assumed compatible.
- **Device limits.** Each imported file must be under 4 GiB. Available RAM, browser limits, supported architectures and context size can impose lower limits. Imported model files stay on device. Local inference has no automatic switch to a hosted model.

The app supplies one matching study guide and a short extract from the previous offline exchange when available. GGUF inference uses one CPU worker and a 2,048-token context shared between prompt and generation. Inspect the supplied guide before relying on an answer. The source label indicates the material supplied to the model. If a GGUF model returns an empty answer, the app can show a clearly labeled matching guide. The offline runtime cannot search Pinecone, Epignosis or the web.

## Browser checks

Keep the app open during setup. The downloader checks the file as it arrives and writes at most 4 MiB at a time. The app verifies the file size and tests new Gemma downloads in a worker before activating them. A stalled or interrupted transfer retries once from the last byte received. Canceling discards partial data. If the transfer fails twice, start a fresh download.

After building the PWA, run `node tests/offline-download.cjs` using the [Playwright setup](ANDROID.md). Use `--webkit` for WebKit, `--idb` to exercise the fallback store, and `--live` for a real 105 MB SmolLM2 download. Alternatively, set `GGUF_FIXTURE` to a local copy of the pinned SmolLM2 file to exercise a successful resumed transfer. The full test reloads the app offline, generates an answer, checks that a failed replacement preserves the active model, and removes it.

The Chromium 161 Linux ARM64 smoke test used real weights. The first Qwen run answered a short Sixth Hour question in English and Arabic with the network disabled. In the additional GGUF trial, Gemma 3 1B answered “Around noon” in approximately 47 seconds. The two smallest models produced unreliable answers during initial testing. The test also rejected a corrupted local file without losing the active model and accepted a valid imported GGUF across a reload. These are compatibility checks on one host. Apple hardware, mobile memory pressure, performance on other browsers, and theological accuracy still require review.

## Options for larger devices

Test Gemma 4 E2B IT on recent phones and compatible WebGPU browsers, and Qwen3 1.7B as a smaller alternative. The packages below are candidates for further testing, including local imports on supported hardware. Public package sizes do not establish hardware compatibility or theological accuracy.

## Which tools to use

- [Google Cloud Model Garden](https://docs.cloud.google.com/gemini/platform/models/model-garden) helps compare and deploy models. [Google lists Gemma 4 E2B](https://docs.cloud.google.com/gemini/platform/models/open-models/use-gemma) as a small multimodal model. Offline inference uses a device runtime and locally stored weights. A hosted endpoint requires connectivity.
- [Google AI Edge Gallery](https://github.com/google-ai-edge/gallery) is a quick way to test LiteRT models on a phone. The Gallery app requires Android 12 or iOS 17 or newer. Those are the demo app’s requirements.
- [PocketPal AI](https://github.com/a-ghorbani/pocketpal-ai) is a separate React Native app that runs GGUF files through llama.rn and llama.cpp. Its [device recommendations](https://github.com/a-ghorbani/pocketpal-device-rules) put Gemma 4 E2B in the high and flagship tiers on both platforms. Use it to compare models on physical devices. CopticGPT can keep React and Capacitor.

## Candidate downloads

Each link identifies a specific revision. Choose **one** per device. GB is decimal. The browser runtime, temporary files and offline readings take additional space.

| Candidate | Runtime and target | Download | Why try it |
| --- | --- | ---: | --- |
| Gemma 4 E2B IT | LiteRT-LM on Android and iOS | [2.48 GB](https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/c6a1202a829ddd234650c1adaebfa7215c935c8b/gemma-4-E2B-it.litertlm) | One mobile file for both native platforms. |
| Gemma 4 E2B IT | LiteRT-LM.js on WebGPU | [2.39 GB](https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/c6a1202a829ddd234650c1adaebfa7215c935c8b/gemma-4-E2B-it-gpu.litertlm) | Google’s browser guide uses this GPU export. |
| Qwen3 1.7B INT4 | LiteRT-LM, initially test Android | [0.98 GB](https://huggingface.co/litert-community/Qwen3-1.7B/resolve/3e71fdc616e563401dead2e0992fbf39c79390f6/Qwen3-1.7B_dynamic_wi4b32_afp32.litertlm) | [4,096-token context](https://huggingface.co/litert-community/Qwen3-1.7B). Disable thinking for short answers. Test the same file on iOS before offering it there. |
| Qwen3 1.7B Q4_K_M | PocketPal or llama.cpp on phones | [1.11 GB](https://huggingface.co/unsloth/Qwen3-1.7B-GGUF/resolve/d7f544eead698dbd1f15126ef60b45a1e1933222/Qwen3-1.7B-Q4_K_M.gguf) | [Unsloth’s GGUF conversion](https://huggingface.co/unsloth/Qwen3-1.7B-GGUF) lets reviewers try the smaller model in a standalone app. |
| Qwen3 1.7B Q4 | WebLLM on WebGPU | [0.98 GB package](https://huggingface.co/mlc-ai/Qwen3-1.7B-q4f16_1-MLC/tree/80b3abcec6c3b3f5355dc0cc99cc4fb578f192bc) | [WebLLM’s configuration](https://github.com/mlc-ai/web-llm/blob/main/src/config.ts) estimates 2,037 MB of video memory for this variant. It also needs the matching runtime and WASM library. |

[Gemma 4](https://gemma.ai/models/gemma-4/model-card/) reports support for over 35 languages and exposure to over 140 during pretraining. [Google describes an E2B language tutor](https://deepmind.google/models/gemma/gemmaverse/betterspeak/) that includes Arabic. [Qwen3](https://qwenlm.github.io/blog/qwen3/) explicitly lists Standard and Egyptian Arabic among 119 languages and dialects. Test English questions over Arabic sources and the reverse. Treat Coptic and specialized theological terms as unverified until fluent readers check the answers.

## Testing the larger models

1. Use a Capacitor plugin to call the [Kotlin API](https://developers.google.com/edge/litert-lm/android) and [Swift API](https://developers.google.com/edge/litert-lm/swift) with a private file path. Stream tokens back to React. Keep multi-gigabyte buffers outside the JavaScript bridge. The [LiteRT-LM release overview](https://developers.google.com/edge/litert-lm/overview) labels Kotlin stable and Swift and JavaScript early preview. Pin tested versions.
2. On the web, verify a WebGPU adapter and [estimate storage](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/estimate) before offering a download. Cache the weights, tokenizer, application assets and WASM runtime. [LiteRT-LM.js](https://developers.google.com/edge/litert-lm/js) accepts a local Blob or stream and supports a local WASM directory. Check for [storage eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) on launch.
3. Display the download size and source, get permission, support cancellation and deletion, and verify the file length and SHA-256 against the pinned repository metadata before activation. Keep model downloads out of the normal app update. Allow room for the old and new files during an update.
4. For a first test, use recent phones with 8 GB RAM or more for Gemma and include a 6 GB test device for Qwen. These are test targets. Available RAM, GPU buffers, context length and OS limits determine whether a session succeeds. The [Gemma runtime measurements](https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm) report CPU decoding of 46.9 tokens/s on a Galaxy S26 Ultra and 25 on an iPhone 17 Pro. Measure memory and latency on the actual devices before setting requirements.
5. Search only local, distribution-cleared study notes or explicitly downloaded reading packs. Start with two short passages, a 2,048-token total context and no separate output ceiling. Keep source IDs and page references outside the model. Reject unknown citations, show references only when an answer cannot be supported, and never switch silently to Pinecone or an online model.

## Release checks

Run the [six bilingual cases](MODEL-SELECTION.md#bilingual-test-for-the-application) with the same passages on each device. Repeat with airplane mode enabled after a cold restart. Check missing evidence, incorrect citations, right-to-left rendering, interrupted downloads, deletion, low memory and an unavailable GPU. Record first-token time, peak memory and performance after five consecutive answers. Confirm offline questions, history and excerpts produce no outbound requests.

The [Gemma 4](https://gemma.ai/models/gemma-4/model-card/) and [Qwen3 1.7B](https://huggingface.co/Qwen/Qwen3-1.7B) model cards specify Apache 2.0. When redistributing, include the [license](https://www.apache.org/licenses/LICENSE-2.0), preserve applicable attribution and notices, and identify modified files. Check each runtime and conversion package’s notices separately. Review rights for each commentary or translation before packaging it for offline use.
