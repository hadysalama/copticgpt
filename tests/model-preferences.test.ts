import assert from 'node:assert/strict'
import test from 'node:test'
import { changeEffort, resolveEffort } from '../web/src/modelPreferences.ts'

const id = 'example/reasoner:free'
const paid = 'example/reasoner'
const menu = { choices: ['high', 'low'], default: 'high' }
const status = {
  stage: 'dev' as const,
  index: 'guides',
  model: id,
  models: [{ id, name: 'Example', reasoning: true, menu }],
  paidMenus: { [paid]: { choices: ['on', 'off'], toggle: true } },
}

test('only exact catalog IDs and card-specific settings can be saved', () => {
  const levels = changeEffort(status, {}, id, 'low')
  assert.deepEqual(levels, { [id]: 'low' })
  assert.equal(changeEffort(status, levels, id, 'off'), levels)
  assert.equal(changeEffort(status, levels, 'custom', 'low'), levels)
  assert.equal(changeEffort(status, levels, id, 'some draft text'), levels)
  assert.equal(changeEffort({ ...status, stage: 'tester' }, levels, paid, 'off'), levels)
  const combined = changeEffort(status, levels, paid, 'off')
  assert.deepEqual(combined, { [id]: 'low', [paid]: 'off' })
  assert.deepEqual(changeEffort(status, combined, paid, ''), levels)
})

test('stale effort requires review before the model can use a new default', () => {
  assert.deepEqual(resolveEffort(menu, 'low'), { reasoning: 'low', missingEffort: false })
  assert.deepEqual(resolveEffort(menu), { reasoning: 'high', missingEffort: false })
  assert.deepEqual(resolveEffort(undefined), { reasoning: undefined, missingEffort: false })
  assert.deepEqual(resolveEffort(menu, 'max'), { reasoning: undefined, missingEffort: true })
  assert.deepEqual(resolveEffort(undefined, 'low'), { reasoning: undefined, missingEffort: true })
  const fixed = { ...status, models: [{ ...status.models[0], menu: undefined }] }
  assert.deepEqual(changeEffort(fixed, { [id]: 'low' }, id, ''), {})
})
