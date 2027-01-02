import assert from 'node:assert/strict'
import { it } from 'node:test'
import { Bot, session } from 'grammy'
import { BangumiAuthError } from '../src/modules/subscribe/bangumi.ts'
import { CATCH_UP_FAILED, CATCH_UP_RUNNING, NOTHING_TO_CATCH_UP, catchUpBoundUser, contiguousCatchUpEpisodes } from '../src/modules/subscribe/catchup.ts'
import { registerSubscribeCommands } from '../src/modules/subscribe/commands.ts'
import { ASK_BIND, bindBangumi } from '../src/modules/subscribe/service.ts'
import { CATCH_UP_CALLBACK, MENU_CATCH_UP, MENU_SUBS } from '../src/modules/subscribe/private-chat.ts'
import { privateEpisodePushText, privateEpisodeSendOptions } from '../src/modules/anime/push-text.ts'
import type { CatchUpAnimeRow } from '../src/modules/subscribe/catchup.ts'
import type { DeliveryLedger } from '../src/modules/subscribe/deliver.ts'
import type { BindingStore, SubscribeDeps } from '../src/modules/subscribe/service.ts'
import type { StoredBangumiBinding } from '../src/modules/subscribe/binding.ts'
import { STATUS } from '../src/types/index.ts'
import type { SessionData } from '../src/types/index.ts'

const NOW = new Date('2026-12-19T03:00:00Z')
const TOKEN = 'test-bangumi-token-value-123456'
const USER_ID = 42
const CHAT_ID = 42
const SUBJECT_ID = 554779
const TITLE = '学生会也有洞！'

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

function memoryLedger(): DeliveryLedger & { keys: Set<string> } {
  const keys = new Set<string>()
  return {
    keys,
    async has(telegramUserId, episodeId) {
      return keys.has(`${telegramUserId}:${episodeId}`)
    },
    async record(telegramUserId, episodeId) {
      keys.add(`${telegramUserId}:${episodeId}`)
    },
  }
}

function binding(): StoredBangumiBinding {
  return {
    telegramUserId: USER_ID,
    telegramChatId: CHAT_ID,
    bangumiUserId: 7,
    bangumiUsername: 'sai',
    accessToken: TOKEN,
    boundAt: NOW,
  }
}

function episode(id: number, link: string) {
  return { id, videoLink: link }
}

function animeRow(over: Partial<CatchUpAnimeRow> = {}): CatchUpAnimeRow {
  return {
    id: SUBJECT_ID,
    name_cn: TITLE,
    current_episode: 3,
    eps: 1,
    episodes: [
      episode(9001, 'https://t.me/AnimeNep/1'),
      episode(9002, 'https://t.me/AnimeNep/2'),
      episode(9003, 'https://t.me/AnimeNep/3'),
    ],
    ...over,
  }
}

function collections() {
  return [
    { id: SUBJECT_ID, name: 'Seitokai', name_cn: TITLE, date: '2026-10-03', collectionType: 3 },
    { id: 600001, name: 'Wish Show', name_cn: '想看新番', date: '2026-11-01', collectionType: 1 },
  ]
}

function deps(over: Partial<SubscribeDeps> & {
  store?: BindingStore
  rows?: CatchUpAnimeRow[]
  sent?: { chatId: number, text: string, options: ReturnType<typeof privateEpisodeSendOptions> }[]
} = {}): SubscribeDeps & {
  store: BindingStore & { rows?: Map<number, StoredBangumiBinding> }
  sent: { chatId: number, text: string, options: ReturnType<typeof privateEpisodeSendOptions> }[]
  ledger: DeliveryLedger & { keys: Set<string> }
} {
  const store = over.store ?? memoryStore()
  const sent = over.sent ?? []
  const ledger = (over.ledger as DeliveryLedger & { keys: Set<string> }) ?? memoryLedger()
  const rows = over.rows ?? [animeRow()]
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
    tracked: async () => rows.map(row => ({ id: row.id, name_cn: row.name_cn, status: row.status })),
    catchUpAnime: async () => rows,
    ledger,
    sendPrivate: over.sendPrivate ?? (async (chatId, text, options) => {
      sent.push({ chatId, text, options })
    }),
    ...over,
    store,
    sent,
    ledger,
  }
}

const privateActor = { chatType: 'private', telegramUserId: USER_ID, telegramChatId: CHAT_ID }

function privatePush(episodeNum: number, episodeId: number, link: string) {
  return {
    chatId: CHAT_ID,
    text: privateEpisodePushText(TITLE, episodeNum, link, episodeId, SUBJECT_ID),
    options: privateEpisodeSendOptions(link, episodeId, episodeNum),
  }
}

it('contiguous catch-up stops before a missing public link and does not skip ahead', () => {
  const ready = contiguousCatchUpEpisodes(animeRow({
    episodes: [
      episode(9001, 'https://t.me/AnimeNep/1'),
      episode(9002, ''),
      episode(9003, 'https://t.me/AnimeNep/3'),
    ],
  }))
  assert.deepEqual(ready.map(item => item.episodeNum), [1])
})

it('a bound user receives already pushed episodes in contiguous private format', async () => {
  const api = deps()
  await api.store.save(binding())
  const reply = await catchUpBoundUser(api, privateActor)
  assert.equal(reply, '')
  assert.deepEqual(api.sent, [
    privatePush(1, 9001, 'https://t.me/AnimeNep/1'),
    privatePush(2, 9002, 'https://t.me/AnimeNep/2'),
    privatePush(3, 9003, 'https://t.me/AnimeNep/3'),
  ])
  assert.equal(api.sent[0].text.includes(`<a href="https://bgm.tv/subject/${SUBJECT_ID}">${TITLE}</a>`), true)
  assert.equal(api.sent[0].text.includes('原视频'), true)
  assert.equal(api.sent[0].text.includes('评论区'), true)
  assert.equal(api.sent[0].options.link_preview_options.show_above_text, true)
})

it('requesting catch-up again does not send those episodes again', async () => {
  const api = deps()
  await api.store.save(binding())
  await catchUpBoundUser(api, privateActor)
  api.sent.length = 0
  const reply = await catchUpBoundUser(api, privateActor)
  assert.equal(reply, NOTHING_TO_CATCH_UP)
  assert.deepEqual(api.sent, [])
})

it('a second request while the first is still sending does not send an episode twice', async () => {
  const sent: string[] = []
  const api = deps({
    sendPrivate: async (_chatId, text) => {
      await new Promise(resolve => setTimeout(resolve, 5))
      sent.push(text)
    },
  })
  await api.store.save(binding())
  const replies = await Promise.all([
    catchUpBoundUser(api, privateActor),
    catchUpBoundUser(api, privateActor),
  ])
  assert.deepEqual(sent, [
    privatePush(1, 9001, 'https://t.me/AnimeNep/1').text,
    privatePush(2, 9002, 'https://t.me/AnimeNep/2').text,
    privatePush(3, 9003, 'https://t.me/AnimeNep/3').text,
  ])
  assert.equal(replies.includes(''), true)
  assert.equal(replies.includes(CATCH_UP_RUNNING), true)
  assert.equal(replies.length, 2)
  assert.equal(await catchUpBoundUser(api, privateActor), NOTHING_TO_CATCH_UP)
})

it('an unbound user is asked to bind first', async () => {
  const api = deps()
  const reply = await catchUpBoundUser(api, privateActor)
  assert.equal(reply, ASK_BIND)
  assert.deepEqual(api.sent, [])
})

it('a missing middle episode is not skipped during catch-up', async () => {
  const api = deps({
    rows: [animeRow({
      episodes: [
        episode(9001, 'https://t.me/AnimeNep/1'),
        episode(9002, ''),
        episode(9003, 'https://t.me/AnimeNep/3'),
      ],
    })],
  })
  await api.store.save(binding())
  await catchUpBoundUser(api, privateActor)
  assert.deepEqual(api.sent, [
    privatePush(1, 9001, 'https://t.me/AnimeNep/1'),
  ])
})

it('bind does not send catch-up messages', async () => {
  const api = deps()
  await bindBangumi(api, privateActor, TOKEN)
  assert.deepEqual(api.sent, [])
})

it('an untracked current-season title is not included in catch-up', async () => {
  const api = deps({
    rows: [animeRow()],
  })
  await api.store.save(binding())
  await catchUpBoundUser(api, privateActor)
  assert.equal(api.sent.length, 3)
  assert.equal(api.sent.every(item => item.text.includes(TITLE)), true)
  assert.equal(api.sent.some(item => item.text.includes('想看新番')), false)
})

const WINTER = new Date('2026-12-31T16:00:00Z')
const AUTUMN_CATCH_ID = 554779
const SUMMER_CATCH_ID = 600002
const COMPLETED_CATCH_ID = 600011

it('on 2027-01-01 catch-up includes earlier and completed tracked titles still in wish or doing', async () => {
  const autumn = animeRow({
    id: AUTUMN_CATCH_ID,
    name_cn: TITLE,
    status: STATUS.AIRED,
    current_episode: 3,
    episodes: [
      episode(9001, 'https://t.me/AnimeNep/1'),
      episode(9002, ''),
      episode(9003, 'https://t.me/AnimeNep/3'),
    ],
  })
  const completed = animeRow({
    id: COMPLETED_CATCH_ID,
    name_cn: '上季已完结',
    status: STATUS.COMPLETED,
    current_episode: 2,
    episodes: [
      episode(8001, 'https://t.me/AnimeNep/c1'),
      episode(8002, 'https://t.me/AnimeNep/c2'),
    ],
  })
  const summer = animeRow({
    id: SUMMER_CATCH_ID,
    name_cn: '上季动画',
    status: STATUS.AIRED,
    current_episode: 1,
    episodes: [episode(7001, 'https://t.me/AnimeNep/old1')],
  })
  const api = deps({
    now: WINTER,
    rows: [autumn, completed, summer],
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
          { id: AUTUMN_CATCH_ID, name: 'Seitokai', name_cn: TITLE, date: '2026-10-03', collectionType: 3 },
          { id: COMPLETED_CATCH_ID, name: 'Done Fall', name_cn: '上季已完结', date: '2026-10-10', collectionType: 3 },
          { id: SUMMER_CATCH_ID, name: 'Old Show', name_cn: '上季动画', date: '2026-07-01', collectionType: 3 },
        ]
      },
    },
  })
  await api.store.save(binding())
  const reply = await catchUpBoundUser(api, privateActor)
  assert.equal(reply, '')
  assert.deepEqual(api.sent, [
    privatePush(1, 9001, 'https://t.me/AnimeNep/1'),
    {
      chatId: CHAT_ID,
      text: privateEpisodePushText('上季已完结', 1, 'https://t.me/AnimeNep/c1', 8001, COMPLETED_CATCH_ID),
      options: privateEpisodeSendOptions('https://t.me/AnimeNep/c1', 8001, 1),
    },
    {
      chatId: CHAT_ID,
      text: privateEpisodePushText('上季已完结', 2, 'https://t.me/AnimeNep/c2', 8002, COMPLETED_CATCH_ID),
      options: privateEpisodeSendOptions('https://t.me/AnimeNep/c2', 8002, 2),
    },
    {
      chatId: CHAT_ID,
      text: privateEpisodePushText('上季动画', 1, 'https://t.me/AnimeNep/old1', 7001, SUMMER_CATCH_ID),
      options: privateEpisodeSendOptions('https://t.me/AnimeNep/old1', 7001, 1),
    },
  ])
  api.sent.length = 0
  assert.equal(await catchUpBoundUser(api, privateActor), NOTHING_TO_CATCH_UP)
  assert.deepEqual(api.sent, [])
})

function eightEpisodeRow(): CatchUpAnimeRow {
  return animeRow({
    current_episode: 8,
    episodes: Array.from({ length: 8 }, (_, index) => episode(9001 + index, `https://t.me/AnimeNep/${index + 1}`)),
  })
}

it('catch-up skips episodes already watched on Bangumi for every user', async () => {
  const api = deps({
    rows: [eightEpisodeRow()],
    bangumi: {
      async me(token) {
        if (token !== TOKEN)
          throw new BangumiAuthError()
        return { id: 7, username: 'sai', nickname: 'Sai' }
      },
      async collections(token) {
        if (token !== TOKEN)
          throw new BangumiAuthError()
        return [{ id: SUBJECT_ID, name: 'Seitokai', name_cn: TITLE, date: '2026-10-03', collectionType: 3, epStatus: 5 }]
      },
    },
  })
  await api.store.save(binding())
  const reply = await catchUpBoundUser(api, privateActor)
  assert.equal(reply, '')
  assert.deepEqual(api.sent.map(item => item.text), [
    privateEpisodePushText(TITLE, 6, 'https://t.me/AnimeNep/6', 9006, SUBJECT_ID),
    privateEpisodePushText(TITLE, 7, 'https://t.me/AnimeNep/7', 9007, SUBJECT_ID),
    privateEpisodePushText(TITLE, 8, 'https://t.me/AnimeNep/8', 9008, SUBJECT_ID),
  ])
})

it('catch-up sends nothing when Bangumi progress already covers every pushed episode', async () => {
  const api = deps({
    rows: [eightEpisodeRow()],
    bangumi: {
      async me(token) {
        if (token !== TOKEN)
          throw new BangumiAuthError()
        return { id: 7, username: 'sai', nickname: 'Sai' }
      },
      async collections(token) {
        if (token !== TOKEN)
          throw new BangumiAuthError()
        return [{ id: SUBJECT_ID, name: 'Seitokai', name_cn: TITLE, date: '2026-10-03', collectionType: 3, epStatus: 8 }]
      },
    },
  })
  await api.store.save(binding())
  assert.equal(await catchUpBoundUser(api, privateActor), NOTHING_TO_CATCH_UP)
  assert.deepEqual(api.sent, [])
})

it('catch-up on a sequel starting at episode 13 skips watched counts, not absolute episode numbers', async () => {
  const sequelTitle = '续作动画'
  const api = deps({
    rows: [animeRow({
      name_cn: sequelTitle,
      eps: 13,
      current_episode: 20,
      episodes: Array.from({ length: 8 }, (_, index) => episode(9101 + index, `https://t.me/AnimeNep/${13 + index}`)),
    })],
    bangumi: {
      async me(token) {
        if (token !== TOKEN)
          throw new BangumiAuthError()
        return { id: 7, username: 'sai', nickname: 'Sai' }
      },
      async collections(token) {
        if (token !== TOKEN)
          throw new BangumiAuthError()
        return [{ id: SUBJECT_ID, name: 'Sequel', name_cn: sequelTitle, date: '2026-10-03', collectionType: 3, epStatus: 5 }]
      },
    },
  })
  await api.store.save(binding())
  const reply = await catchUpBoundUser(api, privateActor)
  assert.equal(reply, '')
  assert.deepEqual(api.sent.map(item => item.text), [
    privateEpisodePushText(sequelTitle, 18, 'https://t.me/AnimeNep/18', 9106, SUBJECT_ID),
    privateEpisodePushText(sequelTitle, 19, 'https://t.me/AnimeNep/19', 9107, SUBJECT_ID),
    privateEpisodePushText(sequelTitle, 20, 'https://t.me/AnimeNep/20', 9108, SUBJECT_ID),
  ])
})

it('catch-up still stops before a gap after skipping Bangumi-watched episodes', async () => {
  const api = deps({
    rows: [animeRow({
      current_episode: 8,
      episodes: [
        episode(9001, 'https://t.me/AnimeNep/1'),
        episode(9002, 'https://t.me/AnimeNep/2'),
        episode(9003, 'https://t.me/AnimeNep/3'),
        episode(9004, 'https://t.me/AnimeNep/4'),
        episode(9005, 'https://t.me/AnimeNep/5'),
        episode(9006, ''),
        episode(9007, 'https://t.me/AnimeNep/7'),
        episode(9008, 'https://t.me/AnimeNep/8'),
      ],
    })],
    bangumi: {
      async me(token) {
        if (token !== TOKEN)
          throw new BangumiAuthError()
        return { id: 7, username: 'sai', nickname: 'Sai' }
      },
      async collections(token) {
        if (token !== TOKEN)
          throw new BangumiAuthError()
        return [{ id: SUBJECT_ID, name: 'Seitokai', name_cn: TITLE, date: '2026-10-03', collectionType: 3, epStatus: 3 }]
      },
    },
  })
  await api.store.save(binding())
  await catchUpBoundUser(api, privateActor)
  assert.deepEqual(api.sent.map(item => item.text), [
    privateEpisodePushText(TITLE, 4, 'https://t.me/AnimeNep/4', 9004, SUBJECT_ID),
    privateEpisodePushText(TITLE, 5, 'https://t.me/AnimeNep/5', 9005, SUBJECT_ID),
  ])
})

async function withBot(api: ReturnType<typeof deps>, run: (bot: Bot, sent: {
  texts: string[]
  markups: unknown[]
  options: unknown[]
}) => Promise<void>) {
  const texts: string[] = []
  const markups: unknown[] = []
  const options: unknown[] = []
  const bot = new Bot('123:abc', { botInfo: { id: 99, is_bot: true, first_name: 't', username: 't' } })
  bot.api.config.use(async (_prev, method, payload) => {
    if (method === 'sendMessage' && payload.text) {
      texts.push(String(payload.text))
      markups.push(payload.reply_markup)
      options.push(payload)
    }
    return {
      ok: true,
      result: method === 'deleteMessage' || method === 'answerCallbackQuery'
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
  await run(bot, { texts, markups, options })
}

function catchUpButton(markup: unknown): { text?: string, callback_data?: string } | undefined {
  const keyboard = markup as { inline_keyboard?: { text?: string, callback_data?: string }[][] }
  return keyboard?.inline_keyboard?.flat().find(button => button.text === MENU_CATCH_UP)
}

it('after bind and on 我的订阅, the list shows 补看已更新', async () => {
  const api = deps()
  await withBot(api, async (bot, sent) => {
    const from = { id: USER_ID, is_bot: false, first_name: 'F' }
    await bot.handleUpdate({
      update_id: 1,
      message: {
        message_id: 1,
        date: 0,
        chat: { id: CHAT_ID, type: 'private' },
        from,
        text: `/bind ${TOKEN}`,
        entities: [{ type: 'bot_command', offset: 0, length: 5 }],
      },
    })
    assert.equal(catchUpButton(sent.markups.at(-1))?.text, MENU_CATCH_UP)
    assert.equal(api.sent.length, 0)

    await bot.handleUpdate({
      update_id: 2,
      message: {
        message_id: 2,
        date: 0,
        chat: { id: CHAT_ID, type: 'private' },
        from,
        text: MENU_SUBS,
      },
    })
    assert.equal(catchUpButton(sent.markups.at(-1))?.callback_data, CATCH_UP_CALLBACK)

    await bot.handleUpdate({
      update_id: 3,
      message: {
        message_id: 3,
        date: 0,
        chat: { id: CHAT_ID, type: 'private' },
        from,
        text: '/subs',
        entities: [{ type: 'bot_command', offset: 0, length: 5 }],
      },
    })
    assert.equal(catchUpButton(sent.markups.at(-1))?.text, MENU_CATCH_UP)
  })
})

it('tapping 补看已更新 delivers already pushed episodes and a second tap does not resend', async () => {
  const api = deps()
  await api.store.save(binding())
  await withBot(api, async (bot, sent) => {
    const from = { id: USER_ID, is_bot: false, first_name: 'F' }
    await bot.handleUpdate({
      update_id: 1,
      message: {
        message_id: 1,
        date: 0,
        chat: { id: CHAT_ID, type: 'private' },
        from,
        text: '/subs',
        entities: [{ type: 'bot_command', offset: 0, length: 5 }],
      },
    })
    const button = catchUpButton(sent.markups.at(-1))
    assert.equal(button?.callback_data, CATCH_UP_CALLBACK)
    await bot.handleUpdate({
      update_id: 2,
      callback_query: {
        id: 'cb2',
        from,
        chat_instance: 'x',
        data: CATCH_UP_CALLBACK,
        message: { message_id: 10, date: 0, chat: { id: CHAT_ID, type: 'private' }, from, text: 'list' },
      },
    })
    assert.deepEqual(api.sent, [
      privatePush(1, 9001, 'https://t.me/AnimeNep/1'),
      privatePush(2, 9002, 'https://t.me/AnimeNep/2'),
      privatePush(3, 9003, 'https://t.me/AnimeNep/3'),
    ])
    api.sent.length = 0
    await bot.handleUpdate({
      update_id: 3,
      callback_query: {
        id: 'cb3',
        from,
        chat_instance: 'x',
        data: CATCH_UP_CALLBACK,
        message: { message_id: 10, date: 0, chat: { id: CHAT_ID, type: 'private' }, from, text: 'list' },
      },
    })
    assert.deepEqual(api.sent, [])
    assert.equal(sent.texts.at(-1), NOTHING_TO_CATCH_UP)
  })
})

it('a failed private send is not reported as nothing to catch up', async () => {
  const api = deps({
    sendPrivate: async () => {
      throw new Error('telegram 400')
    },
  })
  await api.store.save(binding())
  const reply = await catchUpBoundUser(api, privateActor)
  assert.equal(reply, CATCH_UP_FAILED)
  assert.equal(reply === NOTHING_TO_CATCH_UP, false)
  assert.equal(api.ledger.keys.size, 0)
})

it('an unbound private request for 补看已更新 asks the user to bind first', async () => {
  const api = deps()
  await withBot(api, async (bot, sent) => {
    await bot.handleUpdate({
      update_id: 1,
      message: {
        message_id: 1,
        date: 0,
        chat: { id: CHAT_ID, type: 'private' },
        from: { id: USER_ID, is_bot: false, first_name: 'F' },
        text: MENU_CATCH_UP,
      },
    })
    assert.equal(sent.texts.at(-1), ASK_BIND)
    assert.deepEqual(api.sent, [])
  })
})
