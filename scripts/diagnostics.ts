import { database, initialize } from '../epignosis/diagnostics.ts'

const url = process.env.DIAGNOSTICS_DATABASE_URL
if (!url) throw Error('No preview diagnostics database supplied')
try {
  const arg = process.argv[2]
  if (arg === '--init') await initialize(url)
  const sql = database(url)
  if (arg && /^[0-9a-f-]{36}$/i.test(arg)) {
    const rows =
      await sql`SELECT request_id,created_at,stage,release,report,model,mode,web,outcome,duration_ms,citations,issue,steps FROM epignosis_preview_runs WHERE request_id=${arg}::uuid`
    console.log(JSON.stringify(rows, null, 2))
  } else {
    const rows =
      await sql`SELECT request_id,created_at,stage,release,report,model,mode,web,outcome,duration_ms,citations,issue,steps FROM epignosis_preview_runs ORDER BY created_at DESC LIMIT 10`
    console.log('Recent preview runs', rows.length)
    for (const row of rows) console.log(JSON.stringify(row))
  }
} catch {
  console.error('Preview database unavailable or table missing. Run the initialization command first.')
  process.exitCode = 1
}
