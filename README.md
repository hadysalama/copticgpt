# CopticGPT

CopticGPT is an independent Coptic Orthodox study companion in testing. The React website and Capacitor projects share one interface. Epignosis is the Node.js backend. The app includes offline guides, a searchable book library and optional AI answers with citations.

## Run the app

Use Node.js 24 or later. The on-device guides work without credentials.

```sh
npm ci
npm test
npm run build
npm start
```

Open [the local site](http://127.0.0.1:3000). For development, also run `npm run dev` in another terminal. The Vite server forwards API requests to port 3000.

For online answers, run `./save-keys.sh` in an interactive terminal and enter only the keys you want to save. Hidden prompts write owner-only files under `~/.config/copticgpt`. The server also accepts `PINECONE_API_KEY` and `OPENROUTER_API_KEY` from the environment. Use server-only secrets for deployments. Never put credentials in a `VITE_` variable.

Copy the non-secret settings you need from [the environment example](.env.example) to `.env`. For the existing Pinecone library on this machine, run `node --env-file=.local/pc.env epignosis/index.ts`. For an optional local SQLite snapshot, set only `LOCAL_BOOKS=.local/books.sqlite` after creating it with the importer. Pinecone takes priority when both are configured.

## Web previews

The [Tester preview](https://copticgpt-test.vercel.app) uses the reader interface intended for production. The [Dev preview](https://copticgpt-dev.vercel.app) shows diagnostics for the current request. Run `npm run stage` or `npm run stage -- --dev` on the Vercel project linked to personaldev99/copticgpt. Share the short addresses with readers. Each follows the latest verified deployment in its own stage.

- **CopticGPT** answers everyday questions. **CopticAgent** can also make Word, PowerPoint and Excel files. **CopticDeepResearch** compares sources. All three decide when to use tools. Web search is optional.
- **CopticGPT Offline** includes [English and Arabic Bibles and the Bohairic Coptic New Testament](docs/OFFLINE-BIBLE.md), patristic references, study guides, calendar and prayer tools. Install a model for local answers or import your own books for keyword and multilingual search. Voice controls are available separately.
- Chat history and bookmarks stay on the device. Online questions go to external services that can retain data and use it for training. Settings controls optional follow-up context, restricted routing and personal provider access. The app sends no prior exchanges by default.
- The default shared model is Nemotron 3.5 Super VL Free. The server checks current catalog prices, enforces zero-price routing and leaves output length to the provider. Free quota and timeouts still apply. Saved guides and source links are labeled when generation is unavailable.
- Dev and Tester share a [PostgreSQL call budget](docs/FREE-USAGE.md). The counter covers model requests. Hosting, retrieval, databases and other services still need separate spending limits. Before public launch, verify device compatibility, content rights, retention and distribution permissions.

## Technical notes

- [Project goals and verification](docs/GOALS.md)
- [Research, deployment and QA reports](docs/RESEARCH.md)
- [Prompt sources](docs/PROMPT.md)
- [Offline models](docs/OFFLINE-MODELS.md)
- [Search imported books offline](docs/OFFLINE-LIBRARY.md)
- [Read and search the early Church writings](docs/EARLY-WRITINGS.md)
- [Prepare a private library and desktop Chroma](docs/OFFLINE-CHROMA.md)
- [Private catalog](docs/LIBRARY-MANIFEST.md)
- [Provider options and budget](docs/FREE-PROVIDERS.md)
- [Single-index search and private ingestion](docs/TADROS-INGEST.md)
- [Free-model evaluation, data sharing and pricing](docs/MODEL-SELECTION.md)
- [iOS and Android build instructions](docs/MOBILE.md)
- [Learn Orthodoxy product comparison](docs/LEARN-ORTHODOXY.md)
- [Artwork](docs/ARTWORK.md)

## Plugins

The repository also contains the agent skills in two distributable formats.

- **Claude plugin** (`.claude-plugin/`) — installable via the Claude plugin marketplace.
- **OpenAI Codex plugin** (`.codex-plugin/`) — submittable via the OpenAI plugin directory.

## Skills

- `skills/copticgpt/` — the main CopticGPT skill: Coptic Orthodox theology, Scripture, liturgy, Synaxarium, Agpeya, Holy Psalmody, and ministry materials. Includes a text reference library under `skills/copticgpt/references/`.
- `skills/coptic-agent/` — companion agent skill.

Key sources referenced by the skill: suscopts.org, copticchurch.net, tasbeha.org, and copticreader.org (Holy Psalmody and liturgical texts).

## Submission documents

`docs/` holds the privacy policy, terms, test cases, and submission checklist used for directory submissions.

## Licensing note

Some reference texts were extracted from publicly viewable web sources for reference and educational purposes. Public accessibility does not establish redistribution rights — confirm licensing or permission before any public release, or remove/replace the affected files. See the notes at the top of the individual reference files.
