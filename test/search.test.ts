import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it } from 'node:test'
import { Bot, session } from 'grammy'
import {
  SEARCH_LIMIT,
  chineseSynopsis,
  formatSubjectCard,
  hitsFromSearch,
  subjectFromInfo,
  trackStatusFromRow,
} from '../src/modules/search/card.ts'
import {
  ASK_SEARCH,
  SEARCH_CANCELLED,
  SEARCH_EMPTY,
  SEARCH_FAILED,
  SEARCH_NONE,
  SEARCH_PICK,
  SEARCH_PRIVATE_ONLY,
  SEARCH_TOKEN,
  registerSearchCommands,
} from '../src/modules/search/commands.ts'
import type { SearchDeps } from '../src/modules/search/commands.ts'
import { ASK_FEEDBACK, FEEDBACK_RECEIVED, registerFeedbackCommands } from '../src/modules/feedback/commands.ts'
import { ASK_TOKEN, MENU_BIND, MENU_SEARCH } from '../src/modules/subscribe/private-chat.ts'
import { registerSubscribeCommands } from '../src/modules/subscribe/commands.ts'
import type { BindingStore, SubscribeDeps } from '../src/modules/subscribe/service.ts'
import type { StoredBangumiBinding } from '../src/modules/subscribe/binding.ts'
import { STATUS } from '../src/types/index.ts'
import type { SessionData } from '../src/types/index.ts'

const USER_ID = 42
const CHAT_ID = 42
const TOKEN = 'test-bangumi-token-value-123456'
const SUBJECT_ID = 554779
const TITLE = '学生会也有洞！'
const SUMMARY = [
  '文学少年水之江梅理科成绩极差，面临留级危机，被迫加入学生会挽救学分。',
  '',
  '[简介原文]',
  'ここは町はずれにある進学校、私立藤成学園。',
].join('\n')

const SEARCH_ROWS = {
  data: [
    { id: 502809, type: 2, nsfw: false, date: '2024-07-10', name: 'CM', name_cn: '学生会也有洞！动画CM' },
    { id: SUBJECT_ID, type: 2, nsfw: false, date: '2026-10-03', name: '生徒会にも穴はある！', name_cn: TITLE },
    { id: 2567, type: 2, nsfw: false, date: '2009-10-02', name: '生徒会の一存', name_cn: '学生会的一己之见' },
    { id: 1, type: 1, nsfw: false, date: '2000-01-01', name: 'book', name_cn: '书' },
    { id: 2, type: 2, nsfw: true, date: '2000-01-01', name: 'nsfw', name_cn: '成人向' },
  ],
}

const SUBJECT = {
  id: SUBJECT_ID,
  type: 2,
  nsfw: false,
  name: '生徒会にも穴はある！',
  name_cn: TITLE,
  date: '2026-10-03',
  summary: SUMMARY,
  rating: { score: 7.8 },
}

interface Sent {
  text: string
  markup?: {
    inline_keyboard?: { text?: string, callback_data?: string }[][]
  }
  parse_mode?: string
}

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

function subscribeDeps(store = memoryStore()): SubscribeDeps {
  return {
    store,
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

function searchDeps(overrides: Partial<SearchDeps> = {}): SearchDeps & { keywords: string[] } {
  const keywords: string[] = []
  return {
    keywords,
    async search(keyword) {
      keywords.push(keyword)
      if (overrides.search)
        return overrides.search(keyword)
      if (keyword === TITLE)
        return SEARCH_ROWS
      return { data: [] }
    },
    async subject(id) {
      if (overrides.subject)
        return overrides.subject(id)
      if (id === SUBJECT_ID)
        return SUBJECT
      return null
    },
    async track(id) {
      if (overrides.track)
        return overrides.track(id)
      return 'untracked'
    },
    async bound(telegramUserId) {
      if (overrides.bound)
        return overrides.bound(telegramUserId)
      return false
    },
  }
}

function createBot(deps: SearchDeps, extra?: { subscribe?: SubscribeDeps, feedbackDir?: string }) {
  const sent: Sent[] = []
  const bot = new Bot('123:abc', { botInfo: { id: 99, is_bot: true, first_name: 't', username: 't' } })
  bot.api.config.use(async (_prev, method, payload) => {
    if (method === 'sendMessage' && payload.text) {
      sent.push({
        text: String(payload.text),
        markup: payload.reply_markup as Sent['markup'],
        parse_mode: payload.parse_mode,
      })
    }
    return {
      ok: true,
      result: method === 'deleteMessage' || method === 'answerCallbackQuery'
        ? true
        : { message_id: 10, chat: { id: payload.chat_id ?? CHAT_ID, type: payload.chat_id === -1001 ? 'supergroup' : 'private' }, date: 0, text: payload.text || '' },
    }
  })
  bot.use(session({
    initial: (): SessionData => ({
      activeAnimeCount: 0,
      animes: [],
      message: '',
      awaitingBangumiToken: false,
      awaitingFeedback: false,
      awaitingSearch: false,
    }),
  }))
  registerSearchCommands(bot as any, deps)
  registerSubscribeCommands(bot as any, extra?.subscribe ?? subscribeDeps())
  if (extra?.feedbackDir)
    registerFeedbackCommands(bot as any, { dir: extra.feedbackDir })
  bot.catch((err) => {
    throw err.error
  })
  return { bot, sent }
}

async function send(
  bot: Bot,
  updateId: number,
  text: string,
  chat: { id: number, type: 'private' | 'supergroup' } = { id: CHAT_ID, type: 'private' },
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

async function tap(bot: Bot, updateId: number, data: string) {
  await bot.handleUpdate({
    update_id: updateId,
    callback_query: {
      id: String(updateId),
      chat_instance: 'x',
      from: { id: USER_ID, is_bot: false, first_name: 'F' },
      data,
      message: {
        message_id: 10,
        date: 0,
        chat: { id: CHAT_ID, type: 'private' },
        text: SEARCH_PICK,
      },
    },
  })
}

it('search keeps anime hits, drops books and NSFW, and caps at five', () => {
  const hits = hitsFromSearch({
    data: [
      ...SEARCH_ROWS.data,
      { id: 11, type: 2, nsfw: false, date: '2020-01-01', name: 'a', name_cn: '甲' },
      { id: 12, type: 2, nsfw: false, date: '2020-01-01', name: 'b', name_cn: '乙' },
      { id: 13, type: 2, nsfw: false, date: '2020-01-01', name: 'c', name_cn: '丙' },
    ],
  })
  assert.equal(hits.length, SEARCH_LIMIT)
  assert.deepEqual(hits.map(hit => hit.id), [502809, SUBJECT_ID, 2567, 11, 12])
  assert.equal(hits.some(hit => hit.title === '书' || hit.title === '成人向'), false)
})

it('a Chinese synopsis drops the original-language block after [简介原文]', () => {
  assert.equal(chineseSynopsis(SUMMARY).includes('文学少年'), true)
  assert.equal(chineseSynopsis(SUMMARY).includes('[简介原文]'), false)
  assert.equal(chineseSynopsis(SUMMARY).includes('進学校'), false)
})

it('an unbound user can search 学生会也有洞！ and open subject 554779', async () => {
  const deps = searchDeps()
  const { bot, sent } = createBot(deps)
  await send(bot, 1, `/search ${TITLE}`)
  assert.equal(sent[0].text, SEARCH_PICK)
  const keyboard = sent[0].markup?.inline_keyboard ?? []
  assert.equal(keyboard[0]?.length > 0, true)
  assert.equal(keyboard.some(row => row.length === 0), false)
  const labels = keyboard.flat().map(button => button.text)
  assert.equal(labels.some(label => label?.includes(TITLE) && label.includes('2026')), true)
  const callback = sent[0].markup?.inline_keyboard?.flat().find(button => button.text?.includes(`${TITLE} (`))?.callback_data
  assert.equal(callback, `search-sub:${SUBJECT_ID}`)
  await tap(bot, 2, callback!)
  const card = sent.at(-1)!
  assert.equal(card.parse_mode, 'HTML')
  assert.equal(card.text.includes(TITLE), true)
  assert.equal(card.text.includes('文学少年'), true)
  assert.equal(card.text.includes('[简介原文]'), false)
  assert.equal(card.text.includes('進学校'), false)
  assert.equal(card.text.includes('https://bgm.tv/subject/554779'), true)
  assert.equal(card.text.includes('2026-10-03'), true)
  assert.equal(card.text.includes('7.8'), true)
  assert.equal(card.text.includes('群里目前没有追更这部动画。'), true)
  assert.deepEqual(deps.keywords, [TITLE])
})

it('the menu button asks for a name, the next message searches, and /exit cancels', async () => {
  const deps = searchDeps()
  const { bot, sent } = createBot(deps)
  await send(bot, 1, MENU_SEARCH)
  assert.equal(sent.at(-1)?.text, ASK_SEARCH)
  await send(bot, 2, TITLE)
  assert.equal(sent.at(-1)?.text, SEARCH_PICK)
  await send(bot, 3, MENU_SEARCH)
  await send(bot, 4, '/exit')
  assert.equal(sent.at(-1)?.text, SEARCH_CANCELLED)
  await send(bot, 5, TITLE)
  assert.equal(sent.at(-1)?.text, SEARCH_CANCELLED)
  assert.deepEqual(deps.keywords, [TITLE])
})

it('ordinary private text is not treated as a search', async () => {
  const deps = searchDeps()
  const { bot, sent } = createBot(deps)
  await send(bot, 1, TITLE)
  assert.equal(sent.length, 0)
  assert.deepEqual(deps.keywords, [])
})

it('group /search only points the user to private chat', async () => {
  const deps = searchDeps()
  const { bot, sent } = createBot(deps)
  await send(bot, 1, `/search ${TITLE}`, { id: -1001, type: 'supergroup' })
  assert.equal(sent.at(-1)?.text, SEARCH_PRIVATE_ONLY)
  assert.deepEqual(deps.keywords, [])
})

it('empty input, no results, API errors, and token-like input stay off the search API', async () => {
  const deps = searchDeps({
    async search(keyword) {
      if (keyword === 'boom')
        throw new Error('network')
      return { data: [] }
    },
  })
  const { bot, sent } = createBot(deps)
  await send(bot, 1, MENU_SEARCH)
  await send(bot, 2, '   ')
  assert.equal(sent.at(-1)?.text, SEARCH_EMPTY)
  await send(bot, 3, '/search 没有这部')
  assert.equal(sent.at(-1)?.text, SEARCH_NONE)
  await send(bot, 4, '/search boom')
  assert.equal(sent.at(-1)?.text, SEARCH_FAILED)
  await send(bot, 5, `/search ${TOKEN}`)
  assert.equal(sent.at(-1)?.text, SEARCH_TOKEN)
  assert.equal(deps.keywords.includes(TOKEN), false)
  assert.equal(sent.some(item => item.text.includes(TOKEN)), false)
})

it('tracked, untracked, and archived titles show the matching status', async () => {
  const unbound = searchDeps({ track: async () => 'tracked', bound: async () => false })
  const unboundBot = createBot(unbound)
  await tap(unboundBot.bot, 1, `search-sub:${SUBJECT_ID}`)
  assert.equal(unboundBot.sent.at(-1)?.text.includes('群里正在追更'), true)
  assert.equal(unboundBot.sent.at(-1)?.text.includes('/bind'), true)

  const bound = searchDeps({ track: async () => 'tracked', bound: async () => true })
  const boundBot = createBot(bound)
  await tap(boundBot.bot, 1, `search-sub:${SUBJECT_ID}`)
  assert.equal(boundBot.sent.at(-1)?.text.includes('想看或在看'), true)
  assert.equal(boundBot.sent.at(-1)?.text.includes('/bind'), false)

  const untracked = searchDeps({ track: async () => 'untracked' })
  const untrackedBot = createBot(untracked)
  await tap(untrackedBot.bot, 1, `search-sub:${SUBJECT_ID}`)
  assert.equal(untrackedBot.sent.at(-1)?.text.includes('群里目前没有追更这部动画。'), true)

  const archived = searchDeps({ track: async () => 'archived' })
  const archivedBot = createBot(archived)
  await tap(archivedBot.bot, 1, `search-sub:${SUBJECT_ID}`)
  assert.equal(archivedBot.sent.at(-1)?.text.includes('已归档'), true)

  assert.equal(trackStatusFromRow(null), 'untracked')
  assert.equal(trackStatusFromRow({ status: STATUS.AIRED }), 'tracked')
  assert.equal(trackStatusFromRow({ status: STATUS.COMPLETED }), 'tracked')
  assert.equal(trackStatusFromRow({ status: STATUS.ARCHIVED }), 'archived')
})

it('missing summaries and HTML special characters stay readable and escaped', async () => {
  const missing = subjectFromInfo({ ...SUBJECT, summary: '' })
  assert.equal(formatSubjectCard(missing!, 'untracked', false).includes('暂无简介。'), true)

  const unsafe = subjectFromInfo({
    ...SUBJECT,
    name_cn: 'A <B> & "C"',
    summary: '看 <script>alert(1)</script> & 更多',
  })
  const html = formatSubjectCard(unsafe!, 'untracked', false)
  assert.equal(html.includes('A &lt;B&gt; &amp; &quot;C&quot;'), true)
  assert.equal(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), true)
  assert.equal(html.includes('<script>'), false)

  const long = subjectFromInfo({ ...SUBJECT, summary: `${'字'.repeat(5000)} & more` })
  const truncated = formatSubjectCard(long!, 'untracked', false)
  assert.equal(truncated.length <= 4096, true)
  assert.equal(truncated.includes('…'), true)
  assert.equal(/&[^;]*$/.test(truncated), false)
})

it('leaving search restores bind and feedback', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'afanime-search-feedback-'))
  const deps = searchDeps()
  const store = memoryStore()
  const { bot, sent } = createBot(deps, { subscribe: subscribeDeps(store), feedbackDir: dir })

  await send(bot, 1, MENU_SEARCH)
  await send(bot, 2, MENU_BIND)
  assert.equal(sent.at(-1)?.text, ASK_TOKEN)
  await send(bot, 3, TOKEN)
  assert.equal((await store.get(USER_ID))?.accessToken, TOKEN)

  await send(bot, 4, MENU_SEARCH)
  await send(bot, 5, '/feedback')
  assert.equal(sent.at(-1)?.text, ASK_FEEDBACK)
  await send(bot, 6, '搜索之后的反馈')
  assert.equal(sent.at(-1)?.text, FEEDBACK_RECEIVED)
  const names = await readdir(dir)
  const body = await readFile(join(dir, names[0]), 'utf8')
  assert.equal(body.includes('搜索之后的反馈'), true)
  assert.equal(body.includes(TOKEN), false)

  await send(bot, 7, '/bind')
  await send(bot, 8, MENU_SEARCH)
  assert.equal(sent.at(-1)?.text, ASK_SEARCH)
  await send(bot, 9, TITLE)
  assert.equal(sent.at(-1)?.text, SEARCH_PICK)
})
