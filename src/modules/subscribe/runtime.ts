import { bangumiUserApi } from './bangumi.js'
import type { DeliverDeps } from './deliver.js'
import type { SubscribeDeps } from './service.js'
import { config } from '#root/config/index.js'
import store from '#root/databases/store.js'
import { readAnimes } from '#root/models/Anime.js'
import {
  deleteBangumiBinding,
  listBangumiBindings,
  readBangumiBinding,
  saveBangumiBinding,
} from '#root/models/BangumiBinding.js'
import {
  hasBangumiEpisodeDelivery,
  recordBangumiEpisodeDelivery,
} from '#root/models/BangumiEpisodeDelivery.js'
import {
  hasBangumiTrackRequest,
  listBangumiTrackRequesterIds,
  recordBangumiTrackRequest,
} from '#root/models/BangumiTrackRequest.js'

const trackRequests = {
  has: hasBangumiTrackRequest,
  record: recordBangumiTrackRequest,
  listUserIds: listBangumiTrackRequesterIds,
}

export function productionSubscribeDeps(): SubscribeDeps {
  return {
    store: {
      get: readBangumiBinding,
      save: saveBangumiBinding,
      remove: deleteBangumiBinding,
    },
    bangumi: bangumiUserApi,
    tracked: async () => {
      const rows = await readAnimes()
      return rows.map(row => ({ id: row.id, name_cn: row.name_cn, status: row.status }))
    },
    catchUpAnime: async () => {
      const rows = await readAnimes()
      return rows.map(row => ({
        id: row.id,
        name_cn: row.name_cn,
        status: row.status,
        current_episode: row.current_episode,
        eps: row.eps,
        threadID: row.threadID,
        episodes: (row.episodes || []).map(episode => ({
          id: episode.id,
          videoLink: episode.videoLink,
          groupMessageId: episode.groupMessageId,
        })),
      }))
    },
    ledger: {
      has: hasBangumiEpisodeDelivery,
      record: recordBangumiEpisodeDelivery,
    },
    requests: trackRequests,
    groupChatId: config.groupChatID,
    async sendPrivate(chatId, text, options) {
      const bot = store.bot
      if (!bot)
        throw new Error('Bot is not initialized')
      await bot.api.sendMessage(chatId, text, options)
    },
  }
}

export function productionDeliverDeps(): DeliverDeps {
  return {
    listBindings: listBangumiBindings,
    getBinding: readBangumiBinding,
    bangumi: bangumiUserApi,
    tracked: async () => {
      const rows = await readAnimes()
      return rows.map(row => ({ id: row.id, name_cn: row.name_cn, status: row.status }))
    },
    ledger: {
      has: hasBangumiEpisodeDelivery,
      record: recordBangumiEpisodeDelivery,
    },
    requests: trackRequests,
    async sendPrivate(chatId, text, options) {
      const bot = store.bot
      if (!bot)
        throw new Error('Bot is not initialized')
      await bot.api.sendMessage(chatId, text, options)
    },
  }
}
