// Regenerate the portable Claude skills with node scripts/companion-skills.ts.
// Previews exclude the plugin folders, library and ZIPs. Only these two public
// instructions belong in the web bundle. Never copy a whole skill directory.
import { readFileSync, writeFileSync } from 'node:fs'

function instructions(id: 'copticgpt' | 'coptic-agent') {
  return readFileSync(new URL(`../skills/${id}/SKILL.md`, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
}

export function portableSkills() {
  const faith = instructions('copticgpt')
    .replace(
      /Start with the local reference library[\s\S]+?When those sources/,
      'This standalone skill includes no books. Start with relevant texts the user provides. When those sources',
    )
    .replace(/\n## Legacy migration note[\s\S]*$/, '')
    .replace('http://tasbeha.org/', 'https://tasbeha.org/')
  if (faith.includes('references/') || !faith.includes('This standalone skill')) {
    throw Error('Review references before packaging CopticGPT for Claude.')
  }
  const ministry = instructions('coptic-agent')
    .replace('Ask CopticGPT for', 'If available, ask CopticGPT for')
    .replace(
      'Do not invent theological',
      'Otherwise, ask the user for relevant sources. Do not invent theological',
    )
    .replace("Reuse the plugin's Coptic cross", 'Reuse a user-supplied Coptic cross')
  return { copticgpt: faith, 'coptic-agent': ministry }
}

if (import.meta.main) {
  writeFileSync(
    new URL('../web/src/companionSkills.json', import.meta.url),
    JSON.stringify(portableSkills(), null, 2) + '\n',
  )
}
