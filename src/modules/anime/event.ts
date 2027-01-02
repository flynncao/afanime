import { progressAfterSend } from './progress.js'
import { episodePushText, groupEpisodeSendOptions } from './push-text.js'
import { sendPushList } from './send-plan.js'
import { recordSuccessfulGroupPush } from '#root/modules/subscribe/deliver.js'
import BotLogger from '#root/bot/logger.js'
import type { AnimeContext } from '#root/types/index.js'
import Logger from '#root/utils/logger.js'
import store from '#root/databases/store.js'
import { readSingleAnime, updateSingleAnimeQuick } from '#root/models/Anime.js'

export const AcronymMap = {
  UAEI: 'fetchAndUpdateAnimeEpisodesInfo',
}

async function messenger(msg: string, otherConfig: { message_thread_id?: number, parse_mode?: string } = {}): Promise<any> {
  return BotLogger.sendServerMessageAsync(msg, otherConfig, true)
}

async function titleFromDatabase(animeID: number): Promise<string> {
  const anime = await readSingleAnime(animeID)
  return anime?.name_cn || ''
}

const handlers: {
  [key: string]: {
    [key: string]: (animeID: number, ctx?: AnimeContext) => any
  }
} = {
  UAEI: {
    'no-need-update': async (animeID: number, ctx?: AnimeContext) => {
      const msg = `「${await titleFromDatabase(animeID)}」无需更新！`
      if (ctx) {
        await ctx.reply(msg)
      }
      return Promise.resolve(false)
    },
    'error': async (animeID: number, ctx?: AnimeContext) => {
      const msg = `❗动画 ${animeID} 拉取失败`
      Logger.logError(msg)
      if (ctx)
        await ctx.reply(msg)
      else
        BotLogger.sendServerMessageAsync(msg)
      return false
    },
    'update-available': async (animeID: number, ctx?: AnimeContext) => {
      const list = store.pushCenter.list
      const pending = store.pushCenter.pending
      const animeTitle = await titleFromDatabase(animeID)
      const threadID = store.pushCenter.threadID
      if (!pending || list.length === 0) {
        const msg = `「${animeTitle}」无需更新！`
        if (ctx)
          await ctx.reply(msg)
        return false
      }
      const msg = `「${animeTitle}」推送中！`
      if (ctx)
        await ctx.reply(msg)
      let groupMessageId: number | undefined
      const result = await sendPushList(list, async (item) => {
        const sent = await messenger(episodePushText(item.link, item.bangumiID), groupEpisodeSendOptions(
          item.bangumiID,
          item.pushEpisodeNum,
          threadID ?? undefined,
        ))
        groupMessageId = BotLogger.sentMessageId(sent)
        recordSuccessfulGroupPush(animeID, item)
      }, async (item) => {
        const next = progressAfterSend(pending, item, groupMessageId)
        await updateSingleAnimeQuick(animeID, next)
        pending.episodes = next.episodes
      })
      store.pushCenter.list = []
      store.pushCenter.pending = null
      store.pushCenter.threadID = 0
      if (result.error) {
        const errMsg = `❗动画 ${animeID} 推送失败：${result.error}`
        Logger.logError(errMsg)
        BotLogger.sendServerMessageAsync(errMsg)
        return result.sent > 0
      }
      return true
    },
  },
}
// resolve TRUE if the anime will update
export function handleAnimeResolve(str: string, ctx?: AnimeContext): Promise<boolean> {
  const actions = str.split('#')
  const callerFn: string = actions[0]
  const callbackFn: string = actions[1]
  const currentAnimeID: number = Number.parseInt(actions[2])
  Logger.logProgress(`[handleResolve] callerFn: ${callerFn}, callbackFn: ${callbackFn}, opertaingAnimeID: ${currentAnimeID}`)
  const cb = handlers[callerFn][callbackFn]
  if (typeof cb !== 'function') {
    throw new TypeError(`[handleResolve] callback function ${callbackFn} not found!`)
  }
  else {
    return cb(currentAnimeID, ctx)
  }
}
