import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import JSZip from 'jszip'
import { portableSkills } from '../scripts/companion-skills.ts'
import { chatInstructions, companions, installClaudeCode, skillArchive } from '../web/src/companion.ts'

const instructions = portableSkills()

test('the web app offers both of the published Claude plugin skills', () => {
  const readJSON = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
  const market = readJSON('../.claude-plugin/marketplace.json')
  const plugin = readJSON('../.claude-plugin/plugin.json')
  assert.equal(
    market.plugins.find((entry: { name: string }) => entry.name === plugin.name)?.version,
    plugin.version,
  )
  assert.equal(
    installClaudeCode,
    'claude plugin marketplace add hadysalama/copticgpt\nclaude plugin install ' +
      plugin.name +
      '@' +
      market.name,
  )
  assert.deepEqual(
    companions.map((c) => c.id),
    ['copticgpt', 'coptic-agent'],
  )
  assert.deepEqual(
    readJSON('../web/src/companionSkills.json'),
    instructions,
    'Run node scripts/companion-skills.ts and review the changes.',
  )
  assert.match(instructions.copticgpt, /https:\/\/suscopts.org/)
  assert.match(instructions.copticgpt, /Do not invent citations/)
  assert.match(instructions['coptic-agent'], /Protect privacy/)
})

for (const { id, name, prompt } of companions) {
  test(name + ' downloads as one standalone skill with no books, chats or configuration', async () => {
    const archive = await skillArchive(id)
    assert.equal(archive.type, 'application/zip')
    const zip = await JSZip.loadAsync(await archive.arrayBuffer(), { checkCRC32: true })
    const file = id + '/SKILL.md'
    assert.deepEqual(
      Object.keys(zip.files).filter((path) => !zip.files[path].dir),
      [file],
    )
    const text = await zip.file(file)!.async('string')
    assert.equal(text, instructions[id])
    assert.ok(text.startsWith('---\nname: ' + id + '\ndescription: '))
    assert.equal(chatInstructions(id), text.slice(text.indexOf('# ')).trim())
    assert.doesNotMatch(text, /references\/|\.env\b|API_KEY|<script|Legacy migration note/)
    assert.ok(prompt.includes(name))
  })
}
