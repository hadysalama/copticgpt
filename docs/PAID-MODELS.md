# Dev model comparison

In [Dev](https://copticgpt-dev.vercel.app), open Settings → Paid reasoning models. Prices and the monthly estimate are visible without an API key. To test a model, use your own funded OpenRouter key with a spending limit. The key lasts in memory for this tab. Return to free models or reload to clear it. Changing between these presets stays on OpenRouter. An unrelated provider always requires a fresh key.

The comparison uses 1,000 users × 3 questions × 30 days and an allowance of 25% more calls. Each of the 112,500 calls consumes 4,500 input and 600 output tokens including reasoning. Input and output rates are USD per million tokens. The listed rates are ceilings on specific routes checked on December 25, 2026. Availability and promotions change. External fees, hosting, database, long-context surcharges and web search are extra. A provider cap on the key is necessary to enforce a monthly maximum.

| Model and price feed | Route | Input | Output | Monthly |
|---|---|---:|---:|---:|
| [DeepSeek V4.1 Flash 1214](https://openrouter.ai/api/v1/models/deepseek/deepseek-v4.1-flash-1214/endpoints) | `primalabs/mxfp4` or `relace/prime` | $0.02 | $0.1 | $16.88 |
| [Inkling 2 Mini](https://openrouter.ai/api/v1/models/thinkingmachines/inkling-2-mini/endpoints) | `darkbloom/nvfp4` | $0.02475 | $0.099 | $19.21 |
| [Nemotron 3.5 Lightning](https://openrouter.ai/api/v1/models/nvidia/nemotron-3.5-lightning/endpoints) | `fireworks/spot` | $0.025 | $0.1 | $19.41 |
| [Qwen4 35B A3B](https://openrouter.ai/api/v1/models/qwen/qwen4-35b-a3b/endpoints) | `venice/fp8` | $0.02 | $0.15 | $20.25 |
| [Solar Mini 4.5](https://openrouter.ai/api/v1/models/upstage/solar-mini-4-5/endpoints) | `upstage/zdr` | $0.03 | $0.12 | $23.29 |
| [Qwen3.7 Flash](https://openrouter.ai/api/v1/models/qwen/qwen3.7-flash/endpoints) | `alibaba` | $0.03 | $0.13 | $23.96 |
| [Gemma 4 26B](https://openrouter.ai/api/v1/models/google/gemma-4-26b-a4b-it/endpoints) | `darkbloom/int4` | $0.032878 | $0.120553 | $24.78 |
| [Tencent HY4.1 Flash](https://openrouter.ai/api/v1/models/tencent/hy4.1-flash/endpoints) | `tencent/fp8` | $0.035 | $0.1405 | $27.20 |
| [GLM 5.3 Flash](https://openrouter.ai/api/v1/models/z-ai/glm-5.3-flash/endpoints) | `wafer/us` | $0.042 | $0.184 | $33.68 |
| [Mistral 5 Nano](https://openrouter.ai/api/v1/models/mistralai/mistral-5-nano/endpoints) | `mistral/zdr` | $0.0525 | $0.15 | $36.70 |
| [Granite 4.2 8B](https://openrouter.ai/api/v1/models/ibm-granite/granite-4.2-8b/endpoints) | `coreweave/bf16` | $0.06 | $0.15 | $40.50 |
| [SubQ Savant 1.5](https://openrouter.ai/api/v1/models/subquadratic/subq-savant-1.5/endpoints) | `subquadratic` | $0.05 | $0.25 | $42.19 |
| [GPT-6 Luna Flex](https://openrouter.ai/api/v1/models/openai/gpt-6-luna/endpoints) | `openai/flex` | $0.05 | $0.25 | $42.19 |
| [Gemma 4 31B](https://openrouter.ai/api/v1/models/google/gemma-4-31b-it/endpoints) | `primeintellect/fp8` | $0.069 | $0.115 | $42.69 |
| [GPT-5 Nano](https://openrouter.ai/api/v1/models/openai/gpt-5-nano/endpoints) | `azure` | $0.05 | $0.4 | $52.31 |
| [Muse Ember 1.1](https://openrouter.ai/api/v1/models/meta/muse-ember-1.1/endpoints) | `meta` | $0.07 | $0.35 | $59.06 |
| [Nemotron 3 Super 120B](https://openrouter.ai/api/v1/models/nvidia/nemotron-3-super-120b-a12b/endpoints) | `deepinfra/bf16` | $0.075 | $0.4 | $64.97 |
| [Mistral 5 Flash](https://openrouter.ai/api/v1/models/mistralai/mistral-5-flash/endpoints) | `mistral/zdr` | $0.105 | $0.3 | $73.41 |
| [INTELLECT-4](https://openrouter.ai/api/v1/models/prime-intellect/intellect-4/endpoints) | `primeintellect/mxfp8` | $0.1 | $0.4 | $77.63 |
| [Claude Haiku 5.5](https://openrouter.ai/api/v1/models/anthropic/claude-haiku-5.5/endpoints) | `anthropic` | $0.1 | $0.5 | $84.38 |
| [GLM 5.3](https://openrouter.ai/api/v1/models/z-ai/glm-5.3/endpoints) | `relace/fp4` | $0.0698 | $1.32 | $124.44 |

DeepSeek Flash 1214 is a useful starting point. At 4,000 output tokens, the example rises to $55.13 before other services. A mix of 90% DeepSeek Flash 1214 and 10% Claude Haiku 5.5 costs about $23.63 at 600 output tokens. There is no automatic switch to a paid model.

[Model cards](https://openrouter.ai/api/v1/models) supply supported efforts and defaults. DeepSeek Flash 1214 lists max, high, low and none. Gemma 4 and Nemotron Lightning offer a switch. Some models require reasoning. A model's own selection applies across workflows. Reload to refresh choices. [Provider routing](https://openrouter.ai/docs/guides/routing/provider-selection) pins hosts and price ceilings. The server only provides public linked readings or original study notes to this browser workflow. Paid answers go directly between the browser and OpenRouter.

The hosted server key remains limited to zero-price models. The preview per-process limit applies to its generation requests. Client-key requests still meet the general per-client rate limit. Tester and production do not expose the Dev picker. Generic provider settings are separate.
