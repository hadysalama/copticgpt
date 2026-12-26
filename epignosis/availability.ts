// Only these three counts from the key API are relevant to free inference.
// Never keep the response, user identifiers, credits or account details.
export function dailyRequests(value: unknown) {
  if (!value || typeof value !== 'object' || !('data' in value)) return
  const data = value.data
  if (!data || typeof data !== 'object' || !('free_model_daily_requests' in data)) return
  const counts = data.free_model_daily_requests
  if (!counts || typeof counts !== 'object') return
  const { limit, remaining, used } = counts as Record<string, unknown>
  if (typeof limit !== 'number' || typeof remaining !== 'number' || typeof used !== 'number') return
  if (![limit, remaining, used].every((v) => Number.isSafeInteger(v) && v >= 0)) return
  if (!limit || remaining !== Math.max(0, limit - used)) return
  return { limit, remaining, used }
}

const midnight = (now: number) => (Math.floor(now / 86_400_000) + 1) * 86_400_000

function resetAt(response: Response) {
  const reset = Number(response.headers.get('x-ratelimit-reset'))
  if (Number.isFinite(reset) && reset > 0) return reset < 1e12 ? reset * 1000 : reset
}

// Only retry a short, explicitly requested delay once. A refusal to retry
// overrides both headers, including a zero-second reset.
export function retryDelay(response: Response, now = Date.now()) {
  if (![429, 503].includes(response.status) || response.headers.get('x-should-retry') === 'false') return
  const after = response.headers.get('retry-after')?.trim()
  const until = !after
    ? resetAt(response)
    : /^\d+$/.test(after)
      ? now + Number(after) * 1000
      : /GMT$/i.test(after)
        ? Date.parse(after)
        : undefined
  if (until !== undefined && until >= now && until - now <= 8000) return until - now
}

// Busy endpoints and key-specific daily limits are distinct. Planner and
// answer calls share this cache, including the single in-flight status check.
export class FreeQuota {
  private until = 0
  private freshUntil = 0
  private remaining?: number
  private counts?: ReturnType<typeof dailyRequests>
  private pending?: Promise<void>
  private readonly key?: string

  constructor(apiKey?: string) {
    this.key = apiKey
  }
  exhausted() {
    return Date.now() < this.until
  }
  observed() {
    return Date.now() < this.freshUntil ? this.counts : undefined
  }
  private async refresh() {
    if (!this.key || this.exhausted() || Date.now() < this.freshUntil) return
    if (!this.pending) {
      const started = Date.now()
      this.pending = fetch('https://openrouter.ai/api/v1/key', {
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(1600),
        headers: { Authorization: 'Bearer ' + this.key },
      })
        .then(async (r) => (r.ok ? dailyRequests(await r.json()) : undefined))
        .catch(() => undefined)
        .then((counts) => {
          this.freshUntil = Math.min(midnight(started), Date.now() + (counts ? 60_000 : 20_000))
          this.counts = counts
          this.remaining = counts?.remaining
          if (this.remaining === 0) this.until = midnight(started)
        })
        .finally(() => {
          this.pending = undefined
        })
    }
    await this.pending
  }
  async available(planner: boolean) {
    await this.refresh()
    // Reserve the final provider call for the answer. Only confirmed
    // exhaustion suppresses an answer, since a failed call can be free.
    return (
      !this.exhausted() &&
      (!planner || !this.observed() || this.remaining === undefined || this.remaining > 1)
    )
  }
  dispatched() {
    if (this.remaining !== undefined) this.remaining = Math.max(0, this.remaining - 1)
  }
  async check(response: Response) {
    if (response.status !== 429) return
    const error = await response.json().catch(() => null)
    const message = String(error?.error?.message ?? '')
    if (
      /\bfree[-_ ]models?[-_ ]per[-_ ]day\b|\bfree (?:models?|requests?)\b.{0,45}\b(?:per day|daily)\b|\bdaily\b.{0,45}\bfree (?:models?|requests?)\b/i.test(
        message,
      )
    ) {
      const now = Date.now()
      const reset = resetAt(response)
      this.until = reset && reset > now ? Math.min(reset, midnight(now)) : midnight(now)
      this.freshUntil = this.until
      this.counts = undefined
      this.remaining = 0
    } else if (this.remaining === 0) {
      // A late competing request may have claimed the last slot.
      this.freshUntil = 0
      await this.refresh()
    }
  }
}
