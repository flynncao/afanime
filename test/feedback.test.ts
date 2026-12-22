import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it } from 'node:test'
import { Bot, session } from 'grammy'
import { ASK_FEEDBACK, FEEDBACK_RECEIVED, registerFeedbackCommands } from '../src/modules/feedback/commands.ts'
import { feedbackDayStamp } from '../src/modules/feedback/store.ts'
import { registerSubscribeCommands } from '../src/modules/subscribe/commands.ts'
import type { BindingStore, SubscribeDeps } from '../src/modules/subscribe/service.ts'
import type { StoredBangumiBinding } from '../src/modules/subscribe/binding.ts'
import type { SessionData } from '../src/types/index.ts'

const NOW = new Date('2026-12-19T03:04:05.000Z')
const TOKEN = 'test-bangumi-token-value-123456'
const USER_ID = 42
const CHAT_ID = 42

function memoryStore(): BindingStore {
  const rows = new Map<number, StoredBangumiBinding>()
  return {
    async get(telegramUserId) {
      return rows.get(telegramUserId) ?? null
    },
    async save(binding) {
      rows.set(binding.telegramUserId, { ...binding })
    },
    async remove(telegramUserId) {
      return rows.delete(telegramUserId)
    },
  }
}

function subscribeDeps(): SubscribeDeps {
  return {
    now: NOW,
    store: memoryStore(),
    bangumi: {
      async me(token) {
        if (token !== TOKEN)
          throw new Error('bad token')
        return { id: 7, username: 'sai', nickname: 'Sai' }
      },
      async collections() {
        return []
      },
    },
    tracked: async () => [],
  }
}

async function withBot(run: (send: (updateId: number, text: string, chat?: { id: number, type: 'private' | 'supergroup' }, from?: { id: number, first_name: string, last_name?: string, username?: string }) => Promise<void>, replies: string[], dir: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), 'afanime-feedback-'))
  const replies: string[] = []
  const originalLog = console.log
  const originalError = console.error
  console.log = () => {}
  console.error = () => {}
  const bot = new Bot('123:abc', { botInfo: { id: 99, is_bot: true, first_name: 't', username: 't' } })
  bot.api.config.use(async (_prev, method, payload) => {
    if (method === 'sendMessage' && payload.text)
      replies.push(String(payload.text))
    return {
      ok: true,
      result: method === 'deleteMessage'
        ? true
        : { message_id: 10, chat: { id: payload.chat_id ?? CHAT_ID, type: 'private' }, date: 0, text: payload.text || '' },
    }
  })
  bot.use(session({
    initial: (): SessionData => ({ activeAnimeCount: 0, animes: [], message: '', awaitingBangumiToken: false, awaitingFeedback: false }),
  }))
  registerSubscribeCommands(bot as any, subscribeDeps())
  registerFeedbackCommands(bot as any, { dir, now: () => NOW })
  bot.catch((err) => {
    throw err.error
  })

  const defaultFrom = { id: USER_ID, is_bot: false, first_name: 'Flynn', last_name: 'Cao', username: 'flynncao' }
  async function send(
    updateId: number,
    text: string,
    chat: { id: number, type: 'private' | 'supergroup' } = { id: CHAT_ID, type: 'private' },
    from: { id: number, first_name: string, last_name?: string, username?: string } = defaultFrom,
  ) {
    await bot.handleUpdate({
      update_id: updateId,
      message: {
        message_id: updateId,
        date: 0,
        chat,
        from: { ...from, is_bot: false },
        text,
        entities: text.startsWith('/')
          ? [{ type: 'bot_command', offset: 0, length: text.split(' ')[0].length }]
          : undefined,
      },
    })
  }

  try {
    await run(send, replies, dir)
  }
  finally {
    console.log = originalLog
    console.error = originalError
  }
}

async function readFeedbackFiles(dir: string): Promise<string> {
  const names = await readdir(dir).catch(() => [])
  const chunks = await Promise.all(names.sort().map(async name => readFile(join(dir, name), 'utf8')))
  return chunks.join('')
}

it('private /feedback with text writes id, name, and time', async () => {
  await withBot(async (send, replies, dir) => {
    await send(1, '/feedback 测试')
    const body = await readFeedbackFiles(dir)
    assert.equal(replies.at(-1), FEEDBACK_RECEIVED)
    assert.match(body, /time: 2026-12-19T03:04:05.000Z/)
    assert.match(body, /telegram_user_id: 42/)
    assert.match(body, /display_name: Flynn Cao/)
    assert.match(body, /username: flynncao/)
    assert.match(body, /text:\n测试/)
    assert.equal((await readdir(dir))[0], `${feedbackDayStamp(NOW)}.txt`)
  })
})

it('bare private /feedback stores the next text message', async () => {
  await withBot(async (send, replies, dir) => {
    await send(1, '/feedback')
    assert.equal(replies.at(-1), ASK_FEEDBACK)
    assert.equal(await readFeedbackFiles(dir), '')
    await send(2, '下一句才是反馈')
    const body = await readFeedbackFiles(dir)
    assert.equal(replies.at(-1), FEEDBACK_RECEIVED)
    assert.match(body, /text:\n下一句才是反馈/)
  })
})

it('ordinary private text is not written', async () => {
  await withBot(async (send, _replies, dir) => {
    await send(1, '这不是反馈')
    assert.equal(await readFeedbackFiles(dir), '')
    await send(2, '/feedback 测试')
    await send(3, '反馈之后的普通私聊')
    const body = await readFeedbackFiles(dir)
    assert.match(body, /text:\n测试/)
    assert.equal(body.includes('这不是反馈'), false)
    assert.equal(body.includes('反馈之后的普通私聊'), false)
  })
})

it('omits username when Telegram does not provide one', async () => {
  await withBot(async (send, _replies, dir) => {
    await send(1, '/feedback 没有用户名', { id: CHAT_ID, type: 'private' }, { id: USER_ID, first_name: 'Flynn' })
    const body = await readFeedbackFiles(dir)
    assert.match(body, /display_name: Flynn/)
    assert.equal(body.includes('username:'), false)
  })
})

it('group /feedback is not written', async () => {
  await withBot(async (send, _replies, dir) => {
    await send(1, '/feedback 测试', { id: -1001, type: 'supergroup' })
    await send(2, '/feedback', { id: -1001, type: 'supergroup' })
    await send(3, '群里的下一句', { id: -1001, type: 'supergroup' })
    assert.equal(await readFeedbackFiles(dir), '')
  })
})

it('a Bangumi token sent during private bind is not written to feedback files', async () => {
  await withBot(async (send, _replies, dir) => {
    await send(1, '/bind')
    await send(2, TOKEN)
    assert.equal(await readFeedbackFiles(dir), '')
    await send(3, '/feedback')
    await send(4, '/bind')
    await send(5, TOKEN)
    await send(6, '/feedback')
    await send(7, '绑定')
    await send(8, TOKEN)
    const body = await readFeedbackFiles(dir)
    assert.equal(body.includes(TOKEN), false)
    assert.equal(body.includes('绑定'), false)
  })
})
