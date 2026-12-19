import assert from 'node:assert/strict'
import { it } from 'node:test'
import { classifyConversationText, collectMenuTextInput } from '../src/middlewares/conversation-input.ts'

it('slash commands other than /exit are not accepted as menu values', () => {
  assert.deepEqual(classifyConversationText('/dashboard'), { kind: 'rejected-command' })
  assert.deepEqual(classifyConversationText('/settings'), { kind: 'rejected-command' })
  assert.deepEqual(classifyConversationText('/dashboard@afanime_bot'), { kind: 'rejected-command' })
})

it('/exit still cancels menu input', () => {
  assert.deepEqual(classifyConversationText('/exit'), { kind: 'exit' })
})

it('normal non-slash input is still accepted', () => {
  assert.deepEqual(classifyConversationText('孤独摇滚'), { kind: 'value', value: '孤独摇滚' })
  assert.deepEqual(classifyConversationText('ANi | 孤獨搖滾 | 1080P | CHS'), {
    kind: 'value',
    value: 'ANi | 孤獨搖滾 | 1080P | CHS',
  })
  assert.deepEqual(classifyConversationText('foo/bar'), { kind: 'value', value: 'foo/bar' })
})

it('empty input is still rejected', () => {
  assert.deepEqual(classifyConversationText(''), { kind: 'empty' })
  assert.deepEqual(classifyConversationText(undefined), { kind: 'empty' })
})

it('collecting query or match text skips /dashboard and keeps waiting', async () => {
  const replies: string[] = []
  const inputs = ['/dashboard', '孤独摇滚']
  const value = await collectMenuTextInput({
    prompt: async () => {},
    waitForText: async () => inputs.shift(),
    reply: async (message) => {
      replies.push(message)
    },
  })
  assert.equal(value, '孤独摇滚')
  assert.equal(replies.some(message => message.includes('未接受')), true)
  assert.equal(replies.some(message => message.includes('/exit')), true)
})

it('collecting query or match text still exits on /exit', async () => {
  const replies: string[] = []
  const value = await collectMenuTextInput({
    prompt: async () => {},
    waitForText: async () => '/exit',
    reply: async (message) => {
      replies.push(message)
    },
  })
  assert.equal(value, null)
  assert.deepEqual(replies, ['退出成功'])
})

it('collecting query or match text still saves a normal value', async () => {
  const value = await collectMenuTextInput({
    prompt: async () => {},
    waitForText: async () => 'ANi | 孤獨搖滾 | 1080P | CHS',
    reply: async () => {},
  })
  assert.equal(value, 'ANi | 孤獨搖滾 | 1080P | CHS')
})
