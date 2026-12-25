// Per application instance. Only a confirmed shared free quota pauses the
// planner and answer model together. A busy individual endpoint is separate.
export class FreeQuota {
  private until = 0
  exhausted() {
    return Date.now() < this.until
  }
  async check(response: Response) {
    if (response.status !== 429) return
    const error = await response.json().catch(() => null)
    const message = String(error?.error?.message ?? '')
    if (/free-models-per-day|daily|per day|daily_quota|quota exceeded/i.test(message)) {
      const reset = Number(response.headers.get('x-ratelimit-reset'))
      const ms = reset < 1e12 ? reset * 1000 : reset
      const now = Date.now()
      // Recheck periodically in case the account is replenished.
      this.until = Math.min(ms > now ? ms : now + 60000, now + 300000)
    }
  }
}
