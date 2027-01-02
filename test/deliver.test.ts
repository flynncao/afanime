import assert from 'node:assert/strict'
import { register } from 'node:module'
import { it } from 'node:test'
import { BangumiAuthError } from '../src/modules/subscribe/bangumi.ts'
import {
  beginDailyPushRun,
  notifyBoundUsersOfPushes,
  recordSuccessfulGroupPush,
  resetDailyPushRun,
  takeDailyPushRun,
} from '../src/modules/subscribe/deliver.ts'
import type { DeliverDeps, DeliveryLedger, SuccessfulGroupPush } from '../src/modules/subscribe/deliver.ts'
import type { StoredBangumiBinding } from '../src/modules/subscribe/binding.ts'
import { episodePushText, privateEpisodePushText, privateEpisodeSendOptions } from '../src/modules/anime/push-text.ts'
import { loadAndPlan } from '../src/modules/anime/discover.ts'
import { STATUS } from '../src/types/index.ts'

const NOW = new Date('2026-12-19T03:00:00Z')
const TOKEN = 'test-bangumi-token-value-123456'
const SUBSCRIBER_ID = 42
const OTHER_ID = 43
const SUBJECT_ID = 554779

process.env.BOT_TOKEN ??= '123:abcfedghijklmn'
process.env.GROUP_CHAT_ID ??= '-1003145216234'
process.env.MONGO_DB_URL ??= 'mongodb://localhost:27017/afanime'
process.env.REAL_SEARCH_URI ??= 'https://search.acgn.es'

register('./swc-load.mjs', import.meta.url)

const { handleAnimeResolve } = await import('../src/modules/anime/event.ts')
const { default: store } = await import('../src/databases/store.ts')
const { AnimeModel } = await import('../src/models/Anime.ts')

function binding(over: Partial<StoredBangumiBinding> = {}): StoredBangumiBinding {
  return {
    telegramUserId: SUBSCRIBER_ID,
    telegramChatId: SUBSCRIBER_ID,
    bangumiUserId: 7,
    bangumiUsername: 'sai',
    accessToken: TOKEN,
    boundAt: NOW,
    ...over,
  }
}

function memoryBindings(rows: StoredBangumiBinding[]) {
  const map = new Map(rows.map(row => [row.telegramUserId, { ...row }]))
  return {
    map,
    async list() {
      return [...map.values()].map(row => ({ ...row }))
    },
    async get(telegramUserId: number) {
      const row = map.get(telegramUserId)
      return row ? { ...row } : null
    },
    unbind(telegramUserId: number) {
      map.delete(telegramUserId)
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

const TITLE = '学生会也有洞！'

function privatePush(episodeNum: number, episodeId: number, link: string, title = TITLE) {
  return {
    chatId: SUBSCRIBER_ID,
    text: privateEpisodePushText(title, episodeNum, link, episodeId, SUBJECT_ID),
    options: privateEpisodeSendOptions(link, episodeId, episodeNum),
  }
}

function pushes(): SuccessfulGroupPush[] {
  return [
    {
      subjectId: SUBJECT_ID,
      episodeId: 9001,
      pushEpisodeNum: 5,
      link: 'https://t.me/AnimeNep/5',
      text: episodePushText('https://t.me/AnimeNep/5', 9001),
    },
    {
      subjectId: SUBJECT_ID,
      episodeId: 9002,
      pushEpisodeNum: 6,
      link: 'https://t.me/AnimeNep/6',
      text: episodePushText('https://t.me/AnimeNep/6', 9002),
    },
  ]
}

function collectionsFor(username: string) {
  if (username === 'sai') {
    return [
      { id: SUBJECT_ID, name: 'Seitokai', name_cn: '学生会也有洞！', date: '2026-10-03', collectionType: 3 },
    ]
  }
  return [
    { id: 600001, name: 'Wish Show', name_cn: '想看新番', date: '2026-11-01', collectionType: 1 },
  ]
}

function deps(over: Partial<DeliverDeps> & {
  bindings?: ReturnType<typeof memoryBindings>
  sent?: { chatId: number, text: string, options: ReturnType<typeof privateEpisodeSendOptions> }[]
} = {}): DeliverDeps & {
  bindings: ReturnType<typeof memoryBindings>
  sent: { chatId: number, text: string, options: ReturnType<typeof privateEpisodeSendOptions> }[]
  ledger: DeliveryLedger & { keys: Set<string> }
} {
  const bindings = over.bindings ?? memoryBindings([binding()])
  const sent = over.sent ?? []
  const ledger = (over.ledger as DeliveryLedger & { keys: Set<string> }) ?? memoryLedger()
  return {
    now: over.now ?? NOW,
    listBindings: over.listBindings ?? (() => bindings.list()),
    getBinding: over.getBinding ?? (id => bindings.get(id)),
    bangumi: over.bangumi ?? {
      async me() {
        return { id: 7, username: 'sai', nickname: 'Sai' }
      },
      async collections(token, username) {
        if (token !== TOKEN)
          throw new BangumiAuthError()
        return collectionsFor(username)
      },
    },
    tracked: over.tracked ?? (async () => [{ id: SUBJECT_ID, name_cn: '学生会也有洞！' }]),
    ledger,
    sendPrivate: over.sendPrivate ?? (async (chatId, text, options) => {
      sent.push({ chatId, text, options })
    }),
    bindings,
    sent,
  }
}

it('a subscriber receives newly pushed episodes in contiguous order', async () => {
  const env = deps()
  await notifyBoundUsersOfPushes(pushes(), env)
  assert.deepEqual(env.sent, [
    privatePush(5, 9001, 'https://t.me/AnimeNep/5'),
    privatePush(6, 9002, 'https://t.me/AnimeNep/6'),
  ])
})

it('private episode title is a Bangumi HTML link and keeps the episode number', () => {
  const text = privateEpisodePushText('学生会也有洞！', 10, 'https://t.me/AnimeNep/139330', 9001, SUBJECT_ID)
  assert.equal(text, [
    `📺 <b><a href="https://bgm.tv/subject/${SUBJECT_ID}">学生会也有洞！</a> 第 10 集</b>`,
    '▶️ <a href="https://t.me/AnimeNep/139330">原视频</a>',
    '💬 <a href="https://bangumi.tv/ep/9001">评论区</a>',
  ].join('\n'))
  assert.equal(text.includes('第 10 集'), true)
  assert.equal(text.includes('原视频'), true)
  assert.equal(text.includes('评论区'), true)
})

it('private episode titles escape &, <, and >', () => {
  const text = privateEpisodePushText('A & B <洞>', 10, 'https://t.me/AnimeNep/139330', 9001, SUBJECT_ID)
  assert.equal(text.includes(`<a href="https://bgm.tv/subject/${SUBJECT_ID}">A &amp; B &lt;洞&gt;</a>`), true)
  assert.equal(text.includes('A & B <洞>'), false)
  assert.equal(text.includes('第 10 集'), true)
})

it('an empty private episode title does not produce a broken Bangumi link', () => {
  const text = privateEpisodePushText('   ', 10, 'https://t.me/AnimeNep/139330', 9001, SUBJECT_ID)
  assert.equal(text, [
    '📺 <b>第 10 集</b>',
    '▶️ <a href="https://t.me/AnimeNep/139330">原视频</a>',
    '💬 <a href="https://bangumi.tv/ep/9001">评论区</a>',
  ].join('\n'))
  assert.equal(text.includes('<a href="https://bgm.tv/subject/'), false)
  assert.equal(text.includes('></a>'), false)
})

it('private delivery uses the HTML title format and a video preview above the text', async () => {
  const env = deps({
    tracked: async () => [{ id: SUBJECT_ID, name_cn: 'A & B <洞> "测"' }],
  })
  await notifyBoundUsersOfPushes([{
    subjectId: SUBJECT_ID,
    episodeId: 9001,
    pushEpisodeNum: 10,
    link: 'https://t.me/AnimeNep/139330?x=1&y=2',
    text: episodePushText('https://t.me/AnimeNep/139330?x=1&y=2', 9001),
  }], env)
  assert.equal(env.sent.length, 1)
  assert.equal(env.sent[0].text, [
    `📺 <b><a href="https://bgm.tv/subject/${SUBJECT_ID}">A &amp; B &lt;洞&gt; &quot;测&quot;</a> 第 10 集</b>`,
    '▶️ <a href="https://t.me/AnimeNep/139330?x=1&amp;y=2">原视频</a>',
    '💬 <a href="https://bangumi.tv/ep/9001">评论区</a>',
  ].join('\n'))
  assert.deepEqual(env.sent[0].options.parse_mode, 'HTML')
  assert.deepEqual(env.sent[0].options.link_preview_options, {
    url: 'https://t.me/AnimeNep/139330?x=1&y=2',
    show_above_text: true,
  })
  assert.equal(env.sent[0].options.reply_markup.inline_keyboard[0][0].text, '✅ 标记第 10 集看过')
  assert.equal(env.sent[0].options.reply_markup.inline_keyboard[0][0].callback_data, 'ep-watched:9001')
  assert.equal(episodePushText('https://t.me/AnimeNep/139330', 9001), '原视频：https://t.me/AnimeNep/139330\n评论区：https://bangumi.tv/ep/9001')
})

it('private delivery with an empty title keeps the episode number and skips an empty link', async () => {
  const env = deps({
    tracked: async () => [{ id: SUBJECT_ID, name_cn: '' }],
  })
  await notifyBoundUsersOfPushes([{
    subjectId: SUBJECT_ID,
    episodeId: 9001,
    pushEpisodeNum: 10,
    link: 'https://t.me/AnimeNep/139330',
    text: episodePushText('https://t.me/AnimeNep/139330', 9001),
  }], env)
  assert.equal(env.sent.length, 1)
  assert.equal(env.sent[0].text.startsWith('📺 <b>第 10 集</b>'), true)
  assert.equal(env.sent[0].text.includes('<a href="https://bgm.tv/subject/'), false)
  assert.equal(env.sent[0].options.link_preview_options.show_above_text, true)
})

it('a non-subscriber receives nothing', async () => {
  const env = deps({
    bindings: memoryBindings([
      binding({ telegramUserId: OTHER_ID, telegramChatId: OTHER_ID, bangumiUsername: 'other' }),
    ]),
  })
  await notifyBoundUsersOfPushes(pushes(), env)
  assert.deepEqual(env.sent, [])
})

it('after unbind, later personal delivery sends nothing', async () => {
  const env = deps()
  await notifyBoundUsersOfPushes(pushes(), env)
  assert.equal(env.sent.length, 2)
  env.bindings.unbind(SUBSCRIBER_ID)
  env.sent.length = 0
  await notifyBoundUsersOfPushes([
    {
      subjectId: SUBJECT_ID,
      episodeId: 9003,
      pushEpisodeNum: 7,
      link: 'https://t.me/AnimeNep/7',
      text: episodePushText('https://t.me/AnimeNep/7', 9003),
    },
  ], env)
  assert.deepEqual(env.sent, [])
})

it('a previously delivered episode is not sent again', async () => {
  const env = deps()
  await notifyBoundUsersOfPushes(pushes(), env)
  env.sent.length = 0
  await notifyBoundUsersOfPushes(pushes(), env)
  assert.deepEqual(env.sent, [])
})

it('an untracked current-season title is not delivered', async () => {
  const env = deps({
    tracked: async () => [],
  })
  await notifyBoundUsersOfPushes(pushes(), env)
  assert.deepEqual(env.sent, [])
})

const WINTER = new Date('2026-12-31T16:00:00Z')
const AUTUMN_ID = 554779
const SUMMER_ID = 600002
const WINTER_ID = 700001

function winterPush(subjectId: number, episodeId: number, episodeNum: number, link: string): SuccessfulGroupPush {
  return {
    subjectId,
    episodeId,
    pushEpisodeNum: episodeNum,
    link,
    text: episodePushText(link, episodeId),
  }
}

function winterCollections(username: string) {
  if (username !== 'sai') {
    return [
      { id: 600001, name: 'Wish Show', name_cn: '想看新番', date: '2027-01-08', collectionType: 1 },
    ]
  }
  return [
    { id: AUTUMN_ID, name: 'Seitokai', name_cn: '学生会也有洞！', date: '2026-10-03', collectionType: 3 },
    { id: SUMMER_ID, name: 'Old Show', name_cn: '上季动画', date: '2026-07-01', collectionType: 3 },
    { id: WINTER_ID, name: 'Winter Show', name_cn: '冬季新番', date: '2027-01-05', collectionType: 3 },
  ]
}

function winterDeps(over: Partial<DeliverDeps> & {
  bindings?: ReturnType<typeof memoryBindings>
  sent?: { chatId: number, text: string, options: ReturnType<typeof privateEpisodeSendOptions> }[]
} = {}) {
  return deps({
    now: WINTER,
    bangumi: {
      async me() {
        return { id: 7, username: 'sai', nickname: 'Sai' }
      },
      async collections(token, username) {
        if (token !== TOKEN)
          throw new BangumiAuthError()
        return winterCollections(username)
      },
    },
    tracked: async () => [
      { id: AUTUMN_ID, name_cn: '学生会也有洞！', status: STATUS.AIRED },
      { id: SUMMER_ID, name_cn: '上季动画', status: STATUS.AIRED },
      { id: WINTER_ID, name_cn: '冬季新番', status: STATUS.AIRED },
    ],
    ...over,
  })
}

it('on 2027-01-01 a subscribed previous-season title is delivered privately once', async () => {
  const env = winterDeps()
  const push = winterPush(AUTUMN_ID, 9101, 12, 'https://t.me/AnimeNep/12')
  await notifyBoundUsersOfPushes([push], env)
  assert.deepEqual(env.sent, [
    {
      chatId: SUBSCRIBER_ID,
      text: privateEpisodePushText('学生会也有洞！', 12, 'https://t.me/AnimeNep/12', 9101, AUTUMN_ID),
      options: privateEpisodeSendOptions('https://t.me/AnimeNep/12', 9101, 12),
    },
  ])
  env.sent.length = 0
  await notifyBoundUsersOfPushes([push], env)
  assert.deepEqual(env.sent, [])
})

it('on 2027-01-01 the final previous-season episode is delivered after that push completed the title', async () => {
  const env = winterDeps({
    tracked: async () => [
      { id: AUTUMN_ID, name_cn: '学生会也有洞！', status: STATUS.COMPLETED },
    ],
  })
  await notifyBoundUsersOfPushes([
    winterPush(AUTUMN_ID, 9102, 13, 'https://t.me/AnimeNep/13'),
  ], env)
  assert.equal(env.sent.length, 1)
  assert.equal(env.sent[0].text.includes('第 13 集'), true)
})

it('on 2027-01-01 current-season delivery still sends tracked winter titles', async () => {
  const env = winterDeps()
  await notifyBoundUsersOfPushes([
    winterPush(WINTER_ID, 9201, 1, 'https://t.me/AnimeNep/w1'),
  ], env)
  assert.deepEqual(env.sent, [
    {
      chatId: SUBSCRIBER_ID,
      text: privateEpisodePushText('冬季新番', 1, 'https://t.me/AnimeNep/w1', 9201, WINTER_ID),
      options: privateEpisodeSendOptions('https://t.me/AnimeNep/w1', 9201, 1),
    },
  ])
})

it('on 2027-01-01 a summer title, an archived title, a non-subscriber, and a delivered episode send nothing new', async () => {
  const summer = winterDeps()
  await notifyBoundUsersOfPushes([
    winterPush(SUMMER_ID, 9301, 12, 'https://t.me/AnimeNep/s12'),
  ], summer)
  assert.deepEqual(summer.sent, [])

  const archived = winterDeps({
    tracked: async () => [
      { id: AUTUMN_ID, name_cn: '学生会也有洞！', status: STATUS.ARCHIVED },
    ],
  })
  await notifyBoundUsersOfPushes([
    winterPush(AUTUMN_ID, 9101, 12, 'https://t.me/AnimeNep/12'),
  ], archived)
  assert.deepEqual(archived.sent, [])

  const other = winterDeps({
    bindings: memoryBindings([
      binding({ telegramUserId: OTHER_ID, telegramChatId: OTHER_ID, bangumiUsername: 'other' }),
    ]),
  })
  await notifyBoundUsersOfPushes([
    winterPush(AUTUMN_ID, 9101, 12, 'https://t.me/AnimeNep/12'),
  ], other)
  assert.deepEqual(other.sent, [])

  const delivered = winterDeps()
  const push = winterPush(AUTUMN_ID, 9101, 12, 'https://t.me/AnimeNep/12')
  await notifyBoundUsersOfPushes([push], delivered)
  delivered.sent.length = 0
  await notifyBoundUsersOfPushes([push], delivered)
  assert.deepEqual(delivered.sent, [])
})

function episode(id: number, sort: number, pushed = false) {
  return { id, name: `第${sort}话`, name_cn: '', videoLink: '', pushed }
}

function animeRow() {
  const episodes = Array.from({ length: 14 }, (_, index) => episode(1000 + index + 1, index + 1, index < 4))
  return {
    id: SUBJECT_ID,
    name_cn: '学生会也有洞！',
    name_phantom: '',
    query: '学生会也有洞！',
    threadID: 9,
    current_episode: 4,
    last_episode: 4,
    total_episodes: 14,
    eps: 1,
    status: STATUS.AIRED,
    episodes,
    summary: '',
    name: '',
    platform: 'TV',
  }
}

async function pushTwoEpisodes(failOnEpisode?: number) {
  const row = animeRow()
  store.AT.getRelations().splice(0)
  store.pushCenter.list = []
  store.pushCenter.pending = null
  store.pushCenter.threadID = null
  store.AT.insertOne(row.id, row.threadID, row.name_cn)
  const groupTexts: string[] = []
  const groupMarkups: unknown[] = []
  store.bot = {
    api: {
      sendMessage: async (_chat: string, text: string, options?: { reply_markup?: unknown }) => {
        if (text.includes('原视频')) {
          const match = text.match(/AnimeNep\/(\d+)/)
          const episodeNum = match ? Number(match[1]) : 0
          if (failOnEpisode && episodeNum === failOnEpisode)
            throw new Error('telegram 400')
          groupTexts.push(text)
          groupMarkups.push(options?.reply_markup)
        }
        return { message_id: groupTexts.length }
      },
    },
  } as typeof store.bot
  const originalUpdate = AnimeModel.updateOne.bind(AnimeModel)
  const originalFindOne = AnimeModel.findOne.bind(AnimeModel)
  const updates: { episodes?: { groupMessageId?: number, pushed?: boolean }[] }[] = []
  AnimeModel.updateOne = (async (_query: unknown, update: { episodes?: { groupMessageId?: number, pushed?: boolean }[] }) => {
    updates.push(update)
    return { acknowledged: true }
  }) as typeof AnimeModel.updateOne
  AnimeModel.findOne = (async () => row) as typeof AnimeModel.findOne
  try {
    const action = await loadAndPlan(row.id, {
      read: async () => row as never,
      blacklist: [],
      search: async () => ({
        data: [
          {
            text: 'Comicat | 学生会也有洞！ - 05 [1080P]',
            link: 'https://t.me/AnimeNep/5',
            date: 1_780_000_000,
          },
          {
            text: 'Comicat | 学生会也有洞！ - 06 [1080P]',
            link: 'https://t.me/AnimeNep/6',
            date: 1_780_000_100,
          },
        ],
      }),
    }, {
      setPlan(plan) {
        store.pushCenter.list = plan.list
        store.pushCenter.threadID = plan.threadID
        store.pushCenter.pending = plan.pending
      },
      clearPlan() {
        store.pushCenter.list = []
        store.pushCenter.pending = null
      },
    })
    await handleAnimeResolve(action)
    return { groupTexts, groupMarkups, recorded: takeDailyPushRun(), updates }
  }
  finally {
    AnimeModel.updateOne = originalUpdate
    AnimeModel.findOne = originalFindOne
    resetDailyPushRun()
  }
}

it('the daily run records only episodes the group push sent successfully, in order', async () => {
  beginDailyPushRun()
  const { groupTexts, groupMarkups, recorded, updates } = await pushTwoEpisodes()
  assert.deepEqual(groupTexts, [
    episodePushText('https://t.me/AnimeNep/5', 1005),
    episodePushText('https://t.me/AnimeNep/6', 1006),
  ])
  assert.deepEqual(recorded.map(item => item.pushEpisodeNum), [5, 6])
  assert.deepEqual(recorded.map(item => item.text), groupTexts)
  assert.equal(updates[0]?.episodes?.[4]?.groupMessageId, 1)
  assert.equal(updates[0]?.episodes?.[4]?.pushed, true)
  assert.equal(updates[1]?.episodes?.[5]?.groupMessageId, 2)
  assert.equal(updates[1]?.episodes?.[5]?.pushed, true)
  const first = groupMarkups[0] as { inline_keyboard?: { text?: string, callback_data?: string }[][] }
  const second = groupMarkups[1] as { inline_keyboard?: { text?: string, callback_data?: string }[][] }
  assert.equal(first.inline_keyboard?.[0]?.[0]?.text, '✅ 标记第 5 集看过')
  assert.equal(first.inline_keyboard?.[0]?.[0]?.callback_data, 'ep-watched:1005')
  assert.equal(second.inline_keyboard?.[0]?.[0]?.text, '✅ 标记第 6 集看过')
  assert.equal(second.inline_keyboard?.[0]?.[0]?.callback_data, 'ep-watched:1006')
})

it('a failed group send is not eligible for personal delivery', async () => {
  beginDailyPushRun()
  const { groupTexts, recorded } = await pushTwoEpisodes(6)
  assert.deepEqual(groupTexts, [episodePushText('https://t.me/AnimeNep/5', 1005)])
  assert.deepEqual(recorded.map(item => item.pushEpisodeNum), [5])
  const env = deps()
  await notifyBoundUsersOfPushes(recorded, env)
  assert.deepEqual(env.sent, [
    privatePush(5, 1005, 'https://t.me/AnimeNep/5'),
  ])
})

it('a group push outside the daily run is not recorded for personal delivery', async () => {
  resetDailyPushRun()
  recordSuccessfulGroupPush(SUBJECT_ID, {
    link: 'https://t.me/AnimeNep/5',
    pushEpisodeNum: 5,
    bangumiID: 1005,
  })
  const { recorded } = await pushTwoEpisodes()
  assert.deepEqual(recorded, [])
})
