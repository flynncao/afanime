import { useFetchBangumiEpisodesInfo, useFetchBangumiSubjectInfo, useSearchBangumiSubjects } from '#root/api/bangumi.js'
import store from '#root/databases/store.js'
import { AnimeModel, readAnimes } from '#root/models/Anime.js'
import { config } from '#root/config/index.js'
import { handleAnimeResolve } from '#root/modules/anime/event.js'
import { executeAnimeEpisodeInfoTaskInOrder } from '#root/modules/anime/task.js'
import { updateEachAnime } from '#root/modules/crons/update-loop.js'
import {
  errorText,
  formatProvisionReport,
  provisionSeasonal,
  seasonSearchBody,
  subjectsFromSearch,
} from '#root/modules/anime/season.js'
import type { LoadedSeasonAnime, ProvisionDeps } from '#root/modules/anime/season.js'
import Logger from '#root/utils/logger.js'

export { formatProvisionReport }

async function loadSeasonAnime(id: number): Promise<LoadedSeasonAnime> {
  const subject = await useFetchBangumiSubjectInfo(id)
  let episodes: { id: number, name: string, name_cn: string, sort?: number }[] = []
  try {
    const result = await useFetchBangumiEpisodesInfo(id)
    if (Array.isArray(result)) {
      episodes = result.map(episode => ({
        id: episode.id,
        name: episode.name,
        name_cn: episode.name_cn,
        sort: episode.sort,
      }))
    }
  }
  catch {
    episodes = []
  }
  return {
    id: subject.id,
    name: subject.name,
    name_cn: subject.name_cn,
    date: subject.date,
    episodeCount: subject.eps,
    totalEpisodes: subject.total_episodes,
    summary: subject.summary,
    platform: subject.platform,
    episodes,
    infobox: subject.infobox,
    images: subject.images,
  }
}

async function backfillAdded(added: { id: number, name_cn: string, threadID: number }[]) {
  await updateEachAnime(added, async (anime) => {
    store.AT.ensure(anime.id, anime.threadID, anime.name_cn)
    const actions = await executeAnimeEpisodeInfoTaskInOrder(anime.id, anime.name_cn)
    const callback = actions.split('#')[1]
    if (callback === 'error')
      throw new Error(actions)
    return handleAnimeResolve(actions)
  }, (anime, error) => {
    Logger.logError(`❗新番 ${anime.id}（${anime.name_cn}）补档失败：${error}`)
  })
}

export async function runSeasonalProvision(options: { dryRun?: boolean, limit?: number, now?: Date } = {}) {
  const deps: ProvisionDeps = {
    dryRun: options.dryRun === true,
    limit: options.limit,
    now: options.now,
    async top(limit, window) {
      const data = await useSearchBangumiSubjects(seasonSearchBody(window), limit)
      return subjectsFromSearch(data, limit)
    },
    async tracked() {
      const rows = await readAnimes()
      return rows.map(row => ({ id: row.id, status: row.status, name_cn: row.name_cn }))
    },
    async createTopic(title) {
      if (!store.bot)
        throw new Error('Bot is not initialized')
      const name = title.replace(/[\r\n]+/g, ' ').trim().slice(0, 128)
      if (!name)
        throw new Error('empty topic title')
      try {
        const topic = await store.bot.api.createForumTopic(config.groupChatID, name)
        if (!topic?.message_thread_id)
          throw new Error('Telegram 没有返回话题 ID')
        return topic.message_thread_id
      }
      catch (error) {
        throw new Error(errorText(error))
      }
    },
    load: loadSeasonAnime,
    async save(anime) {
      await new AnimeModel(anime).save()
    },
    remember(anime) {
      store.AT.insertOne(anime.id, anime.threadID, anime.name_cn)
    },
    backfill: backfillAdded,
  }
  return provisionSeasonal(deps)
}
