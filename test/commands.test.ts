import assert from 'node:assert/strict'
import { register } from 'node:module'
import { it } from 'node:test'
import { Bot, session } from 'grammy'
import type { SessionData } from '../src/types/index.ts'

process.env.BOT_TOKEN ??= '123:abcfedghijklmn'
process.env.GROUP_CHAT_ID ??= '-1003145216234'
process.env.MONGO_DB_URL ??= 'mongodb://localhost:27017/afanime'
process.env.REAL_SEARCH_URI ??= 'https://search.acgn.es'
process.env.BOT_NAME ??= 't'
process.env.ADMIN_CHAT_IDS ??= '99'

register('./swc-load.mjs', import.meta.url)

const { userCommandList, adminCommandList } = await import('../src/constants/index.ts')
const { publishBotCommands, publishedAdminCommands } = await import('../src/bot/publish-commands.ts')
const { default: registerCommandHandler } = await import('../src/bot/command-handler.ts')
const { default: store } = await import('../src/databases/store.ts')
const { default: authorization } = await import('../src/middlewares/authorization.ts')
const { registerSubscribeCommands } = await import('../src/modules/subscribe/commands.ts')
const { registerFeedbackCommands } = await import('../src/modules/feedback/commands.ts')

const USER_COMMANDS = ['start', 'about', 'schedule', 'search', 'bind', 'subs', 'unbind', 'feedback']
const ADMIN_COMMANDS = ['create', 'season', 'dashboard', 'info', 'getid', 'cron']
const REMOVED_COMMANDS = ['help', 'settings', 'menu', 'relation']

function commandNames(commands: { command: string }[]) {
  return commands.map(command => command.command)
}

it('the ordinary user command list keeps working user commands and drops leftovers', () => {
  assert.deepEqual(commandNames(userCommandList), USER_COMMANDS)
  for (const command of [...ADMIN_COMMANDS, ...REMOVED_COMMANDS])
    assert.equal(commandNames(userCommandList).includes(command), false)
})

it('the admin command list keeps working admin commands and drops leftovers', () => {
  assert.deepEqual(commandNames(adminCommandList), ADMIN_COMMANDS)
  for (const command of REMOVED_COMMANDS)
    assert.equal(commandNames(adminCommandList).includes(command), false)
  assert.deepEqual(commandNames(publishedAdminCommands()), [...USER_COMMANDS, ...ADMIN_COMMANDS])
})

it('publishBotCommands sends the user list by default and admin lists to admin scopes', async () => {
  const calls: { commands: string[], scope?: unknown }[] = []
  await publishBotCommands({
    async setMyCommands(commands, other) {
      calls.push({
        commands: commandNames([...commands]),
        scope: other?.scope,
      })
    },
  }, ['99', '100'], '-1001')

  assert.deepEqual(calls, [
    { commands: USER_COMMANDS, scope: undefined },
    { commands: [...USER_COMMANDS, ...ADMIN_COMMANDS], scope: { type: 'chat', chat_id: 99 } },
    { commands: [...USER_COMMANDS, ...ADMIN_COMMANDS], scope: { type: 'chat_member', chat_id: -1001, user_id: 99 } },
    { commands: [...USER_COMMANDS, ...ADMIN_COMMANDS], scope: { type: 'chat', chat_id: 100 } },
    { commands: [...USER_COMMANDS, ...ADMIN_COMMANDS], scope: { type: 'chat_member', chat_id: -1001, user_id: 100 } },
  ])
})

interface Sent {
  text: string
}

function createBot() {
  const sent: Sent[] = []
  const bot = new Bot('123:abc', { botInfo: { id: 1, is_bot: true, first_name: 't', username: 't' } })
  bot.api.config.use(async (_prev, method, payload) => {
    if (method === 'sendMessage' && payload.text)
      sent.push({ text: String(payload.text) })
    if (method === 'getMe')
      return { ok: true, result: { id: 1, is_bot: true, first_name: 't', username: 't' } }
    return {
      ok: true,
      result: method === 'deleteMessage'
        ? true
        : { message_id: 10, chat: { id: payload.chat_id ?? 42, type: 'private' }, date: 0, text: payload.text || '' },
    }
  })
  bot.use(session({
    initial: (): SessionData => ({ activeAnimeCount: 0, animes: [], message: '', awaitingBangumiToken: false, awaitingFeedback: false }),
  }))
  bot.use(authorization)
  store.bot = bot
  store.menus = { 'anime-dashboard': {} }
  registerCommandHandler()
  registerSubscribeCommands(bot, {
    store: {
      async get() { return null },
      async save() {},
      async remove() { return false },
    },
    bangumi: {
      async me() { throw new Error('unused') },
      async collections() { throw new Error('unused') },
    },
    tracked: async () => [],
  })
  registerFeedbackCommands(bot, { dir: '/tmp/afanime-feedback-test' })
  return { bot, sent }
}

async function send(bot: Bot, userId: number, text: string) {
  await bot.handleUpdate({
    update_id: Math.floor(Math.random() * 1e9),
    message: {
      message_id: 1,
      date: 0,
      chat: { id: userId, type: 'private', first_name: 'u' },
      from: { id: userId, is_bot: false, first_name: 'u' },
      text,
      entities: [{ type: 'bot_command', offset: 0, length: text.split(/\s+/)[0].length }],
    },
  })
}

it('removed leftover commands no longer reply with placeholder text', async () => {
  const { bot, sent } = createBot()
  for (const command of ['/help', '/settings', '/menu', '/relation']) {
    sent.length = 0
    await send(bot, 99, command)
    assert.deepEqual(sent, [])
  }
})

it('ordinary users still get /about, and admins still get /dashboard', async () => {
  const { bot, sent } = createBot()
  await send(bot, 42, '/about')
  assert.equal(sent.length, 1)
  assert.match(sent[0].text, /Welcome/)

  sent.length = 0
  await send(bot, 42, '/dashboard')
  assert.deepEqual(sent.map(item => item.text), ['权限不足，请联系管理员！'])

  sent.length = 0
  await send(bot, 99, '/dashboard')
  assert.deepEqual(sent.map(item => item.text), ['所有动画信息：'])
})

it('private /bind, /subs, /unbind, and /feedback still reply', async () => {
  const { bot, sent } = createBot()
  await send(bot, 42, '/bind')
  assert.equal(sent.some(item => item.text.includes('Bangumi')), true)

  sent.length = 0
  await send(bot, 42, '/subs')
  assert.equal(sent.length > 0, true)

  sent.length = 0
  await send(bot, 42, '/unbind')
  assert.equal(sent.length > 0, true)

  sent.length = 0
  await send(bot, 42, '/feedback')
  assert.equal(sent.some(item => item.text.includes('反馈')), true)
})
