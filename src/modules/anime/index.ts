import { fetchBangumiSubjectInfoFromID } from '../bangumi/index.js'
import { loadAndPlan } from './discover.js'
import { refreshStoredSeasonMeta } from './refresh.js'
import { settleDiscovery } from './settle.js'
import { AnimeModel, readSingleAnime } from '#root/models/Anime.js'
import type { IAnime } from '#root/types/index.js'
import Logger from '#root/utils/logger.js'
import { useFetchNEP } from '#root/api/realsearch.js'
import { config } from '#root/config/index.js'

import store from '#root/databases/store.js'

export async function getLocalAnimeDataByID(animeID: number): Promise<any> {
  return new Promise((resolve, reject) => {
    readSingleAnime(animeID).then((data) => {
      resolve(data)
    }).catch((err) => {
      reject(err)
    })
  })
}

export async function updateAnimeMetaAndEpisodes(animeID: number, successMessage: string = '更新成功'): Promise<any> {
  return new Promise((resolve, reject) => {
    const findOneAndUpdatePromise = (updatedAnime: IAnime) => AnimeModel.findOneAndUpdate({ id: animeID }, updatedAnime).then(() => {
      return Promise.resolve()
    }).catch((err: Error) => {
      Logger.logError('Error while updateAnimeMetaAndEpisodes: ', err)
      return Promise.reject(err)
    })
    const promiseArr: Array<any> = [getLocalAnimeDataByID, fetchBangumiSubjectInfoFromID, findOneAndUpdatePromise]
    function runSequentially(promises: any[]) {
      return promises.reduce((accum, p) => accum.then((res: any) => {
        return p(res)
      }), Promise.resolve(animeID))
    }
    runSequentially(promiseArr).then(() => {
      resolve(successMessage)
    }).catch((err: Error) => {
      Logger.logError(`更新失败: ${err}`)
      reject(err)
    })
  })
}

// MENU ACTION1: Update Subject and Episode info from bangumi
export async function fetchAndUpdateAnimeMetaInfo(animeID: number): Promise<string> {
  return new Promise((resolve) => {
    readSingleAnime(animeID).then((anime) => {
      const title = anime?.name_cn || ''
      updateAnimeMetaAndEpisodes(animeID, '更新动画元信息及剧集成功').then((res) => {
        resolve(`success#更新「${title}」元信息成功`)
      }).catch(() => {
        resolve(`error#更新「${title}」元信息失败`)
      })
    }).catch(() => {
      resolve(`error#更新「${animeID}」元信息失败`)
    })
  })
}
// MENU ACTION2: Update Episode info only from bangumi.
// Discovery never writes current_episode, pushed, or COMPLETED. The send path does that after Telegram accepts the message.
export async function fetchAndUpdateAnimeEpisodesInfo(animeID: number): Promise<string> {
  return settleDiscovery(animeID, () => loadAndPlan(animeID, {
    read: readSingleAnime,
    search: (word, page) => useFetchNEP(word, page),
    blacklist: config.translatorBlacklist ?? [],
    refresh: refreshStoredSeasonMeta,
  }, {
    setPlan(plan) {
      store.pushCenter.list = plan.list
      store.pushCenter.threadID = plan.threadID
      store.pushCenter.pending = plan.pending
      Logger.logInfo(`current pushList: ${JSON.stringify(plan.list)}`)
    },
    clearPlan() {
      store.pushCenter.list = []
      store.pushCenter.pending = null
    },
  }), (error) => {
    Logger.logError(`Error in fetchAndUpdateAnimeEpisodesInfo: ${error}`)
  })
}
