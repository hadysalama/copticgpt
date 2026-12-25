import instructions from './companionSkills.json' with { type: 'json' }

export const companions = [
  {
    id: 'copticgpt',
    name: 'CopticGPT',
    prompt:
      'Use CopticGPT to explain 1 John 5:16 from a Coptic Orthodox perspective. Which early Church Fathers discuss this verse? Cite the works you can verify.',
  },
  {
    id: 'coptic-agent',
    name: 'CopticAgent',
    prompt:
      'Use CopticAgent to plan a 20-minute Coptic Orthodox Sunday school lesson on the Good Samaritan for ages 9–11. Include an activity and two discussion questions.',
  },
] as const

export type Companion = (typeof companions)[number]

export function chatInstructions(id: Companion['id']) {
  return instructions[id].replace(/^---\n[\s\S]+?\n---\n+/, '').trim()
}

export const installClaudeCode = [
  'claude plugin marketplace add hadysalama/copticgpt',
  'claude plugin install copticgpt@copticgpt-marketplace',
].join('\n')

export async function skillArchive(id: Companion['id']) {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  zip.file(id + '/SKILL.md', instructions[id])
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
}
