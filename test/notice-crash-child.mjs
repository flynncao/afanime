import { register } from 'node:module'

process.env.BOT_TOKEN ??= '123:abcfedghijklmn'
process.env.GROUP_CHAT_ID ??= '-1003145216234'
process.env.MONGO_DB_URL ??= 'mongodb://localhost:27017/afanime'
process.env.REAL_SEARCH_URI ??= 'https://search.acgn.es'

register('./resolve-ts.mjs', import.meta.url)
register('./swc-load.mjs', import.meta.url)

const { default: store } = await import('../src/databases/store.ts')
const { default: BotLogger } = await import('../src/bot/logger.ts')
const { handleAnimeResolve } = await import('../src/modules/anime/event.ts')
const { updateEachAnime } = await import('../src/modules/crons/update-loop.ts')
const { AnimeModel } = await import('../src/models/Anime.ts')

AnimeModel.findOne = async () => ({
  id: 501963,
  name_cn: '无职转生 第三季 ～到了异世界就拿出真本事～',
})

store.bot = {
  api: {
    sendMessage: () => Promise.reject(new Error('telegram 400 admin notice')),
  },
}

BotLogger.sendServerMessageAsync('❗动画 1（坏档）推送失败：UAEI#error#1')

await handleAnimeResolve('UAEI#error#622206')

store.pushCenter.list = [{
  link: 'https://t.me/AnimeNep/5',
  pushEpisodeNum: 5,
  bangumiID: 1005,
}]
store.pushCenter.pending = {
  episodes: [{ id: 1005, name: '第5话', name_cn: '', videoLink: '', pushed: false }],
  maxInNEP: 5,
  eps: 5,
  totalEpisodes: 5,
}
store.pushCenter.threadID = 9
store.bot.api.sendMessage = (_chat, text) => {
  if (String(text).includes('原视频'))
    return Promise.reject(new Error('telegram 400 episode send'))
  return Promise.reject(new Error('telegram 400 admin notice'))
}
await handleAnimeResolve('UAEI#update-available#501963')

await updateEachAnime(
  [{ id: 1, name_cn: '坏档' }],
  async () => {
    throw new Error('UAEI#error#1')
  },
  (anime, error) => {
    const errMsg = `❗动画 ${anime.id}（${anime.name_cn}）推送失败：${error}`
    BotLogger.sendServerMessageAsync(errMsg)
  },
)

await new Promise(resolve => setTimeout(resolve, 300))
console.log('notice child still running')
