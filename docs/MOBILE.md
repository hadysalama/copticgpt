# CopticGPT mobile test builds

The iOS and Android projects use Capacitor 8 and React. Both contain the study guides, [English and Arabic Bibles and the Bohairic Coptic New Testament](OFFLINE-BIBLE.md), and Church Father references. Epignosis runs separately. The mobile apps add local model import, device voices, document saving and opening private libraries from Files. Each installation has its own history, downloaded models and books.

## Build

Install Node.js 24. For Android, install JDK 21, Android SDK Platform 36 and Android Studio. For iOS, use a Mac with Xcode 26 or newer and an iOS Simulator runtime. See the [Capacitor 8 setup guide](https://capacitorjs.com/docs/v8/getting-started/environment-setup).

Run these commands at the project root to sync both platforms with [Tester](https://copticgpt-test.vercel.app).

```sh
npm ci
npm run mobile:tester
```

Open the synced project with `npx cap open android` or `npx cap open ios`. To build for a different Epignosis server use `VITE_API_ORIGIN=https://epignosis.example.org npm run sync`. The origin is visible to clients. Keep provider credentials on the server. Running `npm run sync` without that variable builds for local use. Rebuild after any web or origin change.

The mobile build verifies and bundles the speech and semantic search runtimes. For an offline build machine, set `MOBILE_RUNTIME_DIR` to a directory with the four pinned executable files from `web/src/voiceAssets.json` served by jsDelivr. The phonemizer comes from the locked npm package. The build fails on a size or SHA-256 mismatch. Language models and the private library are separate downloads.

**[Android](ANDROID.md)** requires a 64-bit device running API 24 or later with an updated Android System WebView.
The LiteRT import option requires API 26 or later. Older devices can still use the study tools and compatible GGUF models. The [iOS app](IOS.md) offers Apple Intelligence on eligible devices. Neither app requires a model or a subscription to open the included books and guides.

```sh
cd android
./gradlew :app:assembleDebug :app:assembleDebugAndroidTest :app:testDebugUnitTest :app:lintDebug
python3 ../scripts/verify-mobile.py app/build/outputs/apk/debug/app-debug.apk --dist ../dist
# With an emulator or phone connected
./gradlew :app:connectedDebugAndroidTest
```

The APK is in `android/app/build/outputs/apk/debug/app-debug.apk`.

**[iOS Simulator](IOS.md)** requires Apple Silicon for the pinned LiteRT-LM framework. The minimum deployment target is iOS 15.4. Use iOS 16.4 or later for SIMD features such as neural voice models. Book imports and shared answers have a streaming gzip fallback for older web views.

```sh
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath ios/DerivedData \
  ARCHS=arm64 CODE_SIGNING_ALLOWED=NO build
ditto -c -k --keepParent ios/DerivedData/Build/Products/Debug-iphonesimulator/App.app ios-simulator.zip
python3 scripts/verify-mobile.py ios-simulator.zip
```

## Verify before distribution

Run **Mobile test builds** manually from GitHub Actions after the workflow reaches the default branch. Select the app branch. It uses Tester unless the repository variable `VITE_API_ORIGIN` overrides it. It produces an Android debug APK and an unsigned iOS Simulator app. The archive check compares packaged assets byte for byte with `dist`, checks the native runtime and bridge settings, and scans for private file types and credential patterns. GitHub retains successful test builds for seven days. Review the build manually before sharing it.

With Playwright and its browsers installed, run `node tests/mobile-qa.cjs` against the Tester build. The test simulates the native bridge in Chromium and WebKit. It checks loading the packaged Bible and patristic index, file offers, cancellation and replacement, model switching, speech interruption, Word export and metadata-only diagnostics. See [Voice](VOICE.md) for full neural inference checks.

Run the Android instrumentation tests on an emulator or device. On both platforms, check the document picker, cancellation under memory pressure, opening in airplane mode, microphone access, the system back button or dismissal, text size, keyboard layout, bookmarks, sharing and reporting. Test the 344 MB [Qwen3 0.6B](https://huggingface.co/litert-community/Qwen3-0.6B) package first, then [Gemma 4 E2B](https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm). Try E4B on a device with more working memory.

Before a store release, confirm the public name and identifiers, content permissions, privacy disclosures, and support URL. Prepare a signed Android App Bundle for Play Console internal testing and a signed Xcode archive for TestFlight. Release signing and store submissions are outside this workflow.
