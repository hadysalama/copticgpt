# Free and low-cost API options for CopticGPT

Checked December 25, 2026. **DeepSeek V4.1 Flash is available free through OrcaRouter for small experiments.** For a free Epignosis pilot, try GLM-4.7-Flash on Cloudflare Workers Free. Its published allowance covers about 214 requests per day at the workload below. At 1,000 daily users, test price-capped DeepSeek through OpenRouter and compare its answers against Qwen4 and Nemotron. Keep offline study available if the online budget runs out.

These findings cover published terms, live public catalogs and anonymous browser preflights. No account was created and no authenticated inference was run for this comparison. Free capacity can change. A free consumer chat account does not establish an API allowance.

## Monthly plan under $50 total

Set aside **$25 for model usage**, $20 for hosting, storage, retrieval and other services, and $5 for purchase fees, taxes and variance. This is a planning allocation. Before allowing paid inference, deduct actual subscriptions, minimums and overage exposure from $50 and use the smaller remaining amount. No purchased credit or unverified free tier is assumed here.

For 30 days, the three columns below mean 1,000 monthly active readers asking five questions a week (about 21,429 questions), 1,000 daily active readers asking once a day (30,000), and 1,000 daily active readers asking three times a day (90,000). Each question uses **4,500 uncached input tokens** including the prompt, history and sources, plus **600 total output tokens including reasoning**. Prices are USD per million tokens. The estimates include **25% extra calls** for retries and occasional multi-step requests. They exclude separate tool fees, gateway credit-purchase fees and non-model costs. No cache discount or free allocation is assumed.

Monthly inference estimate = questions × 1.25 × (4,500 × input price + 600 × output price) ÷ 1,000,000.

| Route | Input | Output | 5/week | 1/day | 3/day |
| --- | ---: | ---: | ---: | ---: | ---: |
| [DeepSeek Flash 1214 via PrimaLabs or Relace](https://openrouter.ai/api/v1/models/deepseek/deepseek-v4.1-flash-1214/endpoints) | $0.02 | $0.1 | $4.02 | $5.63 | $16.88 |
| [Nemotron 3.5 Lightning via Fireworks Spot](https://openrouter.ai/api/v1/models/nvidia/nemotron-3.5-lightning/endpoints) | $0.025 | $0.1 | $4.62 | $6.47 | $19.41 |
| [Qwen4 35B A3B via Venice](https://openrouter.ai/api/v1/models/qwen/qwen4-35b-a3b/endpoints) | $0.02 | $0.15 | $4.82 | $6.75 | $20.25 |
| [Qwen3.7 Flash via Alibaba International, ≤32K](https://www.alibabacloud.com/help/en/model-studio/model-pricing) | $0.03 | $0.13 | $5.71 | $7.99 | $23.96 |
| [Ling 3.0 Flash via Vercel, promotional](https://vercel.com/ai-gateway/models/inclusionai/ling-3.0-flash) | $0.021 | $0.063 | $3.54 | $4.96 | $14.88 |
| [Solar Mini 4.5 via Vercel](https://vercel.com/ai-gateway/models/upstage/solar-mini-4.5) | $0.03 | $0.12 | $5.54 | $7.76 | $23.29 |
| [Nemotron 3.5 Lightning, Fireworks Standard](https://fireworks.ai/pricing) | $0.05 | $0.2 | $9.24 | $12.94 | $38.81 |
| [Muse Ember 1.1, Meta](https://dev.meta.ai/docs/pricing-rate-limits) | $0.07 | $0.35 | $14.06 | $19.69 | $59.06 |
| [DeepSeek Flash 1214, DeepInfra](https://deepinfra.com/pricing) | $0.098 | $0.294 | $16.54 | $23.15 | $69.46 |
| [Claude Haiku 5.5, short prompts](https://platform.claude.com/docs/en/about-claude/pricing) | $0.1 | $0.5 | $20.09 | $28.13 | $84.38 |
| [GPT-6 Luna, short prompts](https://developers.openai.com/api/docs/pricing) | $0.1 | $0.5 | $20.09 | $28.13 | $84.38 |
| [GLM-5.3 Flash via Z.ai](https://docs.z.ai/guides/overview/pricing) | $0.15 | $0.5 | $26.12 | $36.56 | $109.69 |
| [DeepSeek direct, off-peak](https://api-docs.deepseek.com/quick_start/pricing) | $0.15 | $0.6 | $27.72 | $38.81 | $116.44 |
| [DeepSeek direct, peak](https://api-docs.deepseek.com/quick_start/pricing) | $0.3 | $1.2 | $55.45 | $77.63 | $232.88 |

**Start with DeepSeek V4.1 Flash 1214 via OpenRouter for a paid pilot if funding is enabled.** The live [model endpoints](https://openrouter.ai/api/v1/models/deepseek/deepseek-v4.1-flash-1214/endpoints) showed `primalabs/mxfp4` and `relace/prime` at the same low rate. Check each host’s processing terms, regional eligibility, accuracy, latency and capacity before using it. The model id is `deepseek/deepseek-v4.1-flash-1214`. For this route, limit [provider pricing](https://openrouter.ai/docs/guides/routing/provider-selection) to $0.02 input and $0.10 output per million, set the per-request limit to zero and exclude other providers and paid tools. Do not rely on the model page’s default choice or the cheapest host always being available. [OpenRouter Standard](https://openrouter.ai/pricing) charges 5.5% when credits are bought. At these rates a $20 credit purchase would cost about $21.10 before taxes. If the other costs are $20, that example totals $41.10. Never top up automatically.

[PrimaLabs](https://openrouter.ai/provider/primalabs), [Relace](https://openrouter.ai/provider/relace) and [Venice](https://openrouter.ai/provider/venice) report no training or routine retention on public endpoints accessed through OpenRouter credentials, subject to provider exceptions such as abuse review. [Provider logging controls](https://openrouter.ai/docs/guides/privacy/provider-logging) distinguish training, ordinary retention and safety retention. The live data marked PrimaLabs as MXFP4 and Relace as [priority](https://openrouter.ai/docs/guides/features/service-tiers) with unspecified quantization. Check the exact host and tier after routing. Both advertised reasoning, function calling and structured output.

For a second test, [Qwen4 35B A3B](https://huggingface.co/Qwen/Qwen4-35B-A3B) and [Nemotron Lightning](https://openrouter.ai/nvidia/nemotron-3.5-lightning) offer reasoning and tool support at similar projected costs. Fireworks Spot can have constrained availability. Recheck the price and data policy before switching. Ling and Solar have temporary Vercel discounts. Solar’s listed languages are English, Japanese and Korean. Avoid assuming Arabic capability. [Meta’s former training discounts](MODEL-SELECTION.md#meta-muse-pricing-and-training) no longer apply.

### Where the budget breaks

- At 90,000 questions and 25% extra calls, the $25 model allocation allows **$0.000222 per billable call**. At the chosen DeepSeek endpoint prices, raising total output from 600 to 1,500 tokens costs **$27.00**. Raising input alone to 10,000 costs **$29.25**. A second full generation on every question doubles the baseline to **$33.75** if the 25% reserve is kept.
- Prefer one generation after retrieval. Count tool plans, rejected retries, context, OCR, embeddings, storage, reranking, data transfer, inference and web searches separately. Use measured token usage by language. A 600-token estimate is not a guarantee that the model will finish reasoning in that space.
- Enforce a shared durable spending counter across all server instances. Reserve the maximum charge before each call, count in-flight work and settle against authoritative usage. Keep uncertain charges reserved until reconciled. Check both daily and monthly limits, use hard provider caps where available and stop when pricing or the budget cannot be verified. A $0.80/day stop leaves margin even in a 31-day month. Verify these controls in the deployed environment.
- Use short burst and sustained limits per session and IP, a global concurrency cap, deduplication, input and response caps, and a challenge only for suspicious traffic. Shared church networks need room for multiple users behind one IP. When a cap is reached, offer local search or the offline model. Avoid issuing multiple provider keys to multiply any free allowance.

### Free capacity at this workload

At 4,500 + 600 tokens, Cloudflare GLM uses about 46.59 neurons per call, or 214 calls/day. Groq Qwen’s 200,000 token cap gives at most 39 comparable calls/day, subject to its minute limits. Free OrcaRouter and [OpenRouter](https://openrouter.ai/docs/api_reference/limits) each list 50 daily calls at zero spend. OpenRouter lists 20 requests/minute, with the daily allowance increasing to 1,000 after purchasing at least $10 in credits. Failed attempts can also count. Even 1,000/day misses the 1,250 calls/day required by the one-question-per-day scenario including headroom. Free routes have separate privacy and usage conditions. Do not assume their quotas add together.

## Settings worth testing

The following are OpenAI-compatible base URLs. Append `/chat/completions` once. Each service requires its own key. Keep any shared key on the server.

| Provider | Base URL | Exact model ID | Zero-cost scope |
| --- | --- | --- | --- |
| [OrcaRouter](https://www.orcarouter.ai/models/deepseek/deepseek-v4.1-flash-1214-free) | `https://api.orcarouter.ai/v1` | `deepseek/deepseek-v4.1-flash-1214-free` or `z-ai/glm-5.3-flash-free` | [Live catalog](https://api.orcarouter.ai/api/free-package/public) lists 10 requests/minute and 50/day at zero spend. Treat this as best-effort testing capacity. |
| [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/) | `https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1` | `@cf/zai-org/glm-4.7-flash` | [Workers Free](https://developers.cloudflare.com/workers-ai/platform/pricing/) stops at 10,000 neurons/day. [Default text limit](https://developers.cloudflare.com/workers-ai/platform/limits/) is 300 requests/minute. Use an account with no paid overage path. |
| [Z.ai direct](https://docs.z.ai/guides/overview/quick-start) | `https://api.z.ai/api/paas/v4` | `glm-4.7-flash`, `glm-4.5-flash`, `glm-4.6v-flash` | [Pricing](https://docs.z.ai/guides/overview/pricing) lists zero input and output charges. Check [account limits](https://z.ai/manage-apikey/rate-limits). GLM-4.7-FlashX and GLM-5.3-Flash are priced models here. |
| [Groq Free](https://console.groq.com/docs/openai) | `https://api.groq.com/openai/v1` | `qwen/qwen3.8-27b` | [Preview](https://console.groq.com/docs/model/qwen/qwen3.8-27b) with [free limits](https://console.groq.com/docs/rate-limits) of 10 requests/minute, 100/day, 8,000 tokens/minute and 200,000/day. Check the organization’s actual limits. |

**Capacity example.** On Cloudflare, 2,000 input tokens at 5,500 neurons per million and 500 output tokens at 36,400 per million use 29.2 neurons. That gives approximately 342 such requests per day if nothing else consumes the allocation. Multi-call answers, longer passages and reasoning tokens reduce the number of questions served. Workers Paid can bill overages.

**OrcaRouter limits.** The [free-model guide](https://docs.orcarouter.ai/routing/free-models) requires an established GitHub account linked by the workspace owner for zero-spend access. [Account terms](https://www.orcarouter.ai/terms.html) require age 16 or the local age of majority, whichever is higher. Models rotate. The unpublished prompt cap can block retrieved documents with HTTP 400. Reduce the passage count or display a local guide. Respect 429 responses. Keep the `-free` suffix and validate the exact ID against the live catalog. Dropping it selects a billable model. OrcaRouter recommends paid capacity for production.

**Browser behavior.** On December 25 an anonymous OPTIONS preflight from a loopback origin allowed POST with authorization and content-type for OrcaRouter, Z.ai, Groq and Gemini. Vaaya returned 204 without an allowed origin and Inferaft returned 404. OVHcloud allowed a content-type-only preflight. Cloudflare was not checked. These checks do not prove a keyed request, streaming response or mobile WebView will work. Recheck the deployed origin before enabling a preset.

## What each provider can see

- [Cloudflare](https://developers.cloudflare.com/workers-ai/platform/data-usage/) excludes customer content from model training. Operational metadata is retained. Logging, caching, stateful features and legal obligations can change content retention.
- [OrcaRouter](https://www.orcarouter.ai/privacy.html) says standard routing keeps request metadata and discards prompt and response content. Upstream providers have their own policies. Leave optional logging and third-party tools disabled for personal questions.
- [Z.ai’s API addendum](https://docs.z.ai/legal-agreement/privacy-policy) describes processing generally in Singapore. It allows retention for service, safety, abuse, legal and support purposes. Training exceptions include abuse prevention, safety and feedback handling.
- [Groq](https://console.groq.com/docs/your-data) retains metadata. Standard inference content is normally discarded, with temporary logs for exceptions such as abuse or reliability for up to 30 days unless longer retention is required. Its console offers zero data retention controls.

## Other DeepSeek routes

| Service | Finding |
| --- | --- |
| [DeepSeek direct](https://api-docs.deepseek.com/quick_start/pricing) | `https://api.deepseek.com` with `deepseek-flash` costs $0.15–$0.30 per million uncached input tokens and $0.60–$1.20 per million output tokens depending on time. Pro also costs money. |
| [OpenRouter](https://openrouter.ai/api/v1/models) | The live catalog returned no DeepSeek ID ending in `:free`. The [Flash 1214 free endpoints lookup](https://openrouter.ai/api/v1/models/deepseek/deepseek-v4.1-flash-1214:free/endpoints) returned 404 even though a model page appeared in search. Recheck the catalog before enabling. |
| [Vaaya](https://vaaya.ai/free-llm-api/deepseek-v4-1-flash) | `https://vaaya.ai/api/llm/v1` with `deepseek/deepseek-v4.1-flash:free` allows 200,000 tokens/day across free models, 30 requests/minute, reset at midnight India time. Zero-spend eligibility requires a GitHub account at least 90 days old. Unavailable in mainland China. [Terms §11](https://vaaya.ai/terms) forbid sharing the allowance. Use only an individual’s own account. Vaaya retains redacted first-message text up to 200 characters, a system prompt hash and metadata. |
| [Inferaft](https://inferaft.com/pricing) | [API](https://inferaft.com/docs) at `https://inferaft.com/v1`, model `deepseek-v4.1-flash`. Promotional 5 million tokens/day and 2 million per five hours through March 30, 2027. [Personal trial](https://inferaft.com/terms) with no uptime commitment. [Privacy](https://inferaft.com/privacy) excludes message bodies from its database. Keep confidential content out. Prepaid credits may cover usage past limits. |
| [OVHcloud](https://www.ovhcloud.com/en-gb/public-cloud/ai-endpoints/catalog/deepseek-v4-1-flash-1017/) | `https://oai.endpoints.kepler.ai.cloud.ovh.net/v1` with `DeepSeek-V4.1-Flash-1017`. Anonymous 2 requests/minute/IP/model is described as [playground access](https://www.ovhcloud.com/en-gb/public-cloud/free-ai-api/). Do not budget it as a shared production service. |
| Cloudflare and NVIDIA | [Cloudflare pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) requires paid billing or prepaid credits for V4.1. The [R1 Distill page](https://developers.cloudflare.com/workers-ai/models/deepseek-r1-distill-qwen-32b/) redirects to unavailable. [NVIDIA NIM](https://developer.nvidia.com/nim) targets free prototyping and marks [Flash](https://build.nvidia.com/deepseek-ai/deepseek-v4.1-flash/build) and [Pro](https://build.nvidia.com/deepseek-ai/deepseek-v4-pro) free endpoints deprecated. |

## Additional exclusions

- [Google Gemini](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite) offers free standard input and output for `gemini-3.5-flash-lite` at [this OpenAI-compatible base](https://aistudio.google.com/docs/openai) `https://generativelanguage.googleapis.com/v1beta/openai`. [Limits vary by project](https://aistudio.google.com/docs/rate-limits). [Google’s terms](https://aistudio.google.com/docs/terms) exclude clients likely to be used by minors, require paid service for users in the EEA, UK and Switzerland, and prohibit personal, sensitive or confidential information on unpaid services. Unpaid content may be reviewed and used for improvement. Exclude this route from open parish chat.
- [Cerebras](https://inference-docs.cerebras.ai/support/rate-limits) offers $5 expiring after 30 days. [GitHub Models](https://docs.github.com/en/github-models) retired July 30, 2026. [Mistral Free](https://docs.mistral.ai/admin/billing-usage/usage-limits) excludes API inference. [Hugging Face](https://huggingface.co/docs/inference-providers/pricing) gives free users no hosted inference credits. Downloadable weights are separate.
- [OpenCode](https://opencode.ai/docs/console/models/) limits free chat models to its client. [Pollinations](https://gen.pollinations.ai/text/models) lists nonzero DeepSeek prices, and its [free-model policy](https://enter.pollinations.ai/help) requires a positive eligible balance.

## Additional providers and offers

- **Vercel AI Gateway** supplies [$5 each month](https://vercel.com/docs/ai-gateway/pricing) on its free tier, beginning with first use, restricted to [eligible models](https://vercel.com/ai-gateway/models?freeTier=true). Purchasing gateway credits ends that monthly allowance. Check the CopticGPT team’s status before budgeting any credit. The [OpenAI-compatible base](https://vercel.com/docs/ai-gateway/sdks-and-apis/openai-chat-completions) is `https://ai-gateway.vercel.sh/v1`. [Zero retention and no training](https://vercel.com/docs/ai-gateway/security-and-compliance/zdr) are separate upstream controls.
- **OpenAI** has [conditional complimentary daily token offers](https://help.openai.com/en/articles/10306912-sharing-feedback-evaluation-and-fine-tuning-data-and-api-inputs-and-outputs-with-openai) for eligible organizations that share content. Eligibility, model groups, balance and quotas vary. Shared traffic must exclude confidential, personal and sensitive material. Do not rely on this for pastoral conversations.
- **Cohere** offers [trial access](https://docs.cohere.com/docs/rate-limits) up to 1,000 calls/month, typically 20/minute for Command A variants. Production uses paid credentials. **IBM watsonx.ai Lite** lists [300,000 tokens or data points a month](https://cloud.ibm.com/catalog/services/watsonxai-runtime), about 58 of these questions. Check specific model availability and terms before use.
- **Alibaba Cloud** offers [some introductory quotas](https://www.alibabacloud.com/help/en/model-studio/model-pricing), including 1 million tokens on Qwen3.8 Flash International, subject to activation rules and a 90-day window. Qwen3.7 Flash International has no equivalent allowance. **Scaleway** advertises [1 million introductory tokens](https://www.scaleway.com/en/generative-apis/) for new customers. Both offers can transition to usage charges.
- **MiniMax** lists [M3.1 Flash at $0.15/$0.60](https://platform.minimax.io/docs/pricing/overview) per million input/output tokens. **Together** lists [DeepSeek V4.1 Flash 1214 at $0.24/$0.96](https://www.together.ai/pricing). **Fireworks** lists [the same version at $0.15/$0.60 Standard](https://fireworks.ai/pricing), with slower Flex pricing. All three exceed the $25 allocation at 90,000 questions.
- **ModelScope** lists [DeepSeek Flash 1214 at two Magicubes per request](https://modelscope.cn/models/deepseek-ai/DeepSeek-V4.1-Flash-1214). **AMD Radeon Cloud** uses [points and rate limits](https://amd-aim.github.io/radeon-cloud-docs/guides/token-factory/). Recurring no-cost public production availability was not verified for either. **Venice** lists [metered API access](https://docs.venice.ai/pricing) even on free accounts. **Ollama** distinguishes [metered cloud pricing](https://ollama.com/pricing) from running a local model on hardware you provide.
- **Offline generation** with [Qwen3 0.6B](OFFLINE-MODELS.md) avoids per-question provider charges. It uses a smaller model and local study notes. Device storage, the download, hosting and battery still matter.

## Catalog coverage and verification limits

The [Free LLM directory](https://free-llm.com/) provided leads. The operational comparisons use the vendors’ own documentation and public catalogs. The following snapshot covers all qualifying **text model routes** in two major catalogs at the time of the check. A route may be listed by both gateways. A listing establishes advertised pricing only. Access, capacity, country eligibility, content rules, key scope, actual prompt caps, Arabic quality and commercial terms are unverified unless specifically mentioned. No finite list covers every private agreement, geographically restricted API, grant, promotion, consumer app, self-host or newly released model.

### Zero input and output token prices

- [OpenRouter catalog](https://openrouter.ai/api/v1/models) had 12 named free routes and its free router. `prime-intellect/intellect-4:free`, `recursive/flint-v1.1:free`, `scaledown/toolcall:free`, `liquid/lfm-3-1.7b:free`, `particle-ai/particle-1:free`, `nvidia/nemotron-3.5-super-vl:free`, `z-ai/glm-5.3:free`, `nvidia/nemotron-3.5-lightning:free`, `nvidia/nemotron-3-ultra-550b-a55b:free`, `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free`, `google/gemma-4-26b-a4b-it:free`, `google/gemma-4-31b-it:free`, `openrouter/free`.
- [Vercel catalog](https://ai-gateway.vercel.sh/v1/models) had six matches. `langchain/raven-1`, `nvidia/nemotron-3.5-lightning-free`, `recursive/flint-v1.1`, `reflection/beam-contributor`, `scaledown/toolcall`, `stealth/glyph-cluster`.
- [NVIDIA on OpenRouter](https://openrouter.ai/nvidia/nemotron-3.5-lightning:free) warns against personal and confidential data and logs usage under trial terms. [NVIDIA on Vercel](https://vercel.com/ai-gateway/models/nvidia/nemotron-3.5-lightning-free) explicitly limits this free model to trials. [Beam Contributor](https://vercel.com/ai-gateway/models/reflection/beam-contributor) permits use for model improvement. [Glyph Cluster](https://vercel.com/ai-gateway/models/stealth/glyph-cluster) retains prompts and outputs. [Toolcall](https://vercel.com/ai-gateway/models/scaledown/toolcall) selects a function and [Raven](https://vercel.com/ai-gateway/models/langchain/raven-1) evaluates agent traces. These specialists do not replace a chat model. Check [OpenRouter provider data policies](https://openrouter.ai/docs/guides/privacy/data-collection) for each chosen endpoint.

### Low-cost route inventory

The screen uses text output without audio output, positive base rates up to **$0.20 input and $1.00 output per million tokens**, and no explicit positive per-request charge in the retrieved fields. It excludes floating OpenRouter IDs starting with a tilde. Tool-only routes with a zero output price can charge separately and are omitted here. A model can still be unsuitable for chat or have other charges. The screen includes batch-only and specialized options for completeness. Batch is for background work.

**T** means the gateway advertises tool support and **R** means it advertises a reasoning parameter or tag. A dash means that indicator was absent. The monthly column uses 90,000 questions and the same 25% headroom. This is a comparison at the displayed base rates. Actual providers may offer different rate pairs, context tiers, promotional terms, quantization, retention or throughput. Check a live endpoint pair before committing to a budget.

<details>
<summary>OpenRouter · 124 low-cost routes including batch and trusted execution variants</summary>

Source is the [OpenRouter model list](https://openrouter.ai/api/v1/models). Of these routes, 98 had no suffix.

| Route | Input $/M | Output $/M | Flags | 90k $/mo |
| --- | ---: | ---: | --- | ---: |
| `meta-llama/llama-3.1-8b-instruct` | 0.02 | 0.04 | T- | 12.83 |
| `z-ai/glm-5.3-flash:batch` | 0.023 | 0.068 | TR | 16.23 |
| `mistralai/mistral-nemo` | 0.029 | 0.03 | T- | 16.71 |
| `thinkingmachines/inkling-2-mini` | 0.02475 | 0.099 | TR | 19.21 |
| `nvidia/nemotron-3.5-lightning` | 0.025 | 0.1 | TR | 19.41 |
| `openai/gpt-oss-20b:batch` | 0.024 | 0.112 | TR | 19.71 |
| `qwen/qwen4-35b-a3b` | 0.02 | 0.15 | TR | 20.25 |
| `deepseek/deepseek-v4.1-flash-1214` | 0.013 | 0.21 | TR | 20.76 |
| `upstage/solar-mini-4-5` | 0.03 | 0.12 | TR | 23.29 |
| `sao10k/l3-lunaris-8b` | 0.04 | 0.05 | -- | 23.63 |
| `qwen/qwen3.7-flash` | 0.03 | 0.13 | TR | 23.96 |
| `openai/gpt-oss-20b` | 0.03 | 0.13 | TR | 23.96 |
| `google/gemma-4-26b-a4b-it:tee` | 0.032 | 0.117 | TR | 24.10 |
| `openai/gpt-oss-120b:batch` | 0.0296 | 0.136 | TR | 24.17 |
| `deepseek/deepseek-v4.1-flash-1214:batch` | 0.027 | 0.159 | TR | 24.40 |
| `inference-net/schematron-v2-turbo` | 0.03 | 0.15 | -- | 25.31 |
| `qwen/qwen4-35b-a3b:tee` | 0.029 | 0.175 | TR | 26.49 |
| `amazon/nova-micro-v1` | 0.035 | 0.14 | T- | 27.17 |
| `tencent/hy4.1-flash` | 0.035 | 0.1405 | TR | 27.20 |
| `tencent/hy4-flash` | 0.035 | 0.1405 | TR | 27.20 |
| `qwen/qwen4-35b-a3b:batch` | 0.03 | 0.18 | TR | 27.34 |
| `deepseek/deepseek-v4.1-flash-1017:batch` | 0.035 | 0.149 | TR | 27.78 |
| `cohere/command-r7b-12-2024` | 0.0375 | 0.15 | T- | 29.11 |
| `mistralai/mistral-5-nano` | 0.042 | 0.12 | TR | 29.36 |
| `mistralai/mistral-small-24b-instruct-2501` | 0.05 | 0.08 | -- | 30.71 |
| `google/gemma-3-4b-it` | 0.05 | 0.1 | -- | 32.06 |
| `deepseek/deepseek-v4-flash-0731:batch` | 0.048 | 0.144 | TR | 34.02 |
| `tencent/hy-mt2-1.8b` | 0.044 | 0.177 | -- | 34.22 |
| `deepseek/deepseek-v4.1-flash:batch` | 0.05 | 0.15 | TR | 35.44 |
| `google/gemma-3-12b-it` | 0.05 | 0.15 | T- | 35.44 |
| `ibm-granite/granite-4.2-8b` | 0.06 | 0.15 | TR | 40.50 |
| `inference-net/schematron-v2-small` | 0.05 | 0.23 | -- | 40.84 |
| `subquadratic/subq-savant-1.5` | 0.05 | 0.25 | TR | 42.19 |
| `anthropic/claude-haiku-5.5:batch` | 0.05 | 0.25 | TR | 42.19 |
| `openai/gpt-6-luna-pro:batch` | 0.05 | 0.25 | TR | 42.19 |
| `openai/gpt-6-luna:batch` | 0.05 | 0.25 | TR | 42.19 |
| `deepseek/deepseek-v4-flash-0731` | 0.06 | 0.18 | TR | 42.53 |
| `google/gemma-4-31b-it` | 0.069 | 0.115 | TR | 42.69 |
| `mistralai/ministral-8b-2512:batch` | 0.075 | 0.075 | T- | 43.03 |
| `microsoft/phi-4` | 0.07 | 0.14 | -- | 44.89 |
| `thinkingmachines/inkling-2-mini:tee` | 0.06 | 0.24 | TR | 46.58 |
| `amazon/nova-lite-v1` | 0.06 | 0.24 | T- | 46.58 |
| `meta-llama/llama-3.2-3b-instruct` | 0.05 | 0.33 | -- | 47.59 |
| `gryphe/mythomax-l2-13b` | 0.08 | 0.11 | -- | 47.93 |
| `prism-ml/ternary-bonsai-2-9b` | 0.08 | 0.13 | TR | 49.28 |
| `qwen/qwen3.5-flash-02-23` | 0.065 | 0.26 | TR | 50.46 |
| `google/gemma-3-27b-it` | 0.08 | 0.16 | T- | 51.30 |
| `qwen/qwen3.5-9b` | 0.085 | 0.125 | TR | 51.47 |
| `mistralai/mistral-small-3.2-24b-instruct` | 0.075 | 0.2 | T- | 51.47 |
| `openai/gpt-5-nano` | 0.05 | 0.4 | TR | 52.31 |
| `inclusionai/ling-3.1-flash` | 0.075 | 0.225 | TR | 53.16 |
| `google/gemma-4-26b-a4b-it` | 0.075 | 0.225 | TR | 53.16 |
| `liquid/lfm-3-1.7b` | 0.08 | 0.2 | TR | 54.00 |
| `z-ai/glm-5.3-flash` | 0.075 | 0.25 | TR | 54.84 |
| `tencent/hy-mt2-30b-a3b` | 0.074 | 0.295 | -- | 57.38 |
| `tencent/hy-mt2-7b` | 0.074 | 0.295 | -- | 57.38 |
| `rekaai/reka-edge` | 0.1 | 0.1 | T- | 57.38 |
| `mistralai/ministral-3b-2512` | 0.1 | 0.1 | T- | 57.38 |
| `z-ai/glm-4.7-flash` | 0.0605 | 0.4 | TR | 57.63 |
| `deepseek/deepseek-v4-flash` | 0.09 | 0.18 | TR | 57.71 |
| `mistralai/mistral-small-2603:batch` | 0.075 | 0.3 | TR | 58.22 |
| `openai/gpt-4o-mini:batch` | 0.075 | 0.3 | T- | 58.22 |
| `mistralai/mistral-5-flash` | 0.084 | 0.24 | TR | 58.73 |
| `meta/muse-ember-1.1` | 0.07 | 0.35 | TR | 59.06 |
| `qwen/qwen3-32b` | 0.08 | 0.28 | TR | 59.40 |
| `bytedance/ui-tars-1.5-7b` | 0.1 | 0.2 | -- | 64.13 |
| `rekaai/reka-flash-3` | 0.1 | 0.2 | -R | 64.13 |
| `nvidia/nemotron-3-super-120b-a12b` | 0.075 | 0.4 | TR | 64.97 |
| `google/gemma-4-31b-it:tee` | 0.096 | 0.296 | TR | 68.58 |
| `particle-ai/particle-1` | 0.07 | 0.5 | TR | 69.19 |
| `deepseek/deepseek-v4.1-flash-1017` | 0.098 | 0.294 | TR | 69.46 |
| `upstage/solar-pro-4-contributor` | 0.09 | 0.36 | TR | 69.86 |
| `openai/gpt-oss-120b` | 0.09 | 0.36 | TR | 69.86 |
| `mistralai/voxtral-small-24b-2507` | 0.1 | 0.3 | T- | 70.88 |
| `qwen/qwen3-30b-a3b-instruct-2507` | 0.1 | 0.3 | T- | 70.88 |
| `meta-llama/llama-4-scout` | 0.1 | 0.3 | T- | 70.88 |
| `prism-ml/ternary-bonsai-2-27b` | 0.075 | 0.5 | TR | 71.72 |
| `liquid/lfm-2.5-24b-a2b` | 0.05 | 0.7 | TR | 72.56 |
| `z-ai/glm-5.3-flash:tee` | 0.08 | 0.5 | TR | 74.25 |
| `qwen/qwen3-14b` | 0.12 | 0.24 | TR | 76.95 |
| `prime-intellect/intellect-4` | 0.1 | 0.4 | TR | 77.63 |
| `bytedance-seed/seed-2.0-mini` | 0.1 | 0.4 | TR | 77.63 |
| `google/gemini-2.5-flash-lite` | 0.1 | 0.4 | TR | 77.63 |
| `openai/gpt-4.1-nano` | 0.1 | 0.4 | T- | 77.63 |
| `cognitivecomputations/dolphin-mistral-24b-venice-edition` | 0.1 | 0.45 | -- | 81.00 |
| `meta/muse-ember` | 0.1 | 0.5 | TR | 84.38 |
| `anthropic/claude-haiku-5.5` | 0.1 | 0.5 | TR | 84.38 |
| `openai/gpt-6-luna-pro` | 0.1 | 0.5 | TR | 84.38 |
| `openai/gpt-6-luna` | 0.1 | 0.5 | TR | 84.38 |
| `inclusionai/lingsante-3.1-air-vl` | 0.12 | 0.36 | TR | 85.05 |
| `mistralai/ministral-8b-2512` | 0.15 | 0.15 | T- | 86.06 |
| `xiaomi/mimo-v2.6-flash` | 0.14 | 0.28 | TR | 89.78 |
| `reflection/beam-1.0-501b-a23b` | 0.125 | 0.4 | TR | 90.28 |
| `openai/gpt-5.6-luna-pro:batch` | 0.1 | 0.6 | TR | 91.13 |
| `openai/gpt-5.6-luna:batch` | 0.1 | 0.6 | TR | 91.13 |
| `openai/gpt-5.4-nano:batch` | 0.1 | 0.625 | TR | 92.81 |
| `qwen/qwen3-30b-a3b` | 0.12 | 0.5 | TR | 94.50 |
| `meta-llama/llama-guard-4-12b` | 0.18 | 0.18 | -- | 103.28 |
| `deepseek/deepseek-v4.1-flash` | 0.13 | 0.59 | TR | 105.64 |
| `mistralai/codestral-2508:batch` | 0.15 | 0.45 | T- | 106.31 |
| `nvidia/nemotron-3.5-super-vl` | 0.15 | 0.47 | TR | 107.66 |
| `qwen/qwen3.8-omni-flash` | 0.15 | 0.47 | TR | 107.66 |
| `qwen/qwen3.8-flash` | 0.15 | 0.47 | TR | 107.66 |
| `thinkingmachines/inkling-2-small` | 0.15 | 0.5 | TR | 109.69 |
| `openai/gpt-oss-safeguard-20b` | 0.17 | 0.36 | TR | 110.36 |
| `google/gemini-3.1-flash-lite-image:batch` | 0.125 | 0.75 | -R | 113.91 |
| `google/gemini-3.1-flash-lite:batch` | 0.125 | 0.75 | TR | 113.91 |
| `qwen/qwen3-coder-next` | 0.12 | 0.8 | T- | 114.75 |
| `mistralai/ministral-14b-2512` | 0.2 | 0.2 | T- | 114.75 |
| `minimax/minimax-m3.1-flash` | 0.15 | 0.6 | TR | 116.44 |
| `upstage/solar-pro4` | 0.15 | 0.6 | TR | 116.44 |
| `mistralai/mistral-small-2603` | 0.15 | 0.6 | TR | 116.44 |
| `qwen/qwen3-vl-30b-a3b-instruct` | 0.15 | 0.6 | T- | 116.44 |
| `qwen/qwen3-coder-30b-a3b-instruct` | 0.15 | 0.6 | T- | 116.44 |
| `cohere/command-r-08-2024` | 0.15 | 0.6 | T- | 116.44 |
| `openai/gpt-4o-mini` | 0.15 | 0.6 | T- | 116.44 |
| `openai/gpt-4o-mini-2024-07-18` | 0.15 | 0.6 | T- | 116.44 |
| `qwen/qwen3.6-35b-a3b` | 0.12 | 0.9 | TR | 121.50 |
| `qwen/qwen3-235b-a22b-2507` | 0.14 | 0.8 | T- | 124.88 |
| `qwen/qwen3.5-35b-a3b` | 0.14 | 1 | TR | 138.38 |
| `ricursiveai/ripple-65b-preview` | 0.2 | 0.6 | -R | 141.75 |
| `kt/midm-k-3.0-pro` | 0.2 | 0.8 | TR | 155.25 |
| `openai/gpt-4.1-mini:batch` | 0.2 | 0.8 | T- | 155.25 |
| `qwen/qwen3-coder-flash` | 0.195 | 0.975 | T- | 164.53 |

</details>

<details>
<summary>Vercel AI Gateway · 77 low-cost routes</summary>

Source is the [Vercel AI Gateway model list](https://ai-gateway.vercel.sh/v1/models). The team’s $5 allowance only covers eligible routes.

| Route | Input $/M | Output $/M | Flags | 90k $/mo |
| --- | ---: | ---: | --- | ---: |
| `inclusionai/ling-3.0-flash` | 0.021 | 0.063 | TR | 14.88 |
| `mistral/mistral-nemo` | 0.029 | 0.03 | T- | 16.71 |
| `upstage/solar-mini-4.5` | 0.03 | 0.12 | TR | 23.29 |
| `alibaba/qwen3.7-flash` | 0.03 | 0.13 | TR | 23.96 |
| `openai/gpt-oss-20b` | 0.03 | 0.14 | TR | 24.64 |
| `inference-net/schematron-v2-turbo` | 0.03 | 0.15 | -- | 25.31 |
| `amazon/nova-micro` | 0.035 | 0.14 | T- | 27.17 |
| `tencent/hy-mt2-lite` | 0.044 | 0.177 | -- | 34.22 |
| `google/gemini-2.5-flash-lite-batch` | 0.05 | 0.2 | TR | 38.81 |
| `inference-net/schematron-v2-small` | 0.05 | 0.23 | -- | 40.84 |
| `nvidia/nemotron-3.5-lightning` | 0.06 | 0.16 | TR | 41.18 |
| `anthropic/claude-haiku-5.5-batch` | 0.05 | 0.25 | TR | 42.19 |
| `openai/gpt-6-luna-batch` | 0.05 | 0.25 | TR | 42.19 |
| `subquadratic/subq-savant-1.4` | 0.05 | 0.25 | TR | 42.19 |
| `subquadratic/subq-savant-1.5` | 0.05 | 0.25 | TR | 42.19 |
| `nvidia/nemotron-nano-9b-v2` | 0.06 | 0.23 | TR | 45.90 |
| `amazon/nova-lite` | 0.06 | 0.24 | T- | 46.58 |
| `openai/gpt-oss-safeguard-20b` | 0.07 | 0.2 | TR | 48.94 |
| `openai/gpt-5-nano` | 0.05 | 0.4 | TR | 52.31 |
| `inclusionai/ling-3.0-flash-fin` | 0.075 | 0.22 | TR | 52.82 |
| `inclusionai/ling-3.0-flash-sante` | 0.075 | 0.22 | TR | 52.82 |
| `inclusionai/ling-3.0-flash-vl` | 0.075 | 0.22 | TR | 52.82 |
| `tencent/hy4-flash` | 0.07 | 0.281 | TR | 54.41 |
| `tencent/hy4.1-flash` | 0.07 | 0.281 | TR | 54.41 |
| `alibaba/qwen4-35b-a3b` | 0.06 | 0.36 | TR | 54.68 |
| `mistral/ministral-3b` | 0.1 | 0.1 | T- | 57.38 |
| `tencent/hy-mt2-plus` | 0.074 | 0.295 | -- | 57.38 |
| `tencent/hy-mt2-pro` | 0.074 | 0.295 | -- | 57.38 |
| `zai/glm-4.7-flashx` | 0.06 | 0.4 | TR | 57.38 |
| `openai/gpt-4o-mini-batch` | 0.075 | 0.3 | T- | 58.22 |
| `thinkingmachines/inkling-2-mini` | 0.075 | 0.3 | TR | 58.22 |
| `meta/muse-ember-1.1` | 0.07 | 0.35 | TR | 59.06 |
| `zai/glm-4.7-flash` | 0.07 | 0.4 | TR | 62.44 |
| `particle/particle-1` | 0.07 | 0.5 | TR | 69.19 |
| `liquid/lfm2.5-24b-a2b` | 0.05 | 0.7 | TR | 72.56 |
| `mistral/mistral-5-nano` | 0.105 | 0.3 | TR | 73.41 |
| `inception/mercury-3` | 0.1 | 0.35 | TR | 74.25 |
| `alibaba/qwen-3-14b` | 0.12 | 0.24 | TR | 76.95 |
| `alibaba/qwen3.5-flash` | 0.1 | 0.4 | TR | 77.63 |
| `google/gemini-2.5-flash-lite` | 0.1 | 0.4 | TR | 77.63 |
| `openai/gpt-4.1-nano` | 0.1 | 0.4 | T- | 77.63 |
| `deepseek/deepseek-v4-flash` | 0.13 | 0.26 | TR | 83.36 |
| `deepseek/deepseek-v4-flash-0731` | 0.13 | 0.26 | TR | 83.36 |
| `anthropic/claude-haiku-5.5` | 0.1 | 0.5 | TR | 84.38 |
| `meta/muse-ember` | 0.1 | 0.5 | TR | 84.38 |
| `openai/gpt-6-luna` | 0.1 | 0.5 | TR | 84.38 |
| `openai/gpt-oss-120b` | 0.1 | 0.5 | TR | 84.38 |
| `mistral/ministral-8b` | 0.15 | 0.15 | T- | 86.06 |
| `xiaomi/mimo-v2.6-flash` | 0.14 | 0.28 | TR | 89.78 |
| `reflection/beam` | 0.125 | 0.4 | TR | 90.28 |
| `openai/gpt-5.6-luna-batch` | 0.1 | 0.6 | TR | 91.13 |
| `openai/gpt-5.4-nano-batch` | 0.1 | 0.625 | TR | 92.81 |
| `alibaba/qwen-3-30b` | 0.12 | 0.5 | TR | 94.50 |
| `google/gemma-4-31b-it` | 0.14 | 0.4 | TR | 97.88 |
| `meta/llama-guard-4-12b` | 0.18 | 0.18 | -- | 103.28 |
| `alibaba/qwen3.8-flash` | 0.15 | 0.47 | TR | 107.66 |
| `alibaba/qwen3.8-omni-flash` | 0.15 | 0.47 | TR | 107.66 |
| `paperinstruments/ultramarine-1-flash` | 0.15 | 0.5 | TR | 109.69 |
| `zai/glm-5.3-flash` | 0.15 | 0.5 | TR | 109.69 |
| `tencent/hy3` | 0.14 | 0.58 | TR | 110.03 |
| `google/gemini-3.1-flash-lite-batch` | 0.125 | 0.75 | TR | 113.91 |
| `mistral/ministral-14b` | 0.2 | 0.2 | T- | 114.75 |
| `alibaba/qwen-3-32b` | 0.15 | 0.6 | TR | 116.44 |
| `alibaba/qwen3-coder-30b-a3b` | 0.15 | 0.6 | T- | 116.44 |
| `google/gemma-4-26b-a4b-it` | 0.15 | 0.6 | TR | 116.44 |
| `minimax/minimax-m3.1-flash` | 0.15 | 0.6 | TR | 116.44 |
| `mistral/mistral-small` | 0.15 | 0.6 | T- | 116.44 |
| `openai/gpt-4o-mini` | 0.15 | 0.6 | T- | 116.44 |
| `openai/gpt-oss-safeguard-120b` | 0.15 | 0.6 | TR | 116.44 |
| `upstage/solar-pro-4` | 0.15 | 0.6 | TR | 116.44 |
| `nvidia/nemotron-3-super-120b-a12b` | 0.15 | 0.65 | TR | 119.81 |
| `meta/llama-4-scout` | 0.17 | 0.66 | T- | 130.61 |
| `nvidia/nemotron-3.5-super-vl` | 0.2 | 0.5 | TR | 135.00 |
| `nvidia/nemotron-nano-12b-v2-vl` | 0.2 | 0.6 | TR | 141.75 |
| `openai/gpt-4.1-mini-batch` | 0.2 | 0.8 | T- | 155.25 |
| `alibaba/qwen3-vl-instruct` | 0.2 | 0.88 | T- | 160.65 |
| `openai/gpt-6-luna-fast` | 0.2 | 1 | TR | 168.75 |

</details>

## Before enabling an online route

Keep reader consent specific to the chosen provider and its upstream processing. On a missing key, oversized prompt or exhausted quota, return a clear message with local options. Avoid silent paid fallback, additional providers, billable searches and automatic prompt logging. Run the [English and Arabic evaluation](MODEL-SELECTION.md#bilingual-test-for-the-application) on identical evidence, including an unsupported question and cross-language citations. [GLM-4.7-Flash](https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/) is advertised as multilingual. Accuracy on Coptic vocabulary and patristic attributions still needs review.
