# CopticGPT project goals

The staging milestone is a working [CopticGPT preview](https://copticgpt-test.vercel.app) for English-first, multilingual study and practical church work. An app store release and formal Church endorsement are separate milestones. Keep the preview open without sign-in. Retain uncertainty and source attribution in every format.

## Main agent

Coordinate the workstreams below, integrate their tests, and report verified results and open gaps. Use the iCloud master instructions as the common foundation with the installed CopticGPT plugin's honesty and pastoral safeguards. Preserve the private library, source documents and API keys. Provide a hidden-input key setup script, separate project credentials from unrelated services, and keep model credentials out of client builds. Check the public design of [Learn Orthodoxy](LEARN-ORTHODOXY.md) for lessons.

Every staging change should pass a clean build and tests, target the copticgpt project under personaldev99, and be reachable without a login on the same staging URL. Verify a fresh browser, a returning browser, mobile layout, source links and the request “Can you pull ECF commentary on 1 John 5:16?” in all three online modes. Check timeout recovery, anonymous logs, optional Web, two sharing formats, file creation, provider isolation, and a downloaded model after a disconnected reload. Report tradeoffs, cost risks, coverage gaps and device tests still pending.

## Architecture

Deliver Epignosis as a bounded LangGraph agent. CopticGPT answers promptly, CopticAgent selects tools and creates ministry materials, CopticDeepResearch checks multiple sources and retries failed reasoning, and CopticGPT Offline runs locally. Support Web in all online modes with permission. Show activity, tool outcomes and evidence as soon as possible. Keep private reasoning internal. Use a single multilingual Pinecone index with lexical and semantic retrieval, verse references, quotation checks, calendar and commentary comparison. Measure capacity and free-tier consumption separately.

Verify Catena and New Advent results for patristics, the master prompt's Orthodox sites, daily readings, lexicon and parallel Bible tools. Evaluate MCPs, Exa, Perplexity and tool-calling models on availability, cost and attribution. Use dedicated Neon diagnostics patterned on CoCo, isolated from its data. Verify that questions, answers and keys stay out of these logs. Check that Word, PowerPoint and Excel files open with citations, readable typography and inert data. Use a short-lived isolated runtime for generation. Assess server containers for tasks that require them.

## Mobile

Keep one logo-matched, accessible React interface for web, iOS and Android. Verify the small chat thumbnail in light and dark themes, mobile layout and app updates. Support four named modes, prewritten guides and book search in the library, selectable language, optional history, bookmarks and sharing one answer as plain text or a CopticGPT link. Explain cost, privacy and available online options in Settings. Verify native model download, deletion, local inference, sharing and file saving on physical phones before store release. See [mobile builds](MOBILE.md).

## Model selection

Benchmark free reasoning and tool models on cited Coptic Orthodox tasks in English, Arabic and other languages. Compare GLM, Nemotron and INTELLECT, check Vals, explain unavailable routes and track free-tier availability. Evaluate OpenRouter, Gemini, OpenCode, Meta Muse and data-sharing discounts. Keep all eligible free text choices, optional retention and restricted routing. Offer session-only third-party credentials and custom models with explicit endpoint and cost disclosure. Compare Google Model Garden, AI Edge Gallery and PocketPal. Verify checksums, storage, memory, response quality, time and zero prompt traffic after download. See [online](MODEL-SELECTION.md) and [offline](OFFLINE-MODELS.md) evaluations.

## Fr. Tadros ingestion

Reconcile the repository and iCloud CopticGPT and Epignosis material with DPSK and St. Mina Hamilton. Archive missing available PDFs privately, extract English and Arabic with page labels and deduplicate. Include the other St. Mina commentary libraries. Validate the [73-book inventory](TADROS-INGEST.md) by author and language. Identify partial editions and missing volumes separately. Check sample verse matches and Pinecone record IDs.

## Pope Shenouda library

Identify all accessible editions and translations including the user's authorized Apple Books material where available. Record provenance and permissions. Extract searchable text, process scanned pages, review OCR and verify the indexed IDs. Report queued items, alternate editions, missing titles and inaccessible material separately. A free download alone does not establish publication rights.

## Pre-Chalcedonian patristics

Collect accessible early Christian commentaries, sermons, works and fragments through 451, retaining author, work, section, edition, provenance and uncertainty. Keep later material identifiable. Link explicit Scripture references to surrounding passages. Validate citations against the original, including 1 John 5:16, and flag missing coverage. Supplement with permitted web lookups.

## Shared library acceptance

Rebuild the [private manifest](LIBRARY-MANIFEST.md) from a successful record audit. Lead with Coptic Reader, Liturgies, Psalmody, Agpeya, Melodies, Clergy and Special Ceremonies. Include the Orthodox Study Bible, modern and patristic commentaries, spiritual books, other study material and all remaining sources. Separate exact texts from related editions, scans and gaps. Keep full texts, keys, database receipts and private reports outside deployed files.

## Web and native testing

Use [the staging PWA](https://copticgpt-test.vercel.app) while the web features are changing. Keep [Dev](https://copticgpt-dev.vercel.app) on its own release with diagnostic details. Honor a maximum monthly total of $50 across hosting, databases, inference and tools, for an audience of hundreds to thousands. Retain the zero-cost shared model route during staging. Validate any future funded route against measured tokens, retries, traffic and a shared hard limit before turning it on. Treat historical Custom GPT usage, plugin adoption and PWA diagnostics as independent data sources.

Keep chats locally by default. Send previous turns only with a separate opt-in. The model selection workstream also covers low-cost providers and compatible PocketPal GGUF and Google LiteRT-LM imports. Track the limits of each browser and model. Build and test the Android APK and iOS Simulator app alongside the website. Keep release signing and store submissions separate.

### iOS agent

Verify the iOS app’s document picker, offline voice, LiteRT model replacement, Safari and Home Screen installation, storage isolation, updates, touch interactions, link and file sharing, offline model support and physical-device gaps. Keep the [Apple Intelligence plan](IOS.md) separate from PWA behavior.

### Android agent

Recheck installation, offline reload, the Send button, keyboard layout, file downloads, local speech and on-device inference in the APK and Chrome. Maintain the [Android regression test and Gemini Nano plan](ANDROID.md).

### Voice agent

Verify the speech downloads, local dictation, installed English and Arabic voices and the two optional English neural voices. Test interruption, backgrounding, cancellation, offline reload and permission denial before device release.

### QA agent

Reproduce interrupted streams, prevent duplicate submissions, exercise one-tap sending and recovery, and check that automatic usage reports contain only approved metadata. Verify Dev and Tester independently, including the absence of debug traces in Tester. Test each new release on phone-sized viewports and record remaining physical-device checks.
