import type { IAnime } from '../../types/index.js'
import type { NEPHit, PushPending } from './plan.js'
import { planEpisodePush } from './plan.js'

export const NEP_PAGE_SIZE = 24
export const NEP_MAX_PAGES = 6

export interface DiscoveryIO {
  read: (animeID: number) => Promise<IAnime | null>
  search: (word: string, page: number) => Promise<{ data?: NEPHit[] } | null | undefined>
  blacklist: string[]
  refresh?: (anime: IAnime) => Promise<IAnime>
}

export interface PushSink {
  setPlan: (plan: { list: any[], threadID: number, pending: PushPending }) => void
  clearPlan: () => void
}

export async function loadAndPlan(animeID: number, io: DiscoveryIO, sink: PushSink): Promise<string> {
  const stored = await io.read(animeID)
  const anime = stored && io.refresh ? await io.refresh(stored) : stored
  if (!anime?.episodes || anime.episodes.length === 0)
    throw new Error('本地数据库中没有剧集信息，请查询番剧是否开通，或者使用菜单中的【拉取Bangumi剧集信息】功能')
  if (!(anime.query && anime.threadID && anime.current_episode >= 0 && anime.name_cn && anime.eps))
    throw new Error('query, threadID, current_episode, name, eps字段不能为空')

  const hits = await collectHits(anime.query, io.search)
  const plan = planEpisodePush(anime, hits, io.blacklist)
  if (plan.code === 1 || plan.list.length === 0) {
    sink.clearPlan()
    return `UAEI#no-need-update#${anime.id}`
  }
  sink.setPlan({
    list: plan.list,
    threadID: anime.threadID,
    pending: {
      episodes: JSON.parse(JSON.stringify(anime.episodes)),
      maxInNEP: plan.maxInNEP,
      eps: anime.eps,
      totalEpisodes: anime.total_episodes,
    },
  })
  return `UAEI#update-available#${anime.id}`
}

async function collectHits(query: string, search: DiscoveryIO['search']): Promise<NEPHit[]> {
  const hits: NEPHit[] = []
  for (let page = 0; page < NEP_MAX_PAGES; page++) {
    let result: { data?: NEPHit[] } | null | undefined
    try {
      result = await search(query, page)
    }
    catch (error) {
      if (hits.length === 0)
        throw error
      break
    }
    const data = result && Array.isArray(result.data) ? result.data : null
    if (!data || data.length === 0) {
      if (page === 0)
        throw new Error('读取NEP仓库时发生错误！')
      break
    }
    hits.push(...data)
    if (data.length < NEP_PAGE_SIZE)
      break
  }
  return hits
}
