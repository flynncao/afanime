import assert from 'node:assert/strict'
import { it } from 'node:test'
import { Bot, session } from 'grammy'
import { BangumiAuthError } from '../src/modules/subscribe/bangumi.ts'
import { registerSubscribeCommands } from '../src/modules/subscribe/commands.ts'
import { notifyBoundUsersOfPushes } from '../src/modules/subscribe/deliver.ts'
import type { DeliverDeps, DeliveryLedger, SuccessfulGroupPush } from '../src/modules/subscribe/deliver.ts'
import {
  ALREADY_TRACKED,
  requestAlreadyRecordedText,
  requestCallbackData,
  requestRecordedText,
  requestTrackUpdate,
} from '../src/modules/subscribe/request.ts'
import type { TrackRequestStore } from '../src/modules/subscribe/request.ts'
import { ASK_BIND } from '../src/modules/subscribe/service.ts'
import { MENU_CATCH_UP, MENU_REQUEST, MENU_SUBS } from '../src/modules/subscribe/private-chat.ts'
import { episodePushText, privateEpisodePushText, privateEpisodeSendOptions } from '../src/modules/anime/push-text.ts'
import type { BindingStore, SubscribeDeps } from '../src/modules/subscribe/service.ts'
import type { StoredBangumiBinding } from '../src/modules/subscribe/binding.ts'
import type { SessionData } from '../src/types/index.ts'

const NOW = new Date('2026-12-19T03:00:00Z')
const TOKEN = 'test-bangumi-token-value-123456'
const USER_ID = 42
const OTHER_ID = 43
const CHAT_ID = 42
const TRACKED_ID = 554779
const UNTRACKED_ID = 600001
const UNTRACKED_TITLE = '想看新番'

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

function memoryRequests(): TrackRequestStore & { keys: Set<string> } {
  const keys = new Set<string>()
  const bySubject = new Map<number, Set<number>>()
  return {
    keys,
    async has(telegramUserId, subjectId) {
      return keys.has(`${telegramUserId}:${subjectId}`)
    },
    async record(telegramUserId, subjectId) {
      keys.add(`${telegramUserId}:${subjectId}`)
      const users = bySubject.get(subjectId) ?? new Set<number>()
      users.add(telegramUserId)
      bySubject.set(subjectId, users)
    },
    async listUserIds(subjectId) {
      return [...(bySubject.get(subjectId) ?? [])]
    },
  }
}

function binding(over: Partial<StoredBangumiBinding> = {}): StoredBangumiBinding {
  return {
    telegramUserId: USER_ID,
    telegramChatId: CHAT_ID,
    bangumiUserId: 7,
    bangumiUsername: 'sai',
    accessToken: TOKEN,
    boundAt: NOW,
    ...over,
  }
}

function collections() {
  return [
    { id: TRACKED_ID, name: 'Seitokai', name_cn: '学生会也有洞！', date: '2026-10-03', collectionType: 3 },
    { id: UNTRACKED_ID, name: 'Wish Show', name_cn: UNTRACKED_TITLE, date: '2026-11-01', collectionType: 1 },
  ]
}

function deps(over: Partial<SubscribeDeps> & { store?: BindingStore } = {}): SubscribeDeps & {
  store: BindingStore
  requests: TrackRequestStore & { keys: Set<string> }
} {
  const store = over.store ?? memoryStore()
  const requests = (over.requests as TrackRequestStore & { keys: Set<string> }) ?? memoryRequests()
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
    tracked: async () => [{ id: TRACKED_ID, name_cn: '学生会也有洞！' }],
    requests,
    ...over,
    store,
    requests,
  }
}

const privateActor = { chatType: 'private', telegramUserId: USER_ID, telegramChatId: CHAT_ID }

function laterPush(): SuccessfulGroupPush {
  return {
    subjectId: UNTRACKED_ID,
    episodeId: 9101,
    pushEpisodeNum: 1,
    link: 'https://t.me/AnimeNep/11',
    text: episodePushText('https://t.me/AnimeNep/11', 9101),
  }
}

function privatePush() {
  return {
    chatId: CHAT_ID,
    text: privateEpisodePushText(UNTRACKED_TITLE, 1, 'https://t.me/AnimeNep/11', 9101, UNTRACKED_ID),
    options: privateEpisodeSendOptions('https://t.me/AnimeNep/11', 9101, 1),
  }
}

async function withBot(
  api: SubscribeDeps,
  run: (bot: Bot, sent: { texts: string[], markups: unknown[] }) => Promise<void>,
) {
  const sent = { texts: [] as string[], markups: [] as unknown[] }
  const bot = new Bot('123:abc', { botInfo: { id: 99, is_bot: true, first_name: 't', username: 't' } })
  bot.api.config.use(async (_prev, method, payload) => {
    if (method === 'sendMessage' && payload.text) {
      sent.texts.push(String(payload.text))
      sent.markups.push(payload.reply_markup)
    }
    return {
      ok: true,
      result: method === 'answerCallbackQuery'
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
  await run(bot, sent)
}

function requestButtons(markup: unknown): { text?: string, callback_data?: string }[] {
  const keyboard = markup as { inline_keyboard?: { text?: string, callback_data?: string }[][] }
  return keyboard?.inline_keyboard?.flat().filter(button => button.text?.startsWith(MENU_REQUEST)) ?? []
}

it('我的订阅 shows 请求追更 for an untracked current-season title', async () => {
  const api = deps()
  await api.store.save(binding())
  await withBot(api, async (bot, sent) => {
    await bot.handleUpdate({
      update_id: 1,
      message: {
        message_id: 1,
        date: 0,
        chat: { id: CHAT_ID, type: 'private' },
        from: { id: USER_ID, is_bot: false, first_name: 'F' },
        text: MENU_SUBS,
      },
    })
    const buttons = requestButtons(sent.markups.at(-1))
    assert.equal(buttons.length, 1)
    assert.equal(buttons[0]?.text, `${MENU_REQUEST}：${UNTRACKED_TITLE}`)
    assert.equal(buttons[0]?.callback_data, requestCallbackData(UNTRACKED_ID))
    const catchUp = (sent.markups.at(-1) as { inline_keyboard?: { text?: string }[][] })
      .inline_keyboard?.flat()
      .some(button => button.text === MENU_CATCH_UP)
    assert.equal(catchUp, true)
  })
})

it('requesting an untracked title records it and a second request does not duplicate', async () => {
  const api = deps()
  await api.store.save(binding())
  const first = await requestTrackUpdate(api, privateActor, UNTRACKED_ID)
  assert.equal(first, requestRecordedText(UNTRACKED_TITLE))
  assert.equal(api.requests.keys.size, 1)
  const second = await requestTrackUpdate(api, privateActor, UNTRACKED_ID)
  assert.equal(second, requestAlreadyRecordedText(UNTRACKED_TITLE))
  assert.equal(api.requests.keys.size, 1)
})

it('tapping 请求追更 records the title once', async () => {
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
        text: MENU_SUBS,
      },
    })
    const callback = requestButtons(sent.markups.at(-1))[0]?.callback_data
    assert.equal(callback, requestCallbackData(UNTRACKED_ID))
    await bot.handleUpdate({
      update_id: 2,
      callback_query: {
        id: 'cb2',
        from,
        chat_instance: 'x',
        data: callback,
        message: { message_id: 10, date: 0, chat: { id: CHAT_ID, type: 'private' }, from, text: 'list' },
      },
    })
    assert.equal(sent.texts.at(-1), requestRecordedText(UNTRACKED_TITLE))
    await bot.handleUpdate({
      update_id: 3,
      callback_query: {
        id: 'cb3',
        from,
        chat_instance: 'x',
        data: callback,
        message: { message_id: 10, date: 0, chat: { id: CHAT_ID, type: 'private' }, from, text: 'list' },
      },
    })
    assert.equal(sent.texts.at(-1), requestAlreadyRecordedText(UNTRACKED_TITLE))
    assert.equal(api.requests.keys.size, 1)
  })
})

it('an already tracked title is not recorded and points to the push or 补看已更新', async () => {
  const api = deps()
  await api.store.save(binding())
  const reply = await requestTrackUpdate(api, privateActor, TRACKED_ID)
  assert.equal(reply, ALREADY_TRACKED)
  assert.equal(reply.includes('补看已更新'), true)
  assert.equal(api.requests.keys.size, 0)
})

it('an unbound user who tries to request is asked to bind first', async () => {
  const api = deps()
  const reply = await requestTrackUpdate(api, privateActor, UNTRACKED_ID)
  assert.equal(reply, ASK_BIND)
  assert.equal(api.requests.keys.size, 0)
})

it('a later successful group push privately delivers that episode to requesters only', async () => {
  const requests = memoryRequests()
  await requests.record(USER_ID, UNTRACKED_ID)
  const ledger = memoryLedger()
  const sent: { chatId: number, text: string, options: ReturnType<typeof privateEpisodeSendOptions> }[] = []
  const bindings = new Map<number, StoredBangumiBinding>([
    [USER_ID, binding()],
    [OTHER_ID, binding({ telegramUserId: OTHER_ID, telegramChatId: OTHER_ID, bangumiUsername: 'other' })],
  ])
  const env: DeliverDeps = {
    now: NOW,
    async listBindings() {
      return [...bindings.values()].map(row => ({ ...row }))
    },
    async getBinding(telegramUserId) {
      const row = bindings.get(telegramUserId)
      return row ? { ...row } : null
    },
    bangumi: {
      async me() {
        return { id: 7, username: 'sai', nickname: 'Sai' }
      },
      async collections(_token, username) {
        if (username === 'sai')
          return []
        return []
      },
    },
    tracked: async () => [
      { id: TRACKED_ID, name_cn: '学生会也有洞！' },
      { id: UNTRACKED_ID, name_cn: UNTRACKED_TITLE },
    ],
    ledger,
    requests,
    async sendPrivate(chatId, text, options) {
      sent.push({ chatId, text, options })
    },
  }

  await notifyBoundUsersOfPushes([laterPush()], env)
  assert.deepEqual(sent, [privatePush()])

  sent.length = 0
  await notifyBoundUsersOfPushes([laterPush()], env)
  assert.deepEqual(sent, [])
})
