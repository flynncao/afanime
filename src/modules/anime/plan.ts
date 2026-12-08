import { AniEpi } from '../../classes/AniEpi.js'
import { AniSub } from '../../classes/AniSub.js'
import { extractEpisodeNumber } from '../../utils/string.js'
import type { IAnime } from '../../types/index.js'

export interface NEPHit {
  text?: string
  link?: string
  date?: number
}

export interface PushItem {
  link: string
  pushEpisodeNum: number
  bangumiID: number
}

export interface PushPending {
  episodes: any[]
  maxInNEP: number
  eps: number
  totalEpisodes: number
}

export interface EpisodePlan {
  code: 1 | 3
  list: PushItem[]
  maxInNEP: number
  eps: number
  totalEpisodes: number
}

// findOne() returns a mongoose document. Spreading it keeps only $__ and _doc, so name, eps, and episode ids disappear and every hit fails closed as no-need-update. A plain JSON replay still plans those episodes.
function storedAnime(anime: IAnime): IAnime {
  const record = unwrap(anime)
  const episodes = (record.episodes || []).map(episode => ({ ...unwrap(episode) }))
  return { ...record, episodes }
}

function unwrap<T>(value: T): T {
  if (value !== null && typeof value === 'object' && 'toObject' in value) {
    const toObject = (value as { toObject?: unknown }).toObject
    if (typeof toObject === 'function')
      return toObject.call(value) as T
  }
  return value
}

export function planEpisodePush(anime: IAnime, hits: NEPHit[], blacklist: string[] = []): EpisodePlan {
  const source = storedAnime(anime)
  const eps = source.eps!
  const episodes = source.episodes || []
  const current = source.current_episode ?? 0
  const totalEpisodes = source.total_episodes
  const maxBangumi = eps + totalEpisodes - 1
  let maxInNEP = current
  const best = new Map<number, { link: string, date: number }>()
  const subject = new AniSub(source)

  for (const hit of hits) {
    const text = hit.text || ''
    const episodeNum = extractEpisodeNumber(text)
    if (!episodeNum)
      continue
    const candidate = new AniEpi({
      num: episodeNum,
      title: text,
      link: hit.link || '',
    }, subject)
    if (!candidate.isAllInfoValid(blacklist))
      continue
    if (episodeNum < eps || episodeNum > maxBangumi)
      continue
    const date = Number(hit.date) || 0
    const previous = best.get(episodeNum)
    if (!previous || date >= previous.date)
      best.set(episodeNum, { link: hit.link || '', date })
    if (episodeNum > maxInNEP)
      maxInNEP = episodeNum
  }

  const list: PushItem[] = []
  for (let episodeNum = current + 1; episodeNum <= maxInNEP; episodeNum++) {
    const chosen = best.get(episodeNum)
    const slot = episodes[episodeNum - eps]
    // A missing source file does not block a later episode that is already in the window.
    // The cursor still moves only after that later episode is actually sent.
    if (!chosen?.link || !slot)
      continue
    list.push({
      link: chosen.link,
      pushEpisodeNum: episodeNum,
      bangumiID: slot.id,
    })
  }

  return {
    code: list.length === 0 ? 1 : 3,
    list,
    maxInNEP,
    eps,
    totalEpisodes,
  }
}
