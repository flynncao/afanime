import assert from 'node:assert/strict'
import { it } from 'node:test'
import { Bot } from 'grammy'
import { Menu } from '@grammyjs/menu'
import { STATUS } from '../src/types/index.ts'
import { animeDashboardLabel, animeIdFromDashboardCallback, createAnimeDashboardMenu } from '../src/modules/anime/dashboard-menu.ts'

function aired(over: Record<string, unknown> = {}) {
  return {
    id: 554779,
    name_cn: '学生会也有洞！',
    current_episode: 0,
    eps: 1,
    total_episodes: 12,
    status: STATUS.AIRED,
    ...over,
  }
}

it('dashboard label matches the button the operator sees', () => {
  assert.equal(animeDashboardLabel(aired()), '学生会也有洞！  (~/12) 🟢')
  assert.equal(animeIdFromDashboardCallback('anime-dashboard/0/0/554779/hxxxx'), 554779)
  assert.equal(animeIdFromDashboardCallback('anime-dashboard/a/0//hxxxx'), null)
})

it('an anime button still opens after a new show changes the menu', async () => {
  const animes = [
    aired(),
    aired({ id: 502, name_cn: '黄泉使者', current_episode: 3 }),
    aired({ id: 503, name_cn: '已归档', status: STATUS.ARCHIVED }),
  ]
  const opened: number[] = []
  const logs: string[] = []
  let visibility = 1
  const actionMenu = new Menu('anime-action').text('拉取', ctx => ctx.reply('action'))
  const menu = createAnimeDashboardMenu({
    readAnimes: async () => animes,
    visibility: () => visibility,
    setVisibility: (value) => {
      visibility = value
    },
    actionMarkup: () => actionMenu,
    onDaily: () => {},
    onWeekly: () => {},
    onOpen: id => opened.push(id),
    log: message => logs.push(message),
  })
  const calls: { method: string, text?: string, markup?: { inline_keyboard?: { text?: string, callback_data?: string }[][] } }[] = []
  const bot = new Bot('123:abc', { botInfo: { id: 99, is_bot: true, first_name: 't', username: 't' } })
  bot.api.config.use(async (_prev, method, payload) => {
    calls.push({ method, text: payload.text, markup: payload.reply_markup })
    if (method === 'answerCallbackQuery')
      return { ok: true, result: true }
    return {
      ok: true,
      result: method === 'deleteMessage'
        ? true
        : { message_id: 10, chat: { id: payload.chat_id ?? 1, type: 'private' }, date: 0, text: payload.text || '' },
    }
  })
  bot.use(actionMenu)
  bot.use(menu)
  bot.command('dashboard', ctx => ctx.reply('所有动画信息：', { reply_markup: menu }))
  bot.catch((err) => {
    throw err.error
  })

  const me = { id: 1, is_bot: false, first_name: 'F' }
  await bot.handleUpdate({
    update_id: 1,
    message: {
      message_id: 1,
      date: 0,
      chat: { id: 1, type: 'private' },
      from: me,
      text: '/dashboard',
      entities: [{ type: 'bot_command', offset: 0, length: 10 }],
    },
  })

  const keyboard = calls.find(call => call.method === 'sendMessage')?.markup?.inline_keyboard
  assert.ok(keyboard)
  assert.equal(keyboard.every(row => row.length > 0), true)
  const animeButton = keyboard.flat().find(button => button.text?.includes('学生会也有洞！'))
  assert.ok(animeButton?.callback_data)
  assert.equal(keyboard.flat().some(button => button.text?.includes('已归档')), false)

  async function click(updateId: number) {
    const start = calls.length
    await bot.handleUpdate({
      update_id: updateId,
      callback_query: {
        id: `cb${updateId}`,
        from: me,
        chat_instance: 'x',
        data: animeButton!.callback_data,
        message: { message_id: 10, date: 0, chat: { id: 1, type: 'private' }, from: me, text: '所有动画信息：' },
      },
    })
    return calls.slice(start)
  }

  const first = await click(2)
  assert.equal(opened.at(-1), 554779)
  assert.equal(logs.at(-1)?.includes('554779'), true)
  assert.equal(first.some(call => call.method === 'answerCallbackQuery'), true)
  assert.equal(first.some(call => call.method === 'sendMessage' && call.text?.includes('学生会也有洞！')), true)
  assert.equal(first.some(call => call.markup?.inline_keyboard?.flat().some(button => button.text === '拉取')), true)

  animes.unshift(aired({ id: 500, name_cn: '刚加入的新番' }))
  animes[1].current_episode = 2
  const second = await click(3)
  const third = await click(4)
  assert.deepEqual(opened, [554779, 554779, 554779])
  assert.equal(second.some(call => call.method === 'sendMessage' && call.text?.includes('学生会也有洞！')), true)
  assert.equal(third.some(call => call.method === 'sendMessage' && call.text?.includes('学生会也有洞！')), true)
  assert.equal(second.some(call => call.text === 'Menu was outdated, try again!'), false)
})
