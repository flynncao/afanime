import assert from 'node:assert/strict'
import { it } from 'node:test'
import { Bot, session } from 'grammy'
import { BangumiAuthError } from '../src/modules/subscribe/bangumi.ts'
import { registerSubscribeCommands } from '../src/modules/subscribe/commands.ts'
import {
  ASK_TOKEN,
  MENU_BIND,
  MENU_SEARCH,
  MENU_SUBS,
  MENU_UNBIND,
  PRIVATE_START,
  handleStart,
  isPrivateGreeting,
} from '../src/modules/subscribe/private-chat.ts'
import type { BindingStore, SubscribeDeps } from '../src/modules/subscribe/service.ts'
import type { StoredBangumiBinding } from '../src/modules/subscribe/binding.ts'
import type { SessionData } from '../src/types/index.ts'

const USER_ID = 42
const CHAT_ID = 42

function deps(): SubscribeDeps {
  const rows = new Map<number, StoredBangumiBinding>()
  const store: BindingStore = {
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
  return {
    store,
    bangumi: {
      async me() {
        throw new BangumiAuthError()
      },
      async collections() {
        throw new BangumiAuthError()
      },
    },
    tracked: async () => [],
  }
}

interface Sent {
  text: string
  markup?: {
    keyboard?: { text?: string }[][]
    resize_keyboard?: boolean
    one_time_keyboard?: boolean
    is_persistent?: boolean
    inline_keyboard?: { text?: string, url?: string }[][]
  }
}

function createBot() {
  const sent: Sent[] = []
  const bot = new Bot('123:abc', { botInfo: { id: 99, is_bot: true, first_name: 't', username: 't' } })
  bot.api.config.use(async (_prev, method, payload) => {
    if (method === 'sendMessage' && payload.text) {
      sent.push({
        text: String(payload.text),
        markup: payload.reply_markup as Sent['markup'],
      })
    }
    return {
      ok: true,
      result: method === 'deleteMessage'
        ? true
        : { message_id: 10, chat: { id: payload.chat_id ?? CHAT_ID, type: payload.chat_id === -1001 ? 'supergroup' : 'private' }, date: 0, text: payload.text || '' },
    }
  })
  bot.use(session({
    initial: (): SessionData => ({ activeAnimeCount: 0, animes: [], message: '', awaitingBangumiToken: false }),
  }))
  bot.command('start', ctx => handleStart(ctx as any, () => 'Hello! '))
  registerSubscribeCommands(bot as any, deps())
  bot.catch((err) => {
    throw err.error
  })
  return { bot, sent }
}

async function send(
  bot: Bot,
  updateId: number,
  text: string,
  chat: { id: number, type: 'private' | 'supergroup' },
) {
  await bot.handleUpdate({
    update_id: updateId,
    message: {
      message_id: updateId,
      date: 0,
      chat,
      from: { id: USER_ID, is_bot: false, first_name: 'F' },
      text,
      entities: text.startsWith('/')
        ? [{ type: 'bot_command', offset: 0, length: text.split(' ')[0].length }]
        : undefined,
    },
  })
}

it('plain private greetings are recognized and longer messages are not', () => {
  assert.equal(isPrivateGreeting('hi'), true)
  assert.equal(isPrivateGreeting('Hello!'), true)
  assert.equal(isPrivateGreeting('你好'), true)
  assert.equal(isPrivateGreeting('你好！'), true)
  assert.equal(isPrivateGreeting('こんにちは'), true)
  assert.equal(isPrivateGreeting('hello world'), false)
  assert.equal(isPrivateGreeting('/start'), false)
  assert.equal(isPrivateGreeting('绑定'), false)
})

it('private /start returns the bind guide and the reply keyboard', async () => {
  const { bot, sent } = createBot()
  await send(bot, 1, '/start', { id: CHAT_ID, type: 'private' })
  assert.equal(sent.length, 1)
  assert.equal(sent[0].text, PRIVATE_START)
  assert.equal(sent[0].text.includes('绑定'), true)
  assert.equal(PRIVATE_START.includes('原视频链接'), true)
  assert.equal(PRIVATE_START.includes('原视频直接发'), false)
  assert.equal(PRIVATE_START.includes('直接发到这个私聊'), false)
  assert.equal(sent[0].text.includes('搜索番剧'), true)
  assert.equal(sent[0].text.includes('/search'), true)
  assert.deepEqual(sent[0].markup?.keyboard?.flat().map(button => button.text), [MENU_BIND, MENU_SUBS, MENU_UNBIND, MENU_SEARCH])
  assert.equal(sent[0].markup?.resize_keyboard, true)
  assert.notEqual(sent[0].markup?.one_time_keyboard, true)
})

it('a private greeting uses the same bind guide and keyboard as /start', async () => {
  const { bot, sent } = createBot()
  await send(bot, 1, 'hi', { id: CHAT_ID, type: 'private' })
  await send(bot, 2, '你好！', { id: CHAT_ID, type: 'private' })
  await send(bot, 3, 'Hello', { id: CHAT_ID, type: 'private' })
  assert.equal(sent.length, 3)
  for (const item of sent) {
    assert.equal(item.text, PRIVATE_START)
    assert.deepEqual(item.markup?.keyboard?.flat().map(button => button.text), [MENU_BIND, MENU_SUBS, MENU_UNBIND, MENU_SEARCH])
    assert.equal(item.markup?.resize_keyboard, true)
  }
})

it('group /start keeps the random greeting and sends no reply keyboard', async () => {
  const { bot, sent } = createBot()
  await send(bot, 1, '/start', { id: -1001, type: 'supergroup' })
  await send(bot, 2, 'hi', { id: -1001, type: 'supergroup' })
  assert.equal(sent.length, 1)
  assert.equal(sent[0].text, 'Hello! ')
  assert.equal(sent[0].markup, undefined)
})

it('private 绑定 shows the plan A token prompt with the create-token button', async () => {
  const { bot, sent } = createBot()
  await send(bot, 1, '绑定', { id: CHAT_ID, type: 'private' })
  assert.equal(sent[0].text, ASK_TOKEN)
  assert.equal(sent[0].text.includes('获取用户收藏'), true)
  assert.equal(sent[0].markup?.inline_keyboard?.[0]?.[0]?.text, '创建 Access Token')
  assert.equal(sent[0].markup?.inline_keyboard?.[0]?.[0]?.url, 'https://next.bgm.tv/demo/access-token')
  assert.equal(sent[0].markup?.keyboard, undefined)
})
