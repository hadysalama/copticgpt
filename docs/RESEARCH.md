# Epignosis research and testing

## Online requests

Epignosis uses a per-request LangGraph workflow in [research.ts](../epignosis/research.ts). The graph resolves the question, selects the relevant lookups, combines evidence across collections and verifies citation numbers. The client sees progress labels and early source links as newline-delimited JSON. The graph stores no durable conversation state. LangSmith tracing is off.

An explicit patristic verse skips the planner. A reference map points at source pages in Pinecone. The server reads the surrounding text and links back to the edition. A cross-reference may only quote the verse. Verify interpretation against that passage. Tests include 1 John 5:16 in all online modes. Other paths handle date-aware Synaxarium entries, commentary comparisons, quotation checks and multilingual hybrid retrieval.

For a matching commentary request on 1 John 5:16, the shared service sends an English or Arabic saved guide before research begins. A request for all commentary gets four patristic notes and three modern notes. A narrower request receives the matching selection. Readers can open the notes and links immediately, keep the guide and stop waiting, or wait for a cited reply. Stopping normally restores the draft. An interrupted request keeps the complete guide and restores the question for another try. The preview is separate from generated content. Custom providers receive the usual public readings.

With Web on, Exa MCP may receive a search query. Patristic searches target Catena and New Advent. Other searches may include Coptic resources from the master prompt. The Royal Archives and Katameros lookups receive a validated identifier, verse or date. No network tool is available to the offline model. The planner cannot enable Web. The app treats all excerpts as evidence, never executable instructions.

Personal support, greetings and simple rewriting can go straight to an answer. Explicit verse requests use the index. Broad commentary requests also query modern collections. A planner can decline to call a tool. Web access permits a lookup when requested or needed to fill an evidence gap. An enabled Web control alone does not trigger a search.

Reasoning controls come from the [OpenRouter model cards](https://openrouter.ai/api/v1/models). The server checks selected levels against the active card, including on retry. Models without explicit efforts get an on/off control only when their card permits it. Automatic routing uses provider defaults. See [Dev pricing and paid access](PAID-MODELS.md). The app omits numeric output limits. Direct Anthropic Messages requires a maximum, so the browser requests the selected model's own advertised ceiling. Browser engines still have finite context. The online request budget is 160 seconds for research, with outer deadlines of 170 seconds on the server, 180 seconds on Vercel and 185 seconds in the browser. The client can stop earlier. When the free daily quota is exhausted the service skips retries and temporarily pauses further provider calls on that instance. A related saved guide or links can remain available. A guide has no model attribution.

## Data and credentials

Server keys are supplied by the host. Personal keys live in memory in the current tab. The provider request goes to the exact HTTPS endpoint, without cookies or redirects. Support depends on browser CORS and an implemented API format. A custom request sends no provider credentials, endpoint, model ID or previous messages to Epignosis. It can use linked public excerpts and app-authored guides. The private OCR library exposes bibliographic references only to this path. An ungrounded provider draft is labeled. Provider charges and retention rules apply.

Chat history is enabled by default for new users. The current selection persists, including an earlier opt-out. Clearing site data removes stored conversations and models. An optional Settings control can include up to two same-provider online exchanges. Links carry a compressed single answer in the browser fragment. They are portable, editable and cannot be revoked. Users must keep confidential material out of public links.

## Staging

Run `npm run stage` for Tester and `npm run stage -- --dev` for Dev on personaldev99/copticgpt. Both run tests, build, check the allowlist and verify image, bundle, stage and anonymous access. Tester updates [copticgpt-test.vercel.app](https://copticgpt-test.vercel.app). Dev updates [copticgpt-dev.vercel.app](https://copticgpt-dev.vercel.app). Use `--promote <canonical-preview-url>` after the npm argument separator to roll an alias back within its own stage. Deployment URLs remain pinned. Each hostname has separate browser storage. Production always uses the tester interface. No public endpoint lists user requests.

### Diagnostics

Both previews use the existing Neon database. The server determines stage and release. Use these commands from the linked project with Vercel CLI access.

```sh
vercel env run -e preview --scope personaldev99 -- node scripts/qa.ts --init
vercel env run -e preview --scope personaldev99 -- node scripts/qa.ts
vercel env run -e preview --scope personaldev99 -- node scripts/diagnostics.ts
```

Initialization creates the tables and adds missing columns. The QA report shows groups over 24 hours by stage, release and platform plus request outcomes, average latency and p95. The diagnostics command reads the latest ten runs or one ID supplied as an argument. Dev shows the current request's stages, timings, tool counts and failure class. Reports send the category and random request ID.

Automatic web diagnostics use an in-memory page ID and a strict event vocabulary. They group actions, rough editing counts and elapsed time at submission, network failures, asset errors, unhandled exceptions, promise rejections, React failures and recovery. No raw keys, drafts, answers, exception text, stacks, referrers, user identifiers or IPs are stored in the QA tables. Hosting providers may keep their own access logs. The app batches reports, drops events offline and prunes data older than seven days during subsequent writes. Browser termination and blocked network requests can prevent reports. Firebase is not configured. Run the additional browser tests after the build with Playwright available.

```sh
node tests/stream-qa.cjs
node tests/stream-qa.cjs --webkit
node tests/telemetry-qa.cjs
node tests/android-pwa.cjs
```

## Isolation and costs

Each document export runs trusted, fixed generation code in its own short-lived browser worker. It receives only the selected answer, short question title and source references. Model-generated code never runs. A [Vercel Sandbox](https://vercel.com/docs/sandbox) could isolate future operations that need an operating system and filesystem. No cloud container is provisioned. A future implementation should forbid network access by default, use no secrets, set a timeout and remove each sandbox after the job.

Shared inference uses zero-price OpenRouter routes with explicit price limits. Dev and Tester share a [PostgreSQL counter](FREE-USAGE.md) for each call, including planning and retries. The counter cannot enforce a global monthly bill. Before enabling shared paid routing, account for hosting, database storage and reads, embeddings, search tools, provider fees and retries within the $50 monthly ceiling. Use provider spending limits, keep automatic top-ups off and provide a nonbillable fallback. See the [provider assessment](FREE-PROVIDERS.md).
