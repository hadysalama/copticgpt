import { FreeQuota } from './availability.ts'
import { callBudget, type Reserve } from './budget.ts'
import { commentaryReadings, reading, readyGuide } from './reading.ts'
import { qaBatch, recordQA } from './qa.ts'
import { asksForFathers, parseVerse } from './verses.ts'
import { appStage, releaseId, database, diagnostic } from './diagnostics.ts'
import {
  availableModels,
  availablePaidMenus,
  automaticRouter,
  recommendedModel,
  toolCaller,
} from './models.ts'
import { research, sourceLinks } from './research.ts'
import { intent, privateTopic } from './routing.ts'
import express, { type ErrorRequestHandler } from 'express'
import { rateLimit } from 'express-rate-limit'
import { appendFile, mkdir } from 'node:fs/promises'
import { languageName, reason } from './answers.ts'
import { library } from './pinecone.ts'
import { openBooks } from './local.ts'
import { confessionSupport, findGuides, safetyAnswer, type Turn } from '../web/src/library.ts'

export function createApp(env: NodeJS.ProcessEnv) {
  const app = express()
  const quota = new FreeQuota(env.VERCEL || env.DIAGNOSTICS_DATABASE_URL ? env.OPENROUTER_API_KEY : undefined)
  const budget = callBudget(env)
  const stage = appStage(env)
  const dev = stage === 'dev'
  if (env.VERCEL) app.set('trust proxy', 1)
  const pc = library(env)
  const books = env.LOCAL_BOOKS ? openBooks(env.LOCAL_BOOKS) : null
  const preferred = env.OPENROUTER_MODEL || recommendedModel
  const ai = Boolean(env.OPENROUTER_API_KEY)
  const search = pc ?? books
  const index = pc ? 'pinecone' : books ? 'local' : 'guides'
  const origins = new Set([
    'https://localhost',
    'capacitor://localhost',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    env.WEB_ORIGIN,
    'https://' + env.VERCEL_URL,
  ])
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff')
    res.set('Referrer-Policy', 'no-referrer')
    res.set(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self' https: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
    )
    next()
  })
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    const origin = req.get('Origin')
    if (origin && !origins.has(origin) && origin !== req.protocol + '://' + req.get('host')) {
      res.sendStatus(403)
      return
    }
    if (origin) res.set('Access-Control-Allow-Origin', origin).vary('Origin')
    res
      .set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
      .set('Access-Control-Allow-Headers', 'Content-Type')
    if (req.method === 'OPTIONS') {
      res.sendStatus(204)
      return
    }
    next()
  })
  app.get('/api/status', async (_req, res) => {
    const models = ai ? (await availableModels()).filter((m) => m.id !== toolCaller) : []
    const model = models.some((m) => m.id === preferred) ? preferred : automaticRouter
    res.json({
      name: 'Epignosis',
      stage,
      release: dev ? releaseId(env) : undefined,
      model: ai ? model : null,
      models,
      paidMenus: dev ? await availablePaidMenus() : undefined,
      index,
      books: pc ? undefined : books?.count,
      searchable: Boolean(search),
    })
  })
  // Separate the QA budget so a browser report never consumes a chat request.
  app.post(
    '/api/qa',
    rateLimit({ windowMs: 60_000, limit: 18 }),
    express.json({ limit: '6kb' }),
    async (req, res) => {
      const batch = qaBatch.safeParse(req.body)
      if (!batch.success) {
        res.sendStatus(400)
        return
      }
      if (env.DIAGNOSTICS_DATABASE_URL) {
        try {
          await recordQA(env.DIAGNOSTICS_DATABASE_URL, env, batch.data)
        } catch {
          res.sendStatus(503)
          return
        }
      }
      res.sendStatus(204)
    },
  )
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 12 }), express.json({ limit: '28kb' }))
  app.post('/api/ask', async (req, res) => {
    const {
      question,
      history = [],
      workflow,
      deep,
      agent = false,
      progress = false,
      clientToday,
      web = false,
      mode,
      consent,
      replyLanguage = '',
      model: requested = preferred,
      reasoning,
    } = req.body ?? {}
    if (
      typeof question !== 'string' ||
      !question.trim() ||
      question.length > 1200 ||
      typeof replyLanguage !== 'string' ||
      (replyLanguage && !languageName(replyLanguage)) ||
      !['search', 'ai'].includes(mode) ||
      (workflow !== undefined &&
        (!['agent', 'ai', 'deep'].includes(workflow) ||
          !agent ||
          mode !== 'ai' ||
          (workflow === 'deep') !== deep)) ||
      typeof progress !== 'boolean' ||
      (clientToday !== undefined &&
        (typeof clientToday !== 'string' ||
          !/^\d{4}-\d{2}-\d{2}$/.test(clientToday) ||
          !Number.isFinite(Date.parse(clientToday)) ||
          new Date(clientToday).toISOString().slice(0, 10) !== clientToday)) ||
      typeof agent !== 'boolean' ||
      typeof web !== 'boolean' ||
      (web && (!agent || mode !== 'ai')) ||
      !Array.isArray(history) ||
      history.length > 2 ||
      history.some((t) => typeof t?.question !== 'string' || typeof t?.answer !== 'string')
    ) {
      res.sendStatus(400)
      return
    }
    const safety = safetyAnswer(question)
    if (safety) {
      res.json(safety)
      return
    }
    if (mode === 'search') {
      if (consent !== 'search/' + index) {
        res.sendStatus(403)
        return
      }
      if (!search) {
        res.sendStatus(503)
        return
      }
      const verse = parseVerse(question)
      const query = intent(question).personal ? privateTopic(question, verse?.label) : question
      const exact =
        pc && verse && asksForFathers(question) ? await pc.fathers(verse.key, query).catch(() => []) : []
      const hits = exact.length ? exact : await Promise.resolve(search.search(query)).catch(() => null)
      if (!hits) {
        res.sendStatus(503)
        return
      }
      const sources = [...new Set(hits.map((item) => item.source))]
      res.json({
        question,
        kind: 'Search',
        answer: hits.length
          ? 'These pages may be relevant. Check the surrounding text in the original books.'
          : 'No matching pages. Try a different name or keyword.',
        sources,
        links: sourceLinks(sources, hits),
      })
      return
    }
    // A custom model is called from the browser. This endpoint only retrieves evidence.
    const custom = requested === 'custom' && agent && workflow !== undefined
    if ((!custom && !ai) || typeof requested !== 'string') {
      res.sendStatus(403)
      return
    }
    const destination = requested + '/' + index + (agent ? (web ? '/agent-web' : '/agent') : '')
    // Retention needs a separate consent bound to this model and retrieval backend.
    const allowRetention = consent === destination + '/allow-retention'
    if (!allowRetention && (custom || web || consent !== destination + '/zdr')) {
      res.sendStatus(403)
      return
    }
    const catalog = custom ? [] : await availableModels()
    const model = custom
      ? { id: 'custom', name: 'Custom', reasoning: false, structured: false }
      : catalog.find((m) => m.id === requested && m.id !== toolCaller)
    if (
      !model ||
      (reasoning !== undefined && (typeof reasoning !== 'string' || !model.menu?.choices.includes(reasoning)))
    ) {
      res.sendStatus(400)
      return
    }
    // Only the shared model goes through this gate. Never charge local checks,
    // deterministic tools, saved guides or retrieval for the user's provider.
    let reserved: boolean | undefined
    let unavailable = false
    const reserve: Reserve = async (purpose) => {
      if (custom) return false
      if (unavailable) throw Error('Usage check unavailable')
      const decision = await budget(purpose, quota.observed())
      if (decision === 'busy') throw Error('Provider busy')
      if (decision === 'offline') {
        unavailable = true
        throw Error('Usage check unavailable')
      }
      if (decision === 'allow') trace.mark(purpose === 'answer' ? 'answer_slot' : 'planner_slot')
      // A planner can be refused to leave space for the final answer.
      if (purpose === 'answer') reserved = decision === 'allow'
      return decision === 'allow'
    }
    const trace = diagnostic(
      env,
      model.id,
      deep === true ? 'deep' : workflow === 'agent' ? 'agent' : 'ask',
      web,
    )
    const cancelled = new AbortController()
    res.on('close', () => {
      if (!res.writableEnded) {
        trace.problem('cancelled')
        trace.finish('cancelled')
        cancelled.abort()
      }
    })
    const signal = AbortSignal.any([cancelled.signal, AbortSignal.timeout(170_000)])
    const stream = agent && progress
    if (stream) {
      res.set('Content-Type', 'application/x-ndjson; charset=utf-8')
      res.set('Cache-Control', 'no-store, no-transform')
      res.set('X-Accel-Buffering', 'no')
      res.flushHeaders()
      res.write(JSON.stringify({ requestId: trace.id }) + '\n')
    }
    const notify = (status: string) => {
      if (stream && !res.destroyed && !res.writableEnded) res.write(JSON.stringify({ status }) + '\n')
    }
    // Keep a live progress stream while a free endpoint is queued, even if no new
    // evidence arrives. Completion, timeout and client cancellation all stop it.
    if (stream) {
      const started = Date.now()
      const timer = setInterval(
        () => notify('Working on your request · ' + Math.round((Date.now() - started) / 1000) + ' seconds'),
        8000,
      )
      res.once('close', () => clearInterval(timer))
      res.once('finish', () => clearInterval(timer))
    }
    let early: { sources: string[]; links: (string | null)[] } | undefined
    let preview: Turn | undefined
    const evidence = (passages: Parameters<typeof sourceLinks>[1]) => {
      const sources = [...new Set(passages.map((p) => p.source))]
      if (!sources.length || early?.sources.join() === sources.join()) return
      early = { sources, links: sourceLinks(sources, passages) }
      if (stream && !res.destroyed && !res.writableEnded)
        res.write(JSON.stringify({ evidence: early }) + '\n')
    }
    const finish = (answer: Turn & { readings?: Parameters<typeof sourceLinks>[1] }) => {
      const result = {
        ...answer,
        requestId: trace.id,
        tools: dev ? answer.tools : undefined,
        debug: dev ? { ...trace.details(), effort: reasoning } : undefined,
      }
      trace.finish(
        answer.kind === 'Search'
          ? 'sources_only'
          : answer.kind === 'Guide'
            ? 'guide'
            : answer.sources.length || (answer.kind === 'AI' && answer.model)
              ? 'answered'
              : 'no_evidence',
        answer.sources.length,
      )
      if (res.destroyed || res.writableEnded) return
      if (stream) res.end(JSON.stringify({ result }) + '\n')
      else res.json(result)
    }
    const fail = () => {
      const timedOut = signal.aborted && !cancelled.signal.aborted
      trace.problem(timedOut ? 'timeout' : 'server_error')
      trace.finish(timedOut ? 'timeout' : 'error')
      if (preview) {
        finish(preview)
        return
      }
      if (early) {
        finish({
          question,
          kind: 'Search',
          answer: 'The answer was interrupted. You can still check these sources.',
          ...early,
        })
        return
      }
      if (res.destroyed || res.writableEnded) return
      if (stream) res.end(JSON.stringify({ error: true }) + '\n')
      else res.sendStatus(503)
    }
    notify('Reading your question')
    try {
      // The diocesan guide directly addresses changing confessors. Keep the
      // story out of NVIDIA and automatic routes, including follow-up context.
      if (
        !custom &&
        (model.id.startsWith('nvidia/') || model.id === automaticRouter) &&
        intent(question).direct &&
        !parseVerse(question)
      ) {
        const guide = confessionSupport(question, replyLanguage)
        if (guide) {
          trace.mark('direct')
          finish({ ...guide, tools: ['Saved pastoral guide'] })
          return
        }
      }
      const prior = history as Turn[]
      if (stream && !custom && !intent(question).personal) {
        preview = readyGuide(question, replyLanguage)
        if (preview && !res.destroyed && !res.writableEnded)
          res.write(JSON.stringify({ guide: preview }) + '\n')
      }
      const options = {
        quota,
        reserve,
        apiKey: custom ? '' : env.OPENROUTER_API_KEY!,
        workflow,
        reasoning,
        model,
        deep: deep === true,
        signal,
        replyLanguage,
        allowRetention,
      }
      // Older clients omit agent. Keep their personal questions on the same
      // protected route rather than sending the whole story to the index.
      const state =
        agent || intent(question).personal
          ? await research(question, prior, {
              ...options,
              web,
              retrieveOnly: custom,
              planner: catalog.some((m) => m.id === toolCaller),
              search: search?.search,
              fathers: pc?.fathers,
              calendar: pc?.calendar,
              comparison: pc?.comparison,
              now: clientToday ? new Date(clientToday) : new Date(),
              notify,
              evidence,
              mark: trace.mark,
              problem: trace.problem,
            })
          : null
      const passages: Parameters<typeof sourceLinks>[1] =
        state?.passages ?? (await search?.search(question)) ?? []
      const result = state ? state.result : await reason(question, prior, passages, options).catch(() => null)
      const tools = state?.tools
      if (reserved === false && !stream && !result) {
        trace.problem('app_quota')
        trace.finish('error')
        res.sendStatus(429)
        return
      }
      if (custom && !result) {
        // Private books stay on the server. Send only public linked evidence and original notes.
        const linked = passages
          .filter((p) => p.url?.startsWith('https://'))
          .map(({ source, text, url }) => ({ source, text: text.slice(0, 1600), url }))
        const saved = state?.direct || linked.length ? [] : commentaryReadings(question, replyLanguage)
        const readings = saved.length
          ? saved
          : [
              ...linked,
              ...(state?.direct ? [] : findGuides(question))
                .slice(0, 2)
                .map((g) => ({ source: g.source, text: g.answer, url: g.href })),
            ].slice(0, 5)
        const evidence = saved.length ? saved : passages
        const sources = [...new Set(evidence.map((p) => p.source))]
        finish({
          question,
          kind: 'Search',
          answer: 'Sources for your model',
          sources,
          links: sourceLinks(sources, evidence),
          tools,
          readings,
        })
        return
      }
      if (!result || (!state?.direct && !result.sources.length && (!state || state.synthesized))) {
        const issue = trace.details().issue
        const note =
          issue === 'provider_quota' || issue === 'app_quota'
            ? 'Today’s free AI requests have run out.'
            : issue === 'provider_busy'
              ? 'The AI service is busy right now.'
              : issue === 'timeout'
                ? 'The answer took too long.'
                : 'I couldn’t verify an AI answer.'
        const guide = reading(question, passages, state?.direct ?? false, replyLanguage)
        if (guide) {
          const saved = /\p{Script=Arabic}/u.test(guide.answer)
            ? (issue === 'provider_quota' || issue === 'app_quota'
                ? 'نَفِدَت طلبات الذكاء الاصطناعي المجانية لهذا اليوم. '
                : '') + 'هذه قراءة محفوظة مسبقًا.'
            : note + ' This is a saved guide.'
          finish({ ...guide, tools, answer: guide.answer + '\n\n' + saved })
          return
        }
        const sources = [...new Set(passages.map((p) => p.source))]
        finish({
          question,
          kind: 'Search',
          answer:
            note +
            (sources.length
              ? ' You can still read the sources below.'
              : ' Try a study guide or choose another provider in Settings.'),
          sources,
          tools,
          links: sourceLinks(sources, passages),
        })
        return
      }
      finish({
        question,
        kind: state && !state.synthesized ? 'Search' : 'AI',
        ...result,
        consent,
        tools,
        links: sourceLinks(result.sources, passages),
      })
    } catch {
      fail()
    }
  })
  app.post('/api/report', async (req, res) => {
    const { reason, requestId } = req.body ?? {}
    if (
      !['Incomplete', 'Incorrect', 'Offensive', 'Unsafe', 'Other'].includes(reason) ||
      (requestId !== undefined &&
        (typeof requestId !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(requestId)))
    ) {
      res.sendStatus(400)
      return
    }
    if (requestId && env.DIAGNOSTICS_DATABASE_URL) {
      const sql = database(env.DIAGNOSTICS_DATABASE_URL)
      try {
        await sql`UPDATE epignosis_preview_runs SET report=${reason}
          WHERE request_id=${requestId}::uuid AND stage=${stage} AND report IS NULL`
      } catch {
        res.sendStatus(503)
        return
      }
      res.sendStatus(204)
      return
    }
    if (env.VERCEL) {
      console.info('Answer flagged', reason, requestId ?? 'unlinked')
      res.sendStatus(204)
      return
    }
    await mkdir('.local', { recursive: true, mode: 0o700 })
    await appendFile('.local/reports.jsonl', JSON.stringify({ time: new Date(), reason, requestId }) + '\n', {
      mode: 0o600,
    })
    res.sendStatus(204)
  })
  app.use('/api', (_req, res) => {
    res.sendStatus(404)
  })
  app.use(express.static('dist'))
  const errors: ErrorRequestHandler = (err, _req, res, _next) => {
    res.sendStatus(err.status === 413 ? 413 : err.status === 400 ? 400 : 500)
  }
  app.use(errors)
  return app
}
