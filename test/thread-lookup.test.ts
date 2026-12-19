import assert from 'node:assert/strict'
import { register } from 'node:module'
import { it } from 'node:test'

process.env.BOT_TOKEN ??= '123:abcfedghijklmn'
process.env.GROUP_CHAT_ID ??= '-1003145216234'
process.env.MONGO_DB_URL ??= 'mongodb://localhost:27017/afanime'
process.env.REAL_SEARCH_URI ??= 'https://search.acgn.es'

register('./swc-load.mjs', import.meta.url)

const { readAnimeByThreadID } = await import('../src/models/Anime.ts')
const { AnimeModel } = await import('../src/models/Anime.ts')
const { default: store } = await import('../src/databases/store.ts')

it('/info and /meta find the anime by the threadID stored in the database', async () => {
  store.AT.getRelations().splice(0)
  store.AT.insertOne(501963, 9, '无职转生')
  const originalFindOne = AnimeModel.findOne.bind(AnimeModel)
  AnimeModel.findOne = (async (query: { threadID?: number, id?: number }) => {
    if (query.threadID === 99) {
      return {
        id: 501963,
        threadID: 99,
        name_cn: '无职转生 第三季 ～到了异世界就拿出真本事～',
        name: 'Mushoku Tensei III',
        images: { common: 'https://lain.bgm.tv/pic/cover/c/example.jpg' },
        total_episodes: 14,
        current_episode: 4,
      }
    }
    return null
  }) as typeof AnimeModel.findOne
  try {
    const found = await readAnimeByThreadID(99)
    assert.equal(found?.id, 501963)
    assert.equal(found?.threadID, 99)
    assert.equal(store.AT.getAnimeIDFromThreadID(99), -1)
    assert.equal(store.AT.getAnimeIDFromThreadID(9), 501963)
  }
  finally {
    AnimeModel.findOne = originalFindOne
  }
})
