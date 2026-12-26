# Shared free requests

Dev and Tester use the same preview database and free OpenRouter account. The app checks the [daily free-model allowance](https://openrouter.ai/docs/api/api-reference/api-keys/get-current-api-key) before inference. It keeps only the limit, used and remaining request counts. A failed check leaves the provider allowance unknown. A saved guide, an offline answer or an evidence-only request for a user-supplied model needs no shared inference call.

Each outgoing shared inference attempt takes one slot. A question might use one slot for an answer, another for planning, or more for retries. A planner cannot spend the last available slot. An aborted or failed call still counts locally because the provider may have received it. A retry must reserve another slot. The Dev activity details show these reservations. The tester sees the answer or any available readings.

The app uses the lower of the current provider allowance and `DAILY_AI_LIMIT` (200 by default, 0 disables shared calls). It also enforces 20 attempts per UTC minute. Provider-side limits can be stricter. See [OpenRouter limits](https://openrouter.ai/docs/api/reference/limits) and [retry guidance](https://openrouter.ai/docs/api/reference/errors-and-debugging). A confirmed daily limit pauses shared inference until the indicated reset or midnight UTC. A single busy endpoint does not mark all models exhausted. The server permits one short wait of up to eight seconds and honors explicit retry refusals. It sets no output-token cap.

## Database setup

With the preview database connection already supplied to the process in `DIAGNOSTICS_DATABASE_URL`, run `node scripts/diagnostics.ts --init` before deploying a new environment. The counter table has one row per active UTC day. It holds a date, daily count, minute timestamp and minute count. It contains no user or question identifiers. An atomic update under the row lock accounts for calls from concurrent instances. If the database is configured and cannot confirm a reservation, the app keeps the sources and skips shared inference. A standalone installation with no database uses a separate counter in each server process.

Each server checks the provider’s daily counts at most once per minute during ordinary use. If the counter starts mid-day, the higher of previously reserved calls and provider-reported usage is the starting count. Billing totals and API keys are never returned to clients. Only zero-price routes are eligible with the hosted key. Paid models require a user's own credentials. This control does not cover hosting, database, storage, embedding or external search costs.

## Pastoral questions

The [free NVIDIA endpoint](https://openrouter.ai/nvidia/nemotron-3.5-super-vl:free) asks users to keep personal and confidential data out of requests. On NVIDIA and automatic routes, a direct question about changing confessors uses a saved diocesan guide. Other detected pastoral questions use a general topic or verse reference. Earlier detected personal turns stay out of those model requests. These checks rely on patterns and cannot identify every sensitive message. Use Offline for private matters and avoid personal details in online questions.
