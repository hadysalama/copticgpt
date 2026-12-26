# CopticGPT on iPhone and iPad

The native app bundles the web interface in Capacitor and adds iOS document handling, local speech synthesis, a LiteRT-LM engine and optional access to Apple’s on-device language model. Safari, Home Screen installations and the native app can each keep a separate library, chat history and model. Use the [staging address](https://copticgpt-test.vercel.app/) consistently for browser tests.

## Build the native app

Use an Apple Silicon Mac with Xcode 26 or newer, a matching iOS Simulator runtime and Node.js 24. The Xcode target supports iOS 15.4 and later. Use iOS 16.4 or newer for WebAssembly SIMD features such as neural dictation. Earlier versions use a bundled decoder for compressed libraries and shared answers. See the [Capacitor setup guide](https://capacitorjs.com/docs/v8/getting-started/environment-setup) and [Apple’s Xcode requirements](https://developer.apple.com/support/xcode/).

### One-command Simulator check

Use a native arm64 terminal with full Xcode selected, npm and Python 3.9 or newer. From the repository root, run the following command on the branch you want to test.

```sh
./scripts/ios-simulator.sh
```

The script builds an unsigned Debug app against the public [Epignosis test service](https://copticgpt-test.vercel.app/). It works in a temporary directory, installs dependencies from `package-lock.json`, runs the mobile and voice tests, rebuilds the web assets and syncs Capacitor. The temporary Swift package lock pins Capacitor and LiteRT-LM. Allow internet access for package and verified runtime downloads. No API keys, Apple account, signing certificate, GitHub workflow or change to the default branch is required.

The script checks the app ID, Simulator platform, arm64 binaries and embedded framework. It runs `scripts/verify-mobile.py` against the packaged assets before saving a new `ios/App/output/Tester.*/ios-simulator.zip`. The archive contains a Simulator app. Physical iPhone installs need a separate signed build.

To install and open the verified app, start an iPhone or iPad Simulator first and run `./scripts/ios-simulator.sh --launch`. This replaces any existing CopticGPT app on that Simulator and restarts it. If several simulators are running, use `xcrun simctl list devices booted` and pass the chosen device ID after `--launch`. The script never boots or erases a simulator. Without `--launch`, it leaves all simulators alone.

### Manual Xcode build

To inspect or debug the project directly in your working copy, run these commands from the repository root.

```sh
npm ci
npm run build:mobile -- --tester
npx cap sync ios
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath ios/DerivedData \
  ARCHS=arm64 CODE_SIGNING_ALLOWED=NO build
```

Run `npx cap open ios` to select a Simulator in Xcode. A physical device also needs development signing. The origin is public build configuration. Keep all service credentials on the server. Epignosis accepts the app’s `capacitor://localhost` origin. The app uses HTTPS for online questions and requires no App Transport Security exception.

The app target pins [LiteRT-LM 0.21.0](https://github.com/google-ai-edge/LiteRT-LM/releases/tag/v0.21.0) at [a38b9962](https://github.com/google-ai-edge/LiteRT-LM/blob/a38b9962f8f24a65b23d2d870770e43d7da2c8f6/Package.swift). Its Swift tools requirement is 5.9 and its minimum iOS version is 15.0. The binary includes arm64 device and arm64 Simulator slices. Intel Simulator builds are unsupported. Keep this dependency in the Xcode project because Capacitor regenerates the local CapApp-SPM manifest during sync.

Google built both slices with SDK 27.0. Prefer Xcode 27 for the first device check. Swift Package Manager should embed the dynamic framework. After the Simulator build, verify that the app contains the binary and lists its runtime dependency.

```sh
app=ios/DerivedData/Build/Products/Debug-iphonesimulator/App.app
test -f "$app/Frameworks/CLiteRTLM.framework/CLiteRTLM"
xcrun otool -L "$app/App" "$app/Frameworks/CLiteRTLM.framework/CLiteRTLM"
```

When Xcode puts debug code in a separate library, also run `xcrun otool -L "$app/App.debug.dylib"`. Look for `@rpath/CLiteRTLM.framework/CLiteRTLM` in the app’s dependencies. The device slice weak-links CoreAI. Local CPU inference uses LiteRT-LM.

## Test the native features

- **Coptic reading.** In airplane mode open **Offline tools** and compare 1 John 5:16 in English, Arabic and Coptic. Check that the Coptic line begins with ⲈϢⲰⲠ and the letters appear without placeholder squares. Try a [Coptic keyword search](OFFLINE-BIBLE.md) with no local model installed.

- **Google AI Edge Gallery models.** Make a trusted CPU-compatible `.litertlm` file available locally in Files. In **CopticGPT Offline**, select **Google AI Edge Gallery · LiteRT** and **Choose .litertlm from Files**. Try the standard [Gemma 4 E4B](https://huggingface.co/litert-community/gemma-4-E4B-it-litert-lm) file `gemma-4-E4B-it.litertlm`. If memory is limited, try [E2B](https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm). WebGPU and accelerator-specific builds can be incompatible. The app cannot read Gallery’s private downloads directly. A file stored only in the cloud may require a provider download first.
- **Installation and privacy.** Leave room for the new file and the current installation during replacement. The native picker accepts a single file under 4 GiB. The app checks the file header, reads model metadata and opens a test conversation before switching. Use trusted sources because this check cannot establish a file’s provenance. The app protects its private model folder and excludes it from backup. The original stays in Files. Test a canceled replacement, an invalid file, removal and a cold launch in airplane mode.
- **Local answers.** Ask a short English question and an Arabic question, stop a reply, then background and reopen the app. Each generation uses a fresh text conversation via the [Swift CPU API](https://developers.google.com/edge/litert-lm/swift). Context includes the instructions, question, evidence and reply. It is normally 4,096 tokens and drops to 2,048 on devices with less than 4 GiB of RAM or after an initialization failure. A smaller model context takes precedence. There is no separate reply cap. Backgrounding or memory pressure requests cancellation and engine unload. A large model can still exceed a phone’s working memory.
- **Private libraries.** Open one local `.e5pack` from Files on a cold launch and again while running. Before approval the app checks metadata only. A new opening replaces an unconfirmed selection, which otherwise expires after five minutes. Confirm the import and cancel during reading. Verify the previous index and original file survive. The app uses [coordinated reads](https://developer.apple.com/documentation/foundation/nsfilecoordinator/coordinate(readingitemat:options:error:byaccessor:)) of up to 512 KiB. The shared worker checks the archive and checksum before installing. Try a file changed during reading and a second opening while a read is active. Also test **Import library from Files** with both `.e5pack` and `.jsonl.gz`.
- **Save to Files.** Generate each of DOCX, PPTX and XLSX and export a companion ZIP. Save and reopen each type, then cancel the picker and try again. The native export accepts these app-generated files up to 8 MiB. The user selects the destination.
- **Read aloud.** Choose the device voice, enable airplane mode and disable Wi-Fi. Test English and Arabic answers using installed voices, then try a language without a matching voice. The app lists the [available system voices](https://developer.apple.com/documentation/avfaudio/avspeechsynthesisvoice/speechvoices()) and filters out third-party voices. It also skips personal and novelty voices on iOS 17 and later. No microphone or Personal Voice permission should appear for playback.
- **Playback controls.** Check 0.85×, 1× and 1.3×. Pause during a phrase, resume at the start of that phrase and switch answers rapidly. An older Stop request must leave the newer phrase playing. Verify that backgrounding the app or starting dictation stops playback. The [speech synthesizer uses a separate system-managed session](https://developer.apple.com/documentation/avfaudio/avspeechsynthesizer/usesapplicationaudiosession).
- **Dictation.** Test both microphone denial and approval when beginning dictation. Verify that no permission dialog appears on launch, a transcript can be edited before sending, and going into the background stops recording. The microphone permission supports local audio capture. Availability of the downloaded Whisper pack in the native WebView still needs device verification. System keyboard dictation remains a separate option.

## Apple’s on-device model

The native app can use [SystemLanguageModel.default](https://developer.apple.com/documentation/foundationmodels/systemlanguagemodel) on compatible devices running iOS or iPadOS 26 or later. Safari and Home Screen installations have no access to the native bridge. The plugin sends text to the local model only. It has no network client, cloud model, external tools, adapter or automatic retry with another provider.

`CopticSystemAI.status()` reports [Apple’s current availability](https://developer.apple.com/documentation/foundationmodels/detecting-available-apple-foundation-models). Calling `prepare()` after a user action rechecks it. iOS manages its own [model downloads](https://developer.apple.com/documentation/foundationmodels/systemlanguagemodel/availability-swift.enum/unavailablereason/modelnotready). Neither method opens Settings or requests a download.

| State | Meaning on iOS |
| --- | --- |
| `ready` | The app is active and the device reports that its model is ready. |
| `disabled` | The app is inactive or Apple Intelligence is switched off where that setting exists. |
| `downloading` | The OS reports `modelNotReady`. Installation or other preparation may be underway. Recheck later. No progress is available. |
| `unavailable` | The framework, OS, device or current configuration cannot provide the model. |
| `downloadable` | Reserved for other platforms. iOS never returns this state. |

Each `generate({system, prompt})` creates one [language model session](https://developer.apple.com/documentation/foundationmodels/languagemodelsession). Pass only app-controlled instructions in `system`. Questions, cited excerpts and prior turns belong in `prompt`. Both fields together must fit in 16,384 UTF-8 bytes. The model’s [context window](https://developer.apple.com/documentation/technotes/tn3193-managing-the-on-device-foundation-model-s-context-window) includes instructions, input and reply. A request can exceed that window even when it passes the byte check. The plugin sets no separate reply limit. [Language support](https://developer.apple.com/documentation/foundationmodels/supporting-languages-and-locales-with-foundation-models) varies by model version. Check Arabic and mixed-language passages on each target OS.

The plugin preserves Apple’s [default safety checks](https://developer.apple.com/documentation/foundationmodels/improving-the-safety-of-generative-model-output). Its instructions focus on Coptic Orthodox education, supplied sources and referral to clergy for pastoral needs. Review Apple’s [acceptable use requirements](https://developer.apple.com/support/terms/acceptable-use-requirements-for-the-foundation-models-framework) before changing the feature. Respect refusals, avoid personal judgments and high-stakes decisions, and never ask the model to identify or cite its training data.

`cancel()` and `unload()` cancel the active task and discard late results. iOS controls the model’s lifetime. The plugin keeps no transcript after a request finishes, writes no prompts or replies to logs and reports fixed error messages. The app’s separate chat-history preference still applies.

### Verify the Apple model

1. Run the Simulator build above. The archive checker verifies the bundle and web assets. To check compatibility with older devices, inspect the manual build with `xcrun otool -l "$app/App"` and the debug library if present. Look for `LC_LOAD_WEAK_DYLIB` on the FoundationModels framework. On pre-26 devices, verify that the app opens, reports `unavailable` and still offers other offline tools.
2. Use a compatible physical device for inference. Test the disabled and preparing states when available. Recheck readiness after returning to the app. No download or Settings screen should open from checking status.
3. When ready, select the Apple model in Offline mode. Turn on Airplane Mode, disable Wi-Fi, quit and relaunch. Ask for a summary of a short local reading. Compare the result against that text. Use synthetic examples and confirm there is no online request or prompt in app logs.
4. Tap Stop, launch another question immediately and confirm the first reply never replaces it. Background the app mid-answer, then return. Recheck that local answers still work. Test an unsupported language, an oversized passage and an unrelated request. Confirm the user can choose another offline option without sending the question elsewhere.

## Safari and Home Screen setup

1. Open staging in Safari. Use **Share → Add to Home Screen**. Turn on **Open as Web App** if shown, then tap **Add**. See [Apple's installation instructions](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/27/ios/27).
2. Launch the new Home Screen icon while connected. Open **Settings** and wait for **Study guides ready offline**. This confirms that the web app and guide assets are cached.
3. To generate answers offline, choose **CopticGPT Offline → Download model** in the installed app. Leave it open until it reports readiness. Allow about 407 MB for the model and runtime, plus extra room for download verification and inference. Start with a short question.

Safari and the Home Screen app maintain separate local data. [WebKit explains](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/) that installing a web app does not copy local storage. A model, chats or bookmarks saved in Safari can be absent in the installed app. Keep a separate copy of important answers. Clearing website data or [storage eviction](https://webkit.org/blog/14403/updates-to-storage-policy/) can remove cached assets, chat data and the downloaded model.

## Verification record

The Foundation storage tests ran successfully with Swift 6.2.4 on ARM64 Linux. They check recovery after an interrupted first import, a failed replacement, an unreadable manifest, cancellation during a multi-block copy and a successful replacement. Every Swift source passed parsing. The storage component and its tests passed Swift 6 strict concurrency checking. Linux cannot exercise the Objective-C autorelease pool or Apple's file protection. The Simulator launcher runs the same storage tests with the Mac toolchain before compiling the app.

The Simulator script was exercised on Linux with existing npm dependencies, a local runtime mirror and stand-ins for the Apple commands. The mobile and voice tests, web build, Capacitor sync and archive checker ran against real app assets. The harness covered build-only mode, automatic and explicit simulator selection, an old Xcode version, unavailable or ambiguous devices, an incorrect platform and a modified web asset. A Mac is still required to verify clean dependency installation, Xcode linkage, signing behavior and launch.

Native checks on Linux parsed the Swift source, including the Foundation Models bridge, and validated Xcode source and package references, the document type and microphone declaration, both storyboard XML files and the export names and MIME types shared with TypeScript. The published iOS framework archive matched the package SHA-256. Mach-O inspection confirmed the arm64 slices, target platforms, deployment versions and dynamic dependencies. Xcode compilation, framework embedding, runtime imports, read-aloud controls, microphone permission flows, model inference and device memory limits still require native testing.

On December 25, 2026, a local production build passed four Chromium 161 touch simulations on Linux ARM64. The test used a local status fixture and simulated Apple user agents and standalone flags.

| Viewport in CSS pixels | Simulated launch | Verified |
| --- | --- | --- |
| 375 × 667 | iPhone browser | iOS installation steps, narrow portrait layout |
| 430 × 932 | iPhone standalone | Installed status, portrait layout |
| 820 × 1180 | iPad browser using a Mac user agent and touch | iPad installation steps, portrait layout |
| 1024 × 768 | iPad standalone | Installed status, landscape layout |

All four cases opened Settings and the four-mode selector, displayed a loaded chat cross in dark mode, saved a guide answer and bookmark, and reopened the cached app offline. Guide search worked offline, the conversation remained in local storage and no horizontal overflow appeared in the tested chat or dialogs. These tests used the local guide collection. Safari, Apple device performance, actual installation, hardware keyboards, native sharing, file saving and accessibility still require device verification. No native build or store submission was made.

## Device acceptance checklist

Run this list in Safari and again from the Home Screen. Record the hardware, OS, app version, launch method and network state. For a failed online answer record the request ID and elapsed time, with no pastoral details or keys.

- **Layout and navigation.** Check the Home Screen icon and chat thumbnail in both themes. Test larger text, VoiceOver labels and focus, iPad Split View, rotation and a long English or Arabic question. Confirm the input, Web switch, Send and Stop remain reachable above the onscreen keyboard.
- **Typing and dictation.** Enable Dictation in Settings under General → Keyboard. Tap the system microphone in the question field, correct the transcript and submit manually. Test supported English and Arabic keyboards and the hardware keyboard. Apple documents [language and connectivity differences in Dictation](https://support.apple.com/guide/iphone/dictate-text-iph2c0651d2/27/ios/27). This is system input. It does not establish that Apple Intelligence generated the answer.
- **Privacy.** On a clean install, reopen a saved chat after relaunch. Turn history off, test deletion and check that a saved answer can be cleared separately. Verify the online context option starts off, Web requires consent and a session-only provider key disappears after reload. Test with non-sensitive sample content. Local history is plain text.
- **Online modes.** Ask each online mode “Can you pull ECF commentary on 1 John 5:16?” Check early sources, progress, citations, Stop, a background and foreground cycle, and timeout recovery. Open an external source and return to the chat. Repeat with Web on. Offline mode should have no Web switch.
- **Offline model.** Try canceling the download and retrying. Once ready, enable Airplane Mode and disable Wi-Fi. Quit and reopen the installed app. Ask a short English and Arabic question, then cancel a generation. Check that no prompt goes online. Remove the model, relaunch and confirm guides remain available. Test memory pressure, loss of storage permission and low free space. See [offline test targets](OFFLINE-MODELS.md).
- **Sharing and files.** Use both plain text and a CopticGPT link. Open the link on a second device and check that only the selected exchange and sources appear. Anyone with the link can read it. In CopticAgent export Word, PowerPoint and Excel. If automatic saving fails, tap the visible download link. Check Files, Quick Look or the relevant Office app for filenames, citations, RTL text and readable tables.
- **Updates.** Keep a draft open while staging changes. Use **Settings → Check for updates**. Confirm there is no unexpected reload. Save work, reload the update and repeat an offline launch. Verify the new build recognizes the downloaded model or offers an explicit update.

### Browser differences

The JavaScript compilation target alone cannot guarantee support for every browser API. [Safari 16.4 introduced Compression Streams](https://webkit.org/blog/13966/webkit-features-in-safari-16-4/). Earlier web views read compressed links with the same fallback decoder used for private libraries and create uncompressed links. Custom-provider requests use an AbortController for cancellation. Test older devices for graceful failure. WebAssembly, memory and storage availability vary independently.

## Optional future Apple integrations

Evaluate [App Intents](https://developer.apple.com/documentation/appintents) and [App Shortcuts](https://developer.apple.com/documentation/appintents/appshortcut) for opening the study library or starting an offline question. Keep private chat text and bookmarks out of suggested commands and search indexes.
