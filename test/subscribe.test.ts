import assert from 'node:assert/strict'
import { it } from 'node:test'
import { Bot, session } from 'grammy'
import { BangumiAuthError, createBangumiUserApi } from '../src/modules/subscribe/bangumi.ts'
import { registerSubscribeCommands } from '../src/modules/subscribe/commands.ts'
import { formatSubscriptionList, matchSeasonSubscriptions } from '../src/modules/subscribe/match.ts'
import { STATUS } from '../src/types/index.ts'
import {
  ASK_BIND,
  ASK_TOKEN,
  INVALID_TOKEN,
  PRIVATE_CHAT_ONLY,
  bindBangumi,
  listSubscriptions,
  unbindBangumi,
} from '../src/modules/subscribe/service.ts'
import { CREATE_TOKEN_BUTTON, TOKEN_CREATE_URL } from '../src/modules/subscribe/private-chat.ts'
import type { BindingStore, SubscribeDeps } from '../src/modules/subscribe/service.ts'
import type { StoredBangumiBinding } from '../src/modules/subscribe/binding.ts'
import type { SessionData } from '../src/types/index.ts'

const NOW = new Date('2026-12-19T03:00:00Z')
const TOKEN = 'test-bangumi-token-value-123456'
const USER_ID = 42
const CHAT_ID = 42

function memoryStore(): BindingStore & { rows: Map<number, StoredBangumiBinding> } {
  const rows = new Map<number, StoredBangumiBinding>()
  return {
    rows,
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

function collections() {
  return [
    { id: 554779, name: 'Seitokai', name_cn: '学生会也有洞！', date: '2026-10-03', collectionType: 3 },
    { id: 600001, name: 'Wish Show', name_cn: '想看新番', date: '2026-11-01', collectionType: 1 },
    { id: 600002, name: 'Old Show', name_cn: '上季动画', date: '2026-07-01', collectionType: 3 },
    { id: 600003, name: 'Watched', name_cn: '已看完', date: '2026-10-10', collectionType: 2 },
    { id: 600004, name: 'No Date', name_cn: '没有日期', collectionType: 1 },
  ]
}

function deps(over: Partial<SubscribeDeps> & { store?: BindingStore } = {}): SubscribeDeps & { store: BindingStore & { rows?: Map<number, StoredBangumiBinding> } } {
  const store = over.store ?? memoryStore()
  return {
    now: NOW,
    store,
    bangumi: {
      async me(token) {
        if (token !== TOKEN)
          throw new BangumiAuthError()
        return { id: 7, username: 'sai', nickname: 'Sai' }
      },
      async collections(token) {
        if (token !== TOKEN)
          throw new BangumiAuthError()
        return collections()
      },
    },
    tracked: async () => [{ id: 554779, name_cn: '学生会也有洞！' }],
    ...over,
    store,
  }
}

const privateActor = { chatType: 'private', telegramUserId: USER_ID, telegramChatId: CHAT_ID }
const groupActor = { chatType: 'supergroup', telegramUserId: USER_ID, telegramChatId: -1001 }

it('current-season wish and doing titles split into tracked and untracked', () => {
  const match = matchSeasonSubscriptions(collections(), [{ id: 554779, name_cn: '学生会也有洞！' }], NOW)
  assert.equal(match.season.label, '2026年秋季')
  assert.deepEqual(match.tracked.map(item => item.id), [554779])
  assert.deepEqual(match.untracked.map(item => item.id), [600001])
  const text = formatSubscriptionList(match, 'sai')
  assertReadableList(text)
  assert.equal(text.includes('上季动画'), false)
  assert.equal(text.includes('已看完'), false)
  assert.equal(text.includes('仍在追更'), false)
  assert.equal(text.includes(TOKEN), false)
})

it('on 2027-01-01 the list shows tracked previous-season titles that are still airing', () => {
  const winter = new Date('2026-12-31T16:00:00Z')
  const autumnTracked = { id: 554779, name: 'Seitokai', name_cn: '学生会也有洞！', date: '2026-10-03', collectionType: 3 }
  const autumnUntracked = { id: 600010, name: 'Untracked Fall', name_cn: '上季未追更', date: '2026-11-01', collectionType: 1 }
  const autumnCompleted = { id: 600011, name: 'Done Fall', name_cn: '上季已完结', date: '2026-10-10', collectionType: 3 }
  const autumnArchived = { id: 600012, name: 'Archived Fall', name_cn: '上季已归档', date: '2026-10-12', collectionType: 3 }
  const summerTracked = { id: 600002, name: 'Old Show', name_cn: '上季动画', date: '2026-07-01', collectionType: 3 }
  const winterTracked = { id: 700001, name: 'Winter Show', name_cn: '冬季新番', date: '2027-01-05', collectionType: 3 }
  const match = matchSeasonSubscriptions(
    [autumnTracked, autumnUntracked, autumnCompleted, autumnArchived, summerTracked, winterTracked],
    [
      { id: 554779, name_cn: '学生会也有洞！', status: STATUS.AIRED },
      { id: 600011, name_cn: '上季已完结', status: STATUS.COMPLETED },
      { id: 600012, name_cn: '上季已归档', status: STATUS.ARCHIVED },
      { id: 600002, name_cn: '上季动画', status: STATUS.AIRED },
      { id: 700001, name_cn: '冬季新番', status: STATUS.AIRED },
    ],
    winter,
  )
  assert.equal(match.season.label, '2027年冬季')
  assert.deepEqual(match.tracked.map(item => item.id), [700001])
  assert.deepEqual(match.untracked.map(item => item.id), [])
  assert.deepEqual(match.previousTracked.map(item => item.id), [554779])
  assert.deepEqual(match.previousDelivery.map(item => item.id).sort(), [554779, 600011])
  assert.deepEqual(match.listedEarlier.map(item => item.id).sort(), [554779, 600002, 600011])
  const text = formatSubscriptionList(match, 'sai', [
    { id: 554779, name_cn: '学生会也有洞！', status: STATUS.AIRED },
    { id: 600011, name_cn: '上季已完结', status: STATUS.COMPLETED },
    { id: 600012, name_cn: '上季已归档', status: STATUS.ARCHIVED },
    { id: 600002, name_cn: '上季动画', status: STATUS.AIRED },
    { id: 700001, name_cn: '冬季新番', status: STATUS.AIRED },
  ])
  assert.equal(text.includes('更早季或已完结、仍在想看/在看 3 部：'), true)
  assert.equal(text.includes('<a href="https://bgm.tv/subject/554779">学生会也有洞！</a>（在看，未看，下一集未更新）'), true)
  assert.equal(text.includes('上季未追更'), false)
  assert.equal(text.includes('上季已完结'), true)
  assert.equal(text.includes('已完结'), true)
  assert.equal(text.includes('上季已归档'), false)
  assert.equal(text.includes('上季动画'), true)
  assert.equal(text.includes('冬季新番'), true)
})

it('the previous-season list section is omitted when no tracked title is still airing', () => {
  const winter = new Date('2026-12-31T16:00:00Z')
  const match = matchSeasonSubscriptions(
    [
      { id: 554779, name: 'Seitokai', name_cn: '学生会也有洞！', date: '2026-10-03', collectionType: 3 },
      { id: 700001, name: 'Winter Show', name_cn: '冬季新番', date: '2027-01-05', collectionType: 1 },
    ],
    [
      { id: 554779, name_cn: '学生会也有洞！', status: STATUS.COMPLETED },
      { id: 700001, name_cn: '冬季新番', status: STATUS.AIRED },
    ],
    winter,
  )
  assert.deepEqual(match.previousTracked, [])
  assert.deepEqual(match.listedEarlier.map(item => item.id), [554779])
  const text = formatSubscriptionList(match, 'sai', [
    { id: 554779, name_cn: '学生会也有洞！', status: STATUS.COMPLETED },
    { id: 700001, name_cn: '冬季新番', status: STATUS.AIRED },
  ])
  assert.equal(text.includes('学生会也有洞！'), true)
  assert.equal(text.includes('已完结'), true)
})

function visibleText(html: string): string {
  return html.replaceAll(/href="[^"]+"/g, '')
}

function assertReadableList(text: string) {
  assert.equal(text.includes('<a href="https://bgm.tv/subject/554779">学生会也有洞！</a>（在看，未看，下一集未更新）'), true)
  assert.equal(text.includes('<a href="https://bgm.tv/subject/600001">想看新番</a>（想看）'), true)
  assert.equal(visibleText(text).includes('554779'), false)
  assert.equal(visibleText(text).includes('600001'), false)
  assert.equal(text.includes('(554779)'), false)
  assert.equal(text.includes('(600001)'), false)
  assert.equal(text.includes('群里正在追更'), true)
  assert.equal(text.includes('群里还没有开始追更'), true)
  assert.equal(text.includes('afanime 已追踪'), false)
  assert.equal(text.includes('尚未追踪'), false)
  assert.equal(text.includes('用 /subs 再看一次'), false)
  assert.equal(text.includes('「我的订阅」'), true)
  assert.equal(text.includes('「解除绑定」'), true)
}

it('subscription list links titles, escapes HTML, and keeps empty sections readable', () => {
  const match = matchSeasonSubscriptions(collections(), [{ id: 554779, name_cn: '学生会也有洞！' }], NOW)
  const text = formatSubscriptionList(match, 'sai')
  assert.equal(text, [
    '已绑定 Bangumi：sai',
    '2026年秋季 想看/在看，群里正在追更 1 部：',
    '- <a href="https://bgm.tv/subject/554779">学生会也有洞！</a>（在看，未看，下一集未更新）',
    '本季想看/在看，群里还没有开始追更 1 部：',
    '- <a href="https://bgm.tv/subject/600001">想看新番</a>（想看）',
    '再看一次点「我的订阅」。解除绑定点「解除绑定」。',
  ].join('\n'))

  const escaped = formatSubscriptionList({
    season: match.season,
    previousSeason: match.previousSeason,
    tracked: [{ id: 1, name: 'A&B', name_cn: 'A&B <C>', date: '2026-10-01', collectionType: 3 }],
    untracked: [{ id: 2, name: 'X>Y', name_cn: '', date: '2026-10-02', collectionType: 1 }],
    previousTracked: [],
    previousDelivery: [],
    listedTracked: [{ id: 1, name: 'A&B', name_cn: 'A&B <C>', date: '2026-10-01', collectionType: 3 }],
    listedEarlier: [],
  }, 'sai&co')
  assert.equal(escaped.includes('已绑定 Bangumi：sai&amp;co'), true)
  assert.equal(escaped.includes('<a href="https://bgm.tv/subject/1">A&amp;B &lt;C&gt;</a>（在看，未看，下一集未更新）'), true)
  assert.equal(escaped.includes('<a href="https://bgm.tv/subject/2">X&gt;Y</a>（想看）'), true)
  assert.equal(escaped.includes('A&B <C>'), false)
  assert.equal(escaped.includes('X>Y'), false)

  const empty = formatSubscriptionList({
    season: match.season,
    previousSeason: match.previousSeason,
    tracked: [],
    untracked: [],
    previousTracked: [],
    previousDelivery: [],
    listedTracked: [],
    listedEarlier: [],
  }, 'sai')
  assert.equal(empty.includes('群里正在追更 0 部：'), true)
  assert.equal(empty.includes('群里还没有开始追更 0 部：'), true)
  assert.equal(empty.split('\n').filter(line => line === '- （无）').length, 2)
})

it('private bind with a valid token stores the binding and lists current-season matches', async () => {
  const api = deps()
  const reply = await bindBangumi(api, privateActor, TOKEN)
  const stored = await api.store.get(USER_ID)
  assert.equal(stored?.accessToken, TOKEN)
  assert.equal(stored?.bangumiUsername, 'sai')
  assert.equal(stored?.telegramChatId, CHAT_ID)
  assertReadableList(reply)
  assert.equal(reply.includes(TOKEN), false)
})

it('an invalid token is rejected and not stored', async () => {
  const api = deps()
  const reply = await bindBangumi(api, privateActor, 'expired-or-invalid-token-value')
  assert.equal(reply, INVALID_TOKEN)
  assert.equal(await api.store.get(USER_ID), null)
  assert.equal(reply.includes('expired-or-invalid-token-value'), false)
})

it('a token sent for a group chat is not stored', async () => {
  const api = deps()
  const reply = await bindBangumi(api, groupActor, TOKEN)
  assert.equal(reply, PRIVATE_CHAT_ONLY)
  assert.equal(await api.store.get(USER_ID), null)
  assert.equal(reply.includes(TOKEN), false)
})

it('on 2027-01-01 /subs lists a still-airing previous-season tracked title and omits untracked ones', async () => {
  const api = deps({
    now: new Date('2026-12-31T16:00:00Z'),
    bangumi: {
      async me(token) {
        if (token !== TOKEN)
          throw new BangumiAuthError()
        return { id: 7, username: 'sai', nickname: 'Sai' }
      },
      async collections(token) {
        if (token !== TOKEN)
          throw new BangumiAuthError()
        return [
          { id: 554779, name: 'Seitokai', name_cn: '学生会也有洞！', date: '2026-10-03', collectionType: 3 },
          { id: 600010, name: 'Untracked Fall', name_cn: '上季未追更', date: '2026-11-01', collectionType: 1 },
        ]
      },
    },
    tracked: async () => [{ id: 554779, name_cn: '学生会也有洞！', status: STATUS.AIRED }],
  })
  await api.store.save({
    telegramUserId: USER_ID,
    telegramChatId: CHAT_ID,
    bangumiUserId: 7,
    bangumiUsername: 'sai',
    accessToken: TOKEN,
    boundAt: NOW,
  })
  const text = await listSubscriptions(api, privateActor)
  assert.equal(text.includes('更早季或已完结、仍在想看/在看 1 部：'), true)
  assert.equal(text.includes('学生会也有洞！'), true)
  assert.equal(text.includes('上季未追更'), false)
  assert.equal(text.includes('请求追更'), false)
})

it('listing again shows the same list and unbind removes the token', async () => {
  const api = deps()
  const first = await bindBangumi(api, privateActor, TOKEN)
  const second = await listSubscriptions(api, privateActor)
  assert.equal(second, first)
  assertReadableList(second)
  const unbound = await unbindBangumi(api, privateActor)
  assert.equal(unbound.includes('已解除'), true)
  assert.equal(await api.store.get(USER_ID), null)
  assert.equal(await listSubscriptions(api, privateActor), ASK_BIND)
})

it('Bangumi client treats 401 as an auth error and pages wish and doing collections', async () => {
  const calls: { url: string, token: string, params?: Record<string, string | number> }[] = []
  const api = createBangumiUserApi({
    async get(url, token, params) {
      calls.push({ url, token, params })
      if (token !== TOKEN)
        return { status: 401, data: { description: 'access token has been expired or doesn\'t exist' } }
      if (url === '/v0/me')
        return { status: 200, data: { id: 7, username: 'sai', nickname: 'Sai' } }
      if (params?.type === 1 && params.offset === 0) {
        return {
          status: 200,
          data: {
            total: 1,
            data: [{ subject_id: 600001, type: 1, subject: { name: 'Wish Show', name_cn: '想看新番', date: '2026-11-01' } }],
          },
        }
      }
      return {
        status: 200,
        data: {
          total: 1,
            data: [{
              subject_id: 554779,
              type: 3,
              ep_status: 5,
              subject: { name: 'Seitokai', name_cn: '学生会也有洞！', date: '2026-10-03', eps: 12, total_episodes: 13 },
            }],
        },
      }
    },
  })
  await assert.rejects(() => api.me('bad-token'), BangumiAuthError)
  const me = await api.me(TOKEN)
  assert.equal(me.username, 'sai')
  const rows = await api.collections(TOKEN, 'sai')
  assert.deepEqual(rows.map(row => row.id).sort(), [554779, 600001])
  assert.equal(rows.find(row => row.id === 554779)?.epStatus, 5)
  assert.equal(rows.find(row => row.id === 554779)?.totalEpisodes, 12)
  assert.equal(rows.find(row => row.id === 600001)?.epStatus, 0)
  assert.equal(calls.some(call => call.token === TOKEN && call.url.includes('/collections')), true)
})

it('private bot commands bind, list, and unbind without echoing the token', async () => {
  const api = deps()
  const replies: string[] = []
  const modes: (string | undefined)[] = []
  const deleted: number[] = []
  const logs: string[] = []
  const originalLog = console.log
  const originalError = console.error
  console.log = (...args: unknown[]) => {
    logs.push(args.map(String).join(' '))
  }
  console.error = (...args: unknown[]) => {
    logs.push(args.map(String).join(' '))
  }
  const bot = new Bot('123:abc', { botInfo: { id: 99, is_bot: true, first_name: 't', username: 't' } })
  bot.api.config.use(async (_prev, method, payload) => {
    if (method === 'sendMessage' && payload.text) {
      replies.push(String(payload.text))
      modes.push(payload.parse_mode)
    }
    if (method === 'deleteMessage')
      deleted.push(Number(payload.message_id))
    return {
      ok: true,
      result: method === 'deleteMessage'
        ? true
        : { message_id: 10, chat: { id: payload.chat_id ?? CHAT_ID, type: 'private' }, date: 0, text: payload.text || '' },
    }
  })
  bot.use(session({
    initial: (): SessionData => ({ activeAnimeCount: 0, animes: [], message: '', awaitingBangumiToken: false }),
  }))
  registerSubscribeCommands(bot as any, api)
  bot.catch((err) => {
    throw err.error
  })

  const from = { id: USER_ID, is_bot: false, first_name: 'F' }
  async function send(updateId: number, text: string, chat: { id: number, type: 'private' | 'supergroup' }) {
    await bot.handleUpdate({
      update_id: updateId,
      message: {
        message_id: updateId,
        date: 0,
        chat,
        from,
        text,
        entities: text.startsWith('/')
          ? [{ type: 'bot_command', offset: 0, length: text.split(' ')[0].length }]
          : undefined,
      },
    })
  }

  try {
    await send(1, `/bind ${TOKEN}`, { id: CHAT_ID, type: 'private' })
    assert.equal((await api.store.get(USER_ID))?.accessToken, TOKEN)
    assertReadableList(replies.at(-1) ?? '')
    assert.equal(modes.at(-1), 'HTML')
    assert.equal(replies.some(text => text.includes(TOKEN)), false)
    assert.equal(deleted.includes(1), true)

    await send(2, '/subs', { id: CHAT_ID, type: 'private' })
    assertReadableList(replies.at(-1) ?? '')
    assert.equal(modes.at(-1), 'HTML')
    assert.equal(replies.at(-1)?.includes(TOKEN), false)

    await send(3, `/bind ${TOKEN}`, { id: -1001, type: 'supergroup' })
    assert.equal(replies.at(-1), PRIVATE_CHAT_ONLY)
    assert.equal((await api.store.get(USER_ID))?.accessToken, TOKEN)

    await send(4, TOKEN, { id: -1001, type: 'supergroup' })
    assert.equal(replies.at(-1), PRIVATE_CHAT_ONLY)
    assert.equal((await api.store.get(USER_ID))?.accessToken, TOKEN)

    await send(5, '/unbind', { id: CHAT_ID, type: 'private' })
    assert.equal(await api.store.get(USER_ID), null)
    await send(6, '/subs', { id: CHAT_ID, type: 'private' })
    assert.equal(replies.at(-1), ASK_BIND)
    assert.equal(logs.some(line => line.includes(TOKEN)), false)
    assert.equal(replies.some(text => text.includes(TOKEN)), false)
  }
  finally {
    console.log = originalLog
    console.error = originalError
  }
})

it('private /bind waits for the next message and rejects an invalid token', async () => {
  const api = deps()
  const replies: string[] = []
  const markups: unknown[] = []
  const bot = new Bot('123:abc', { botInfo: { id: 99, is_bot: true, first_name: 't', username: 't' } })
  bot.api.config.use(async (_prev, method, payload) => {
    if (method === 'sendMessage' && payload.text) {
      replies.push(String(payload.text))
      markups.push(payload.reply_markup)
    }
    return {
      ok: true,
      result: method === 'deleteMessage'
        ? true
        : { message_id: 10, chat: { id: payload.chat_id ?? CHAT_ID, type: 'private' }, date: 0, text: payload.text || '' },
    }
  })
  bot.use(session({
    initial: (): SessionData => ({ activeAnimeCount: 0, animes: [], message: '', awaitingBangumiToken: false }),
  }))
  registerSubscribeCommands(bot as any, api)
  bot.catch((err) => {
    throw err.error
  })
  const from = { id: USER_ID, is_bot: false, first_name: 'F' }
  await bot.handleUpdate({
    update_id: 1,
    message: {
      message_id: 1,
      date: 0,
      chat: { id: CHAT_ID, type: 'private' },
      from,
      text: '/bind',
      entities: [{ type: 'bot_command', offset: 0, length: 5 }],
    },
  })
  assert.equal(replies[0], ASK_TOKEN)
  assert.equal(ASK_TOKEN.includes('获取用户收藏'), true)
  assert.equal(ASK_TOKEN.includes('read:collection'), true)
  assert.equal(ASK_TOKEN.includes('修改用户收藏'), true)
  assert.equal(ASK_TOKEN.includes('write:collection'), true)
  const bindMarkup = markups[0] as { inline_keyboard?: { text?: string, url?: string }[][] }
  assert.equal(bindMarkup.inline_keyboard?.[0]?.[0]?.text, CREATE_TOKEN_BUTTON)
  assert.equal(bindMarkup.inline_keyboard?.[0]?.[0]?.url, TOKEN_CREATE_URL)
  await bot.handleUpdate({
    update_id: 2,
    message: {
      message_id: 2,
      date: 0,
      chat: { id: CHAT_ID, type: 'private' },
      from,
      text: 'expired-or-invalid-token-value',
    },
  })
  assert.equal(await api.store.get(USER_ID), null)
  assert.equal(replies.at(-1)?.includes('无效或已过期'), true)
  assert.equal(replies.some(text => text.includes('expired-or-invalid-token-value')), false)
})

it('private menu buttons bind, list, and unbind like the slash commands', async () => {
  const api = deps()
  const replies: string[] = []
  const modes: (string | undefined)[] = []
  const deleted: number[] = []
  const logs: string[] = []
  const originalLog = console.log
  const originalError = console.error
  console.log = (...args: unknown[]) => {
    logs.push(args.map(String).join(' '))
  }
  console.error = (...args: unknown[]) => {
    logs.push(args.map(String).join(' '))
  }
  const bot = new Bot('123:abc', { botInfo: { id: 99, is_bot: true, first_name: 't', username: 't' } })
  bot.api.config.use(async (_prev, method, payload) => {
    if (method === 'sendMessage' && payload.text) {
      replies.push(String(payload.text))
      modes.push(payload.parse_mode)
    }
    if (method === 'deleteMessage')
      deleted.push(Number(payload.message_id))
    return {
      ok: true,
      result: method === 'deleteMessage'
        ? true
        : { message_id: 10, chat: { id: payload.chat_id ?? CHAT_ID, type: 'private' }, date: 0, text: payload.text || '' },
    }
  })
  bot.use(session({
    initial: (): SessionData => ({ activeAnimeCount: 0, animes: [], message: '', awaitingBangumiToken: false }),
  }))
  registerSubscribeCommands(bot as any, api)
  bot.catch((err) => {
    throw err.error
  })

  const from = { id: USER_ID, is_bot: false, first_name: 'F' }
  async function send(updateId: number, text: string, chat: { id: number, type: 'private' | 'supergroup' }) {
    await bot.handleUpdate({
      update_id: updateId,
      message: {
        message_id: updateId,
        date: 0,
        chat,
        from,
        text,
      },
    })
  }

  try {
    await send(1, '绑定', { id: CHAT_ID, type: 'private' })
    assert.equal(replies.at(-1), ASK_TOKEN)
    await send(2, TOKEN, { id: CHAT_ID, type: 'private' })
    assert.equal((await api.store.get(USER_ID))?.accessToken, TOKEN)
    assertReadableList(replies.at(-1) ?? '')
    assert.equal(modes.at(-1), 'HTML')
    assert.equal(deleted.includes(2), true)
    assert.equal(replies.some(text => text.includes(TOKEN)), false)

    await send(3, '我的订阅', { id: CHAT_ID, type: 'private' })
    assertReadableList(replies.at(-1) ?? '')
    assert.equal(modes.at(-1), 'HTML')
    assert.equal(replies.at(-1)?.includes(TOKEN), false)

    await send(4, '绑定', { id: CHAT_ID, type: 'private' })
    assert.equal(replies.at(-1), ASK_TOKEN)
    await send(5, '我的订阅', { id: CHAT_ID, type: 'private' })
    assertReadableList(replies.at(-1) ?? '')
    assert.equal(modes.at(-1), 'HTML')

    await send(6, '解除绑定', { id: CHAT_ID, type: 'private' })
    assert.equal(await api.store.get(USER_ID), null)
    await send(7, '我的订阅', { id: CHAT_ID, type: 'private' })
    assert.equal(replies.at(-1), ASK_BIND)

    await send(8, '绑定', { id: -1001, type: 'supergroup' })
    assert.equal(replies.at(-1)?.includes('获取用户收藏'), false)
    assert.equal(logs.some(line => line.includes(TOKEN)), false)
  }
  finally {
    console.log = originalLog
    console.error = originalError
  }
})
