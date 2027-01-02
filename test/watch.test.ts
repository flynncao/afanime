import assert from 'node:assert/strict'
import { it } from 'node:test'
import { Bot, session } from 'grammy'
import {
  BangumiAuthError,
  BangumiPermissionError,
  createBangumiUserApi,
} from '../src/modules/subscribe/bangumi.ts'
import { registerSubscribeCommands } from '../src/modules/subscribe/commands.ts'
import { formatSubscriptionList, matchSeasonSubscriptions, nextEpisodeGroupHref, nextWatchesFor } from '../src/modules/subscribe/match.ts'
import { nextWatchButtonLabel } from '../src/modules/subscribe/private-chat.ts'
import {
  WATCH_BIND_TOAST,
  WATCH_GROUP_OK,
  WATCH_PERMISSION_TOAST,
  WATCH_PRIVATE_OK,
} from '../src/modules/subscribe/watch.ts'
import { privateEpisodePushText, privateEpisodeSendOptions } from '../src/modules/anime/push-text.ts'
import { STATUS } from '../src/types/index.ts'
import type { BindingStore, SubscribeDeps } from '../src/modules/subscribe/service.ts'
import type { StoredBangumiBinding } from '../src/modules/subscribe/binding.ts'
import type { CatchUpAnimeRow } from '../src/modules/subscribe/catchup.ts'
import type { DeliveryLedger } from '../src/modules/subscribe/deliver.ts'
import type { SessionData } from '../src/types/index.ts'

const NOW = new Date('2026-12-19T03:00:00Z')
const WINTER = new Date('2026-12-31T16:00:00Z')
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

function animeRow(over: Partial<CatchUpAnimeRow> = {}): CatchUpAnimeRow {
  return {
    id: SUBJECT_ID,
    name_cn: TITLE,
    status: STATUS.AIRED,
    current_episode: 6,
    eps: 1,
    episodes: [
      { id: 9001, videoLink: 'https://t.me/AnimeNep/1' },
      { id: 9002, videoLink: 'https://t.me/AnimeNep/2' },
      { id: 9003, videoLink: 'https://t.me/AnimeNep/3' },
      { id: 9004, videoLink: 'https://t.me/AnimeNep/4' },
      { id: 9005, videoLink: 'https://t.me/AnimeNep/5' },
      { id: 9006, videoLink: 'https://t.me/AnimeNep/6' },
    ],
    ...over,
  }
}

function deps(over: Partial<SubscribeDeps> & {
  store?: BindingStore
  rows?: CatchUpAnimeRow[]
  sent?: { chatId: number, text: string, options: ReturnType<typeof privateEpisodeSendOptions> }[]
  watched?: { token: string, episodeId: number }[]
  watchError?: Error
} = {}): SubscribeDeps & {
  store: BindingStore
  sent: { chatId: number, text: string, options: ReturnType<typeof privateEpisodeSendOptions> }[]
  ledger: DeliveryLedger & { keys: Set<string> }
  watched: { token: string, episodeId: number }[]
} {
  const store = over.store ?? memoryStore()
  const sent = over.sent ?? []
  const ledger = (over.ledger as DeliveryLedger & { keys: Set<string> }) ?? memoryLedger()
  const rows = over.rows ?? [animeRow()]
  const watched = over.watched ?? []
  return {
    now: over.now ?? NOW,
    store,
    bangumi: over.bangumi ?? {
      async me() {
        return { id: 7, username: 'sai', nickname: 'Sai' }
      },
      async collections() {
        return [{
          id: SUBJECT_ID,
          name: 'Seitokai',
          name_cn: TITLE,
          date: '2026-10-03',
          collectionType: 3,
          epStatus: 5,
          totalEpisodes: 12,
        }]
      },
      async markEpisodeWatched(token, episodeId) {
        if (over.watchError)
          throw over.watchError
        watched.push({ token, episodeId })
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
    watched,
  }
}

async function withBot(api: ReturnType<typeof deps>, run: (bot: Bot, sent: {
  texts: string[]
  markups: unknown[]
  answers: { text?: string }[]
  edits: unknown[]
}) => Promise<void>) {
  const texts: string[] = []
  const markups: unknown[] = []
  const answers: { text?: string }[] = []
  const edits: unknown[] = []
  const bot = new Bot('123:abc', { botInfo: { id: 99, is_bot: true, first_name: 't', username: 't' } })
  bot.api.config.use(async (_prev, method, payload) => {
    if (method === 'sendMessage' && payload.text) {
      texts.push(String(payload.text))
      markups.push(payload.reply_markup)
    }
    if (method === 'answerCallbackQuery')
      answers.push({ text: payload.text ? String(payload.text) : undefined })
    if (method === 'editMessageReplyMarkup')
      edits.push(payload.reply_markup)
    return {
      ok: true,
      result: method === 'answerCallbackQuery' || method === 'editMessageReplyMarkup' || method === 'deleteMessage'
        ? true
        : { message_id: 10, chat: { id: payload.chat_id ?? CHAT_ID, type: payload.chat_id === -1001 ? 'supergroup' : 'private' }, date: 0, text: payload.text || '' },
    }
  })
  bot.use(session({
    initial: (): SessionData => ({ activeAnimeCount: 0, animes: [], message: '', awaitingBangumiToken: false }),
  }))
  registerSubscribeCommands(bot as any, api)
  bot.catch((err) => {
    throw err.error
  })
  await run(bot, { texts, markups, answers, edits })
}

it('Bangumi marks an episode watched with type 2 and maps 401 and 403 without leaking the token', async () => {
  const calls: { url: string, token: string, body: unknown }[] = []
  const api = createBangumiUserApi({
    async get() {
      return { status: 200, data: {} }
    },
    async put(url, token, body) {
      calls.push({ url, token, body })
      if (token === 'expired-token-value-123456')
        return { status: 401, data: { description: `bad ${token}` } }
      if (token === 'readonly-token-value-123456')
        return { status: 403, data: { description: `denied ${token}` } }
      if (token === 'broken-token-value-1234567')
        return { status: 500, data: { description: `fail ${token}` } }
      return { status: 204, data: undefined }
    },
  })
  await api.markEpisodeWatched(TOKEN, 9006)
  assert.deepEqual(calls[0], {
    url: '/v0/users/-/collections/-/episodes/9006',
    token: TOKEN,
    body: { type: 2 },
  })
  await assert.rejects(() => api.markEpisodeWatched('expired-token-value-123456', 9006), BangumiAuthError)
  await assert.rejects(() => api.markEpisodeWatched('readonly-token-value-123456', 9006), BangumiPermissionError)
  await assert.rejects(async () => {
    try {
      await api.markEpisodeWatched('broken-token-value-1234567', 9006)
    }
    catch (error) {
      assert.equal(String(error).includes('broken-token-value-1234567'), false)
      throw error
    }
  })
})

it('completed and earlier-season tracked titles stay on the list with progress, and archived titles stay hidden', () => {
  const match = matchSeasonSubscriptions(
    [
      { id: 700001, name: 'Winter Show', name_cn: '冬季新番', date: '2027-01-05', collectionType: 3, epStatus: 1, totalEpisodes: 12 },
      { id: SUBJECT_ID, name: 'Seitokai', name_cn: TITLE, date: '2026-10-03', collectionType: 3, epStatus: 5, totalEpisodes: 12 },
      { id: 600011, name: 'Done Fall', name_cn: '上季已完结', date: '2026-10-10', collectionType: 3, epStatus: 12, totalEpisodes: 12 },
      { id: 600012, name: 'Archived Fall', name_cn: '上季已归档', date: '2026-10-12', collectionType: 3, epStatus: 3 },
      { id: 600002, name: 'Old Show', name_cn: '上季动画', date: '2026-07-01', collectionType: 1, epStatus: 0 },
    ],
    [
      { id: 700001, name_cn: '冬季新番', status: STATUS.AIRED },
      { id: SUBJECT_ID, name_cn: TITLE, status: STATUS.AIRED },
      { id: 600011, name_cn: '上季已完结', status: STATUS.COMPLETED },
      { id: 600012, name_cn: '上季已归档', status: STATUS.ARCHIVED },
      { id: 600002, name_cn: '上季动画', status: STATUS.COMPLETED },
    ],
    WINTER,
  )
  const text = formatSubscriptionList(match, 'sai', [
    { id: 700001, status: STATUS.AIRED },
    { id: SUBJECT_ID, status: STATUS.AIRED },
    { id: 600011, status: STATUS.COMPLETED },
    { id: 600012, status: STATUS.ARCHIVED },
    { id: 600002, status: STATUS.COMPLETED },
  ])
  assert.equal(text.includes('冬季新番'), true)
  assert.equal(text.includes('已看 1/12 集'), true)
  assert.equal(text.includes(TITLE), true)
  assert.equal(text.includes('已看 5/12 集'), true)
  assert.equal(text.includes('上季已完结'), true)
  assert.equal(text.includes('已完结'), true)
  assert.equal(text.includes('上季动画'), true)
  assert.equal(text.includes('未看'), true)
  assert.equal(text.includes('上季已归档'), false)
})

const TEST_GROUP_CHAT_ID = '-100123456'

it('subs links the next available episode to the stored group message', () => {
  const match = matchSeasonSubscriptions(
    [{ id: SUBJECT_ID, name: 'Seitokai', name_cn: TITLE, date: '2026-10-03', collectionType: 3, epStatus: 5, totalEpisodes: 12 }],
    [{ id: SUBJECT_ID, name_cn: TITLE, status: STATUS.AIRED }],
    NOW,
  )
  const row = {
    ...animeRow(),
    threadID: 77,
    episodes: animeRow().episodes!.map((slot, index) => index === 5 ? { ...slot, groupMessageId: 441 } : slot),
  }
  assert.equal(
    nextEpisodeGroupHref(TEST_GROUP_CHAT_ID, row, 6),
    'https://t.me/c/123456/77/441',
  )
  const text = formatSubscriptionList(match, 'sai', [{ id: SUBJECT_ID, status: STATUS.AIRED }], [row], TEST_GROUP_CHAT_ID)
  assert.equal(text.includes('<a href="https://t.me/c/123456/77/441">下一集可看第 6 集</a>'), true)
  assert.equal(text.includes('下一集未更新'), false)
})

it('subs falls back to the anime topic when a historical episode has no group message id', () => {
  const match = matchSeasonSubscriptions(
    [{ id: SUBJECT_ID, name: 'Seitokai', name_cn: TITLE, date: '2026-10-03', collectionType: 3, epStatus: 5, totalEpisodes: 12 }],
    [{ id: SUBJECT_ID, name_cn: TITLE, status: STATUS.AIRED }],
    NOW,
  )
  const row = { ...animeRow(), threadID: 77 }
  const text = formatSubscriptionList(match, 'sai', [{ id: SUBJECT_ID, status: STATUS.AIRED }], [row], TEST_GROUP_CHAT_ID)
  assert.equal(text.includes('<a href="https://t.me/c/123456/77">下一集可看第 6 集</a>'), true)
})

it('subs keeps the next-episode line as plain text without a supergroup id or topic', () => {
  const match = matchSeasonSubscriptions(
    [{ id: SUBJECT_ID, name: 'Seitokai', name_cn: TITLE, date: '2026-10-03', collectionType: 3, epStatus: 5, totalEpisodes: 12 }],
    [{ id: SUBJECT_ID, name_cn: TITLE, status: STATUS.AIRED }],
    NOW,
  )
  const row = animeRow()
  const withoutGroup = formatSubscriptionList(match, 'sai', [{ id: SUBJECT_ID, status: STATUS.AIRED }], [{ ...row, threadID: 77 }])
  assert.equal(withoutGroup.includes('下一集可看第 6 集'), true)
  assert.equal(withoutGroup.includes('https://t.me/c/'), false)
  const withoutThread = formatSubscriptionList(match, 'sai', [{ id: SUBJECT_ID, status: STATUS.AIRED }], [row], TEST_GROUP_CHAT_ID)
  assert.equal(withoutThread.includes('（在看，已看 5/12 集，下一集可看第 6 集）'), true)
  assert.equal(withoutThread.includes('https://t.me/c/'), false)
})

it('the next episode button appears when that episode has a public link', async () => {
  const match = matchSeasonSubscriptions(
    [{ id: SUBJECT_ID, name: 'Seitokai', name_cn: TITLE, date: '2026-10-03', collectionType: 3, epStatus: 5, totalEpisodes: 12 }],
    [{ id: SUBJECT_ID, name_cn: TITLE, status: STATUS.AIRED }],
    NOW,
  )
  const watches = nextWatchesFor(match, [animeRow()])
  assert.deepEqual(watches.map(item => item.episodeNum), [6])
  assert.equal(nextWatchButtonLabel(TITLE, 6), `▶️ 看《${TITLE}》第 6 集`)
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
    const keyboard = sent.markups.at(-1) as { inline_keyboard?: { text?: string, callback_data?: string }[][] }
    assert.equal(keyboard.inline_keyboard?.[0]?.[0]?.text, '补看已更新')
    assert.equal(keyboard.inline_keyboard?.[1]?.[0]?.text, `▶️ 看《${TITLE}》第 6 集`)
    assert.equal(keyboard.inline_keyboard?.[1]?.[0]?.callback_data, 'ep-next:9006')
    await bot.handleUpdate({
      update_id: 2,
      callback_query: {
        id: 'cb2',
        from,
        chat_instance: 'x',
        data: 'ep-next:9006',
        message: { message_id: 10, date: 0, chat: { id: CHAT_ID, type: 'private' }, from, text: 'list' },
      },
    })
    assert.equal(api.sent.length, 1)
    assert.equal(api.sent[0].text, privateEpisodePushText(TITLE, 6, 'https://t.me/AnimeNep/6', 9006, SUBJECT_ID))
    assert.equal(api.sent[0].options.reply_markup.inline_keyboard[0][0].text, '✅ 标记第 6 集看过')
    assert.equal(api.sent[0].options.reply_markup.inline_keyboard[0][0].callback_data, 'ep-watched:9006')
    assert.equal(api.ledger.keys.has(`${USER_ID}:9006`), true)
  })
})

it('tapping the watched button syncs Bangumi, updates a private button, and keeps a group button', async () => {
  const api = deps()
  await api.store.save(binding())
  await withBot(api, async (bot, sent) => {
    const from = { id: USER_ID, is_bot: false, first_name: 'F' }
    await bot.handleUpdate({
      update_id: 1,
      callback_query: {
        id: 'cb1',
        from,
        chat_instance: 'x',
        data: 'ep-watched:9006',
        message: {
          message_id: 11,
          date: 0,
          chat: { id: CHAT_ID, type: 'private' },
          from,
          text: 'card',
          reply_markup: { inline_keyboard: [[{ text: '✅ 标记第 6 集看过', callback_data: 'ep-watched:9006' }]] },
        },
      },
    })
    assert.deepEqual(api.watched, [{ token: TOKEN, episodeId: 9006 }])
    assert.equal(sent.answers.at(-1)?.text, WATCH_PRIVATE_OK)
    const edited = sent.edits.at(-1) as { inline_keyboard?: { text?: string }[][] }
    assert.equal(edited.inline_keyboard?.[0]?.[0]?.text, '✅ 已标记看过')

    await bot.handleUpdate({
      update_id: 2,
      callback_query: {
        id: 'cb2',
        from,
        chat_instance: 'x',
        data: 'ep-watched:9006',
        message: {
          message_id: 12,
          date: 0,
          chat: { id: -1001, type: 'supergroup' },
          from,
          text: 'group card',
          reply_markup: { inline_keyboard: [[{ text: '✅ 标记第 6 集看过', callback_data: 'ep-watched:9006' }]] },
        },
      },
    })
    assert.equal(sent.answers.at(-1)?.text, WATCH_GROUP_OK)
    assert.equal(sent.edits.length, 1)
  })
})

it('an unbound watched tap asks the user to bind and does not edit the message', async () => {
  const api = deps()
  await withBot(api, async (bot, sent) => {
    await bot.handleUpdate({
      update_id: 1,
      callback_query: {
        id: 'cb1',
        from: { id: USER_ID, is_bot: false, first_name: 'F' },
        chat_instance: 'x',
        data: 'ep-watched:9006',
        message: {
          message_id: 11,
          date: 0,
          chat: { id: CHAT_ID, type: 'private' },
          from: { id: USER_ID, is_bot: false, first_name: 'F' },
          text: 'card',
        },
      },
    })
    assert.equal(sent.answers.at(-1)?.text, WATCH_BIND_TOAST)
    assert.equal(sent.edits.length, 0)
    assert.deepEqual(api.watched, [])
  })
})

it('a 403 or 401 watched tap asks the user to bind again with write permission and does not leak the token', async () => {
  for (const watchError of [new BangumiPermissionError(), new BangumiAuthError()]) {
    const api = deps({ watchError })
    await api.store.save(binding())
    await withBot(api, async (bot, sent) => {
      await bot.handleUpdate({
        update_id: 1,
        callback_query: {
          id: 'cb1',
          from: { id: USER_ID, is_bot: false, first_name: 'F' },
          chat_instance: 'x',
          data: 'ep-watched:9006',
          message: {
            message_id: 11,
            date: 0,
            chat: { id: CHAT_ID, type: 'private' },
            from: { id: USER_ID, is_bot: false, first_name: 'F' },
            text: 'card',
          },
        },
      })
      assert.equal(sent.answers.at(-1)?.text, WATCH_PERMISSION_TOAST)
      assert.equal(sent.answers.some(answer => (answer.text || '').includes(TOKEN)), false)
      assert.equal(sent.texts.some(text => text.includes(TOKEN)), false)
      assert.equal(sent.edits.length, 0)
    })
  }
})
