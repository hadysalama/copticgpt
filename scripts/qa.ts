import { setupQA } from '../epignosis/qa.ts'
import { database } from '../epignosis/diagnostics.ts'

const url = process.env.DIAGNOSTICS_DATABASE_URL
if (!url) throw new Error('Missing preview database configuration')
try {
  if (process.argv.includes('--init')) await setupQA(url)
  const sql = database(url)
  const summaries = await sql`SELECT stage,release, platform, event->>'type' AS action,
    event->>'mode' AS mode, event->>'fault' AS fault, event->>'duration' AS duration,event->>'volume' AS edits,
    count(*)::integer AS events,count(distinct session_id)::integer AS sessions
    FROM epignosis_preview_qa CROSS JOIN LATERAL jsonb_array_elements(events) AS event
    WHERE created_at > now() - interval '24 hours'
    GROUP BY 1,2,3,4,5,6,7,8 ORDER BY events DESC LIMIT 250`
  const runs = await sql`SELECT stage,release,mode,outcome,issue,report,count(*)::integer AS runs,
    round(avg(duration_ms)) AS average_ms,percentile_disc(0.95) WITHIN GROUP (ORDER BY duration_ms) AS p95_ms
    FROM epignosis_preview_runs WHERE created_at>now()-interval '24 hours'
    GROUP BY 1,2,3,4,5,6 ORDER BY runs DESC LIMIT 100`
  for (const row of runs) console.log(JSON.stringify(row))
  console.log('Preview QA groups over 24 hours', summaries.length)
  for (const row of summaries) console.log(JSON.stringify(row))
} catch {
  console.error('QA database unavailable. Check the preview configuration and run --init once.')
  process.exitCode = 1
}
