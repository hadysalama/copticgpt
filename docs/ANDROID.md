# CopticGPT on Android

Android has a Capacitor test app and an installable web app. The APK embeds its own copy of the interface. The APK, Chrome and installed web apps maintain separate storage. For web testing, use the [staging address](https://copticgpt-test.vercel.app/) consistently.

## Android test app

Use Node.js 24, JDK 21, Android SDK Platform 36 and Build Tools 35.0.0. Build for 64-bit ARM phones or x86-64 emulators running API 24+ with a current Android System WebView. The test app connects to the public staging origin. No provider keys belong in this build.

```sh
npm ci
npm run build:mobile -- --tester
npx cap sync android
cd android
./gradlew :app:assembleDebug :app:assembleDebugAndroidTest :app:testDebugUnitTest :app:lintDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
./gradlew :app:connectedDebugAndroidTest
```

The last two commands require a connected device or emulator. The debug APK uses a development certificate. Keep your original book and model files elsewhere before uninstalling or switching certificates. The app opts out of Android backup and device transfer. [Android backup controls](https://developer.android.com/identity/data/autobackup)

### Native features to check

- **Offline books.** Use **Import library from Files** to choose a trusted `.e5pack` or `.jsonl.gz`. [Android's system document picker](https://developer.android.com/training/data-storage/shared/documents-files) grants access to the selected item. Some providers also offer **Open with CopticGPT** for `.e5pack`. If the provider hides the extension, use the picker inside the app. Opening a file offers it for approval. An opaque identifier restricts reads to the offered file in chunks up to 512 KiB. The app checks the archive before replacing an existing index.
- **Local models.** Use a native Google AI Edge Gallery `.litertlm` package, such as [Gemma 4 E4B](https://huggingface.co/litert-community/gemma-4-E4B-it-litert-lm), up to 4 GiB. Keep enough storage for a private copy and the previously installed model. The Android plugin initializes the candidate before committing the selection. Cancellation leaves the previous model intact. Each question gets a new text-only conversation using two CPU threads and a shared input and output context of 4,096 tokens, or 2,048 below 6 GiB RAM. There is no separate output-token cap. Close other memory-intensive apps or select a smaller model if loading fails. [Google's Android LiteRT-LM guide](https://ai.google.dev/edge/litert-lm/android)
- **Speech.** Device read-aloud uses an installed local Android voice. Add an offline English or Arabic voice in the system speech settings if necessary. Test Stop while the engine initializes, change languages, lock the screen and verify speech stops. Microphone access is requested when you use dictation. Denying access leaves typing available. No camera or broad storage permission is requested.
- **Exports.** Save a DOCX, PPTX, XLSX or skill ZIP through Android’s **Create document** picker. Test cancellation, low space and opening the result. The app accepts generated exports up to 8 MiB. The destination can be a cloud provider if you choose one.

### Android verification scope

The local JVM suite covers accepted filenames and file types, exact sizes, unauthorized and out-of-range reads, invalid model headers and interrupted candidate copies. The Android instrumentation suite checks packaged assets, backup policy, local origin, plugin registration and file URI restrictions. Check the actual Android speech service, permission prompts, provider grants, model loading, cancellation, memory pressure, portrait and landscape layouts, and relaunch in airplane mode on a phone.

The native build packages the English and Arabic Bible and patristic index as plain JSON. Android packaging expands gzip assets and strips the suffix, so a request for a packaged `.json.gz` can fail. Keep the native paths and the instrumentation test aligned.

The Android app pins LiteRT-LM 0.21.0. A Linux ARM64 CPU smoke test of this release with [Qwen3 0.6B dynamic, 343 MB](https://huggingface.co/litert-community/Qwen3-0.6B/blob/8d42ab5f1db14cad987fac57aeb17d070f9e180d/Qwen3-0.6B_dynamic_wi4b32_afp32.litertlm) answered a short Bible question correctly at 2,048 tokens. Peak process memory was about 2 GiB. The host result does not predict an Android phone’s latency or available memory. Confirm larger Gemma models separately on a 64-bit phone. The app requests the YNNPACK CPU backend for models of at least 2 GiB and the standard CPU backend for smaller files.

## Install and prepare the web app for offline use

1. Open the staging address in Chrome. Choose **Menu → Settings → Install CopticGPT**. If Chrome does not offer the browser prompt, use Chrome’s menu and look for **Install app** or **Add to Home screen**. [Browser install prompts depend on eligibility and browser support.](https://web.dev/learn/pwa/installation-prompt)
2. Launch the app from its icon while connected. In Settings, wait for **Study guides ready offline**. The guides are prewritten and included with the app.
3. For local generation, choose **CopticGPT Offline → Download model**. Keep the app open. The verified model and runtime use about 407 MB, plus temporary storage and working memory. Confirm readiness before leaving Wi-Fi. [Offline model details](OFFLINE-MODELS.md)
4. To check the installation, turn off mobile data and Wi-Fi, relaunch and ask a short question. The Web toggle is absent in offline mode. Use **Settings → Remove model** to reclaim space. Keep separate copies of important answers. Browser storage can be cleared or evicted.

## Android browser regression checks

The [isolated test](../tests/android-pwa.cjs) uses Playwright’s Pixel 7 profile on Linux ARM64 Chromium. It mocks the three online answers and the system share targets. It exercises real page assets, the service worker, document generators, shared link decoding and the optional local model. It does not require any project keys.

Run after installing project dependencies. Playwright is a separate test tool. These commands install it in a temporary directory and leave the project lockfile unchanged.

```sh
test_dir=$(mktemp -d)
npm install --prefix "$test_dir" --no-audit --no-fund playwright@1.66.1
"$test_dir/node_modules/.bin/playwright" install chromium
NODE_PATH="$test_dir/node_modules" node tests/android-pwa.cjs
```

Append `--model` to the last command for the real 397 MB Hugging Face download and offline inference. Set `PWA_URL` to another trusted CopticGPT preview to check that release.

### Results on December 25, 2026

Chromium 161 emulated Android 14. The initial 412 × 800 test exposed a staging issue. The Vercel feedback widget intercepted a tap at the center of **Send** on the first chat, even though its visible button sat outside the arrow. The test checks the actual hit target. [Vercel provides a project-level toolbar setting.](https://vercel.com/docs/vercel-toolbar/managing-toolbar) The following checks ran with the toolbar blocked in the test browser.

| Check | Result |
| --- | --- |
| Installation | No Chromium installability errors. Android instructions and manual update check worked. The initial service worker cached 19 assets, with no API responses. |
| Chat and privacy | The four named modes appeared. At widths of 320, 360, 390 and 412 CSS pixels the online controls fit. All three online modes sent their own workflow and the selected Web flag, with prior history excluded by default. The temporary browser stored all three turns locally. The reply thumbnail rendered at 32 CSS pixels. |
| Sharing | Both plain text and link calls retained a user gesture. A fresh page decoded only the selected answer. |
| Files | Real Word, PowerPoint and Excel downloads contained the expected document, presentation and workbook XML. |
| Offline | The verified Qwen3 download survived a disconnected reload. An answer to a short Sixth Hour question took roughly 22 seconds on the test host. The cached logo came from the service worker. No prompt or API request went online. Model removal persisted and a study guide still opened after reload. |

These results measure the web client in emulation. Phone performance, actual home-screen installation, live model reliability and the Android share sheet require separate verification.

## Physical phone checklist

- Try a lower-memory phone and a recent Pixel or Galaxy. Record device, Android version, Chrome version, free storage and whether the app runs in a tab or standalone. Test TalkBack, larger text, dark mode, landscape, Back, the soft keyboard and Arabic input.
- Repeat the 1 John 5:16 patristic question in each online mode. Check progress, early sources, links, Stop, retry and network loss. Record timings and request IDs without private text.
- Send a single share link and plain text to a test target. Open all three file types from Downloads. Inspect Arabic direction, references and long-content pagination. Verify recent chats survive relaunch, history can be disabled and provider keys disappear on reload.
- Interrupt a model download. Check retry, low disk space, backgrounding, thermal limits, airplane mode and cancel during generation. Record cold start, memory, latency and quality for English and Arabic. Verify that unsupported devices keep access to guides.
- Hold a draft open across a staging update. Check for updates, save the draft, reload and confirm the offline app still opens. Verify that the model is either ready or explicitly requests a fresh download.

## Future Android AICore option

The [Chrome Prompt API](https://developer.chrome.com/docs/ai/prompt-api) does not currently expose its foundation model to Android web pages. Installing the PWA does not grant access to Android’s AICore service. The current native runtime uses a model selected from Files. A future integration could also offer the system-managed model.

1. Compare Android SDK requirements before adding a dependency. The project currently supports API 24 and up. [ML Kit direct model access](https://developers.google.com/ml-kit/genai/prompt/android/get-started) requires API 26 or newer and Kotlin 2.0 or newer for Kotlin projects. Evaluate a separate build variant or an explicit minimum version change. A runtime check alone cannot resolve a manifest incompatibility.
2. Implement a [local Capacitor plugin](https://capacitorjs.com/docs/android/custom-code) with narrowly scoped availability, download, prompt and cancellation methods. Register it only in the Android app. Never pass provider keys or network tools through the bridge.
3. Query ML Kit feature status at runtime. Handle unavailable, downloadable, downloading and available states separately. Ask before downloading and show progress. [AICore manages the shared model and hardware support](https://developers.google.com/ml-kit/genai). Device model, RAM, system updates and runtime quotas affect availability. Keep requests interactive and stop cleanly when interrupted.
4. Use the same CopticGPT instructions and only the permitted local context. Validate citations against available guides. Support explicit selection of the downloaded model or guides when Nano is unavailable. Require permission before any online request.
5. Evaluate on actual supported and unsupported phones before choosing defaults. Compare errors, battery use, latency, bilingual comprehension and citation quality against the current offline baseline. Follow the [mobile build notes](MOBILE.md) for later compilation and distribution.
