# CopticGPT mobile test builds

The iOS and Android projects use Capacitor 8 and package the same web app as the website. Each can open the study guides offline. Epignosis runs separately.

## Build

Install Node.js 24. For Android, install JDK 21, Android SDK Platform 36 and Android Studio. For iOS, use a Mac with Xcode 26 or newer and an iOS Simulator runtime. See the [Capacitor 8 setup guide](https://capacitorjs.com/docs/v8/getting-started/environment-setup).

Run these commands at the project root. Omit the export for an offline build. For an online build, replace the example with the HTTPS origin of an accessible Epignosis server. This value is visible to clients. Keep all provider credentials on the server.

```sh
npm ci
export VITE_API_ORIGIN=https://epignosis.example.org
npm run sync
```

Rebuild and sync after any web or origin change. Run `npm run android` to open Android Studio or `npm run ios` to open Xcode. Alternatively, use the command line.

**Android** (API 24 or later with an updated Android System WebView)

```sh
cd android
./gradlew :app:assembleDebug
# With an emulator or phone connected
./gradlew :app:connectedDebugAndroidTest
```

The APK is in `android/app/build/outputs/apk/debug/app-debug.apk`.

**iOS Simulator** (iOS 15.4 or later for [WebKit dialog support](https://webkit.org/blog/12445/new-webkit-features-in-safari-15-4/))

```sh
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath ios/DerivedData \
  CODE_SIGNING_ALLOWED=NO build
```

## Verify before distribution

Run **Mobile test builds** from GitHub Actions after the workflow reaches the default branch. An optional repository variable named `VITE_API_ORIGIN` sets the backend. The workflow builds an Android debug APK and an unsigned iOS simulator bundle. It checks the archives for the web entry point, private file types, and known credential patterns before retaining the test builds for seven days. A pattern check can miss sensitive content. Review the packaged assets manually as well.

The workflow compiles Android instrumentation tests. Run them on an emulator or device. On both platforms, test offline launch, system back or dismissal, text size, keyboard layout, bookmarks, the native share sheet, AI consent and reporting.

Before a store release, confirm the public name and identifiers, content permissions, privacy disclosures, and support URL. Prepare a signed Android App Bundle for Play Console internal testing and a signed Xcode archive for TestFlight. Release signing and store submissions are outside this workflow.
