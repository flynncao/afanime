import assert from 'node:assert/strict'
import { it } from 'node:test'
import { runnerOptions } from '../src/bot/runner-options.ts'

it('polling runner options subscribe to callback_query and message', () => {
  const allowed = runnerOptions.runner?.fetch?.allowed_updates ?? []
  assert.equal(allowed.includes('callback_query'), true)
  assert.equal(allowed.includes('message'), true)
})
