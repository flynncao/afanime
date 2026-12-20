import { AniEpi } from '../../classes/AniEpi.js'
import { AniSub } from '../../classes/AniSub.js'
import { extractEpisodeNumber, filenameHasSeason, trailingSeason } from '../../utils/string.js'
import type { IAnime } from '../../types/index.js'
import { isPublicEpisodeHit } from './public-channel.js'

export interface NEPHit {
  text?: string
  link?: string
  date?: number
  channel_id?: number
  channel_name?: string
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

// current_episode 0 means nothing was pushed. A sequel's first file is eps (the Bangumi sort), not 1.
function nextEpisode(current: number, eps: number): number {
  return Math.max(current + 1, eps)
}

// Absolute sort (49) wins when it sits in this season. 01/02/03 count only if the filename still says 第二季/第三季, so a previous season's「- 01」is not this season's first episode.
function broadcastEpisode(raw: number, eps: number, total: number, text: string, seasonMark: string): number | null {
  if (!Number.isFinite(raw) || raw <= 0)
    return null
  const max = eps + total - 1
  if (raw >= eps && raw <= max)
    return raw
  if (!seasonMark || eps <= 1 || raw > total)
    return null
  if (!filenameHasSeason(text, seasonMark))
    return null
  const mapped = eps + raw - 1
  if (mapped < eps || mapped > max)
    return null
  return mapped
}

export function planEpisodePush(anime: IAnime, hits: NEPHit[], blacklist: string[] = []): EpisodePlan {
  const source = storedAnime(anime)
  const eps = source.eps!
  const episodes = source.episodes || []
  const current = source.current_episode ?? 0
  const totalEpisodes = source.total_episodes
  const seasonMark = trailingSeason(source.name_cn || '') || trailingSeason(source.name_phantom || '')
  let maxInNEP = current
  const best = new Map<number, { link: string, date: number }>()
  const subject = new AniSub(source)

  for (const hit of hits) {
    if (!isPublicEpisodeHit(hit))
      continue
    const text = hit.text || ''
    const episodeNum = broadcastEpisode(extractEpisodeNumber(text), eps, totalEpisodes, text, seasonMark)
    if (!episodeNum)
      continue
    const candidate = new AniEpi({
      num: episodeNum,
      title: text,
      link: hit.link || '',
    }, subject)
    if (!candidate.isAllInfoValid(blacklist))
      continue
    const date = Number(hit.date) || 0
    const previous = best.get(episodeNum)
    if (!previous || date >= previous.date)
      best.set(episodeNum, { link: hit.link || '', date })
    if (episodeNum > maxInNEP)
      maxInNEP = episodeNum
  }

  const list: PushItem[] = []
  for (let episodeNum = nextEpisode(current, eps); episodeNum <= maxInNEP; episodeNum++) {
    const chosen = best.get(episodeNum)
    const slot = episodes[episodeNum - eps]
    // The first missing video ends the plan. A later file must not skip the hole.
    if (!chosen?.link || !slot)
      break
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
