# CopticGPT on iPhone and iPad

The current milestone is the web app in Safari and on the Home Screen. Use the [staging address](https://copticgpt-stage-personaldev99.vercel.app/) consistently. A different preview hostname has separate browser storage.

## Install before saving chats or downloading the model

1. Open staging in Safari. Use **Share → Add to Home Screen**. Turn on **Open as Web App** if shown, then tap **Add**. See [Apple's installation instructions](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/27/ios/27).
2. Launch the new Home Screen icon while connected. Open **Settings** and wait for **Study guides ready offline**. This confirms that the web app and guide assets are cached.
3. To generate answers offline, choose **CopticGPT Offline → Download model** in the installed app. Leave it open until it reports readiness. Allow about 407 MB for the model and runtime, plus extra room for download verification and inference. Start with a short question.

Safari and the Home Screen app maintain separate local data. [WebKit explains](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/) that installing a web app does not copy local storage. A model, chats or bookmarks saved in Safari can be absent in the installed app. Keep a separate copy of important answers. Clearing website data or [storage eviction](https://webkit.org/blog/14403/updates-to-storage-policy/) can remove cached assets, chat data and the downloaded model.

## Verification record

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

The JavaScript compilation target alone cannot guarantee support for every browser API. [Safari 16.4 introduced Compression Streams](https://webkit.org/blog/13966/webkit-features-in-safari-16-4/), used to open compressed share links. Send plain text if a recipient cannot decode a link. Custom-provider requests use an AbortController for cancellation. Test older devices for graceful failure. WebAssembly, memory and storage availability vary independently.

## Future native iOS work

Keep this separate from the web milestone. The PWA currently uses the downloaded model for local inference. A future native app could offer Apple's on-device model through a Swift Capacitor plugin.

1. Use a compatible Mac, Xcode with the appropriate iOS SDK, Node 24, the Capacitor iOS project and a physical Apple Intelligence-capable device. Check [Apple's Xcode requirements](https://developer.apple.com/support/xcode/) and [the project build notes](MOBILE.md). Defer signing and distribution until the native milestone.
2. Gate the Swift integration by framework and OS availability. Check [SystemLanguageModel availability](https://developer.apple.com/documentation/foundationmodels/detecting-available-apple-foundation-models) and language support. Present eligibility, disabled Apple Intelligence and model-download states clearly. Retain local guides and the optional downloaded model when unavailable.
3. Expose availability, generation and cancellation through a narrow bridge. Use an on-device [Foundation Models](https://developer.apple.com/foundation-models-framework/) session with the same CopticGPT instructions, bounded local context and verified source IDs. Require a user choice before any online request. Measure memory, time to first answer, accuracy and citation quality in each supported language.
4. Evaluate [App Intents](https://developer.apple.com/documentation/appintents) and [App Shortcuts](https://developer.apple.com/documentation/appintents/appshortcut) for opening the study library or starting an offline question. Keep private chat text and bookmarks out of suggested commands and search indexes.
