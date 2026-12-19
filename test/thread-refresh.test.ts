import assert from 'node:assert/strict'
import { register } from 'node:module'
import { it } from 'node:test'
import { loadAndPlan } from '../src/modules/anime/discover.ts'
import { STATUS } from '../src/types/index.ts'

process.env.BOT_TOKEN ??= '123:abcfedghijklmn'
process.env.GROUP_CHAT_ID ??= '-1003145216234'
process.env.MONGO_DB_URL ??= 'mongodb://localhost:27017/afanime'
process.env.REAL_SEARCH_URI ??= 'https://search.acgn.es'

register('./swc-load.mjs', import.meta.url)

const { handleAnimeResolve } = await import('../src/modules/anime/event.ts')
const { default: store } = await import('../src/databases/store.ts')
const { AnimeModel } = await import('../src/models/Anime.ts')

function episode(id: number, sort: number, pushed = false) {
  return { id, name: `第${sort}话`, name_cn: '', videoLink: '', pushed }
}

function anime(over: Record<string, unknown> = {}) {
  const episodes = Array.from({ length: 14 }, (_, index) => episode(1000 + index + 1, index + 1, index < 4))
  return {
    id: 501963,
    name_cn: '无职转生 第三季 ～到了异世界就拿出真本事～',
    name_phantom: '',
    query: '无职转生',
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
    ...over,
  }
}

function resetPushState() {
  store.AT.getRelations().splice(0)
  store.pushCenter.list = []
  store.pushCenter.pending = null
  store.pushCenter.threadID = null
}

async function pushFromDatabase(row: ReturnType<typeof anime>, mappedThreadID: number, mappedTitle = row.name_cn) {
  resetPushState()
  store.AT.insertOne(row.id, mappedThreadID, mappedTitle)
  const sent: number[] = []
  const notices: string[] = []
  store.bot = {
    api: {
      sendMessage: async (_chat: string, text: string, other: { message_thread_id?: number } = {}) => {
        if (text.includes('原视频'))
          sent.push(other.message_thread_id ?? 0)
        return { message_id: sent.length }
      },
    },
  } as typeof store.bot
  const ctx = {
    reply: async (message: string) => {
      notices.push(message)
    },
  }
  const originalUpdate = AnimeModel.updateOne.bind(AnimeModel)
  const originalFindOne = AnimeModel.findOne.bind(AnimeModel)
  AnimeModel.updateOne = (async () => ({ acknowledged: true })) as typeof AnimeModel.updateOne
  AnimeModel.findOne = (async () => row) as typeof AnimeModel.findOne
  try {
    const action = await loadAndPlan(row.id, {
      read: async () => row as never,
      blacklist: [],
      search: async () => ({
        data: [{
          text: 'Comicat | 无职转生 第三季 ～到了异世界就拿出真本事～ - 05 [1080P]',
          link: 'https://t.me/AnimeNep/5',
          date: 1_780_000_000,
        }],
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
    assert.equal(action, `UAEI#update-available#${row.id}`)
    await handleAnimeResolve(action, ctx as never)
    return { sent, notices }
  }
  finally {
    AnimeModel.updateOne = originalUpdate
    AnimeModel.findOne = originalFindOne
  }
}

it('a threadID changed in the database is used on the next push', async () => {
  const { sent } = await pushFromDatabase(anime({ threadID: 99 }), 9)
  assert.deepEqual(sent, [99])
})

it('an unchanged threadID still receives the next push', async () => {
  const { sent } = await pushFromDatabase(anime({ threadID: 9 }), 9)
  assert.deepEqual(sent, [9])
})

it('the push notice uses the title stored in the database', async () => {
  const row = anime({ threadID: 99, name_cn: '无职转生 第三季 ～到了异世界就拿出真本事～' })
  const { notices } = await pushFromDatabase(row, 9, '旧标题')
  assert.deepEqual(notices, ['「无职转生 第三季 ～到了异世界就拿出真本事～」推送中！'])
})
