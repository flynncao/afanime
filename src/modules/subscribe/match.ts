import { escapeHtml } from '#root/modules/anime/push-text.js'
import { displayName, previousSeasonWindow, seasonWindow } from '#root/modules/anime/season.js'
import type { SeasonWindow } from '#root/modules/anime/season.js'
import { isPublicEpisodeHit } from '#root/modules/anime/public-channel.js'
import { STATUS } from '#root/types/index.js'

export const COLLECTION_WISH = 1
export const COLLECTION_DOING = 3

export interface CollectionAnime {
  id: number
  name: string
  name_cn: string
  date?: string
  collectionType: number
  epStatus?: number
  totalEpisodes?: number
}

export interface TrackedAnimeRef {
  id: number
  name_cn?: string
  status?: number
}

export interface WatchEpisodeSlot {
  id: number
  videoLink?: string
  groupMessageId?: number
}

export interface WatchAnimeRow {
  id: number
  name_cn?: string
  status?: number
  current_episode?: number
  eps?: number
  threadID?: number
  episodes?: WatchEpisodeSlot[]
}

export interface NextWatch {
  subjectId: number
  title: string
  episodeNum: number
  episodeId: number
  link: string
}

export interface SubscriptionMatch {
  season: SeasonWindow
  previousSeason: SeasonWindow
  tracked: CollectionAnime[]
  untracked: CollectionAnime[]
  previousTracked: CollectionAnime[]
  previousDelivery: CollectionAnime[]
  listedTracked: CollectionAnime[]
  listedEarlier: CollectionAnime[]
}

export function airDay(date: string | undefined): string | null {
  if (!date)
    return null
  const day = date.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day))
    return null
  return day
}

export function belongsToSeason(date: string | undefined, window: SeasonWindow): boolean {
  const day = airDay(date)
  if (!day)
    return false
  return day >= window.start && day < window.end
}

export function isWishOrDoing(collectionType: number): boolean {
  return collectionType === COLLECTION_WISH || collectionType === COLLECTION_DOING
}

function collectSeasonTitles(collections: CollectionAnime[], window: SeasonWindow): CollectionAnime[] {
  const seen = new Set<number>()
  const titles: CollectionAnime[] = []
  for (const item of collections) {
    if (!isWishOrDoing(item.collectionType))
      continue
    if (!belongsToSeason(item.date, window))
      continue
    if (seen.has(item.id))
      continue
    seen.add(item.id)
    titles.push(item)
  }
  return titles
}

function isArchived(status: number | undefined): boolean {
  return status === STATUS.ARCHIVED
}

function isUnairedOrAiring(status: number | undefined): boolean {
  return status === undefined || status === STATUS.UNAIRED || status === STATUS.AIRED
}

function isListedTracked(item: CollectionAnime, trackedById: Map<number, TrackedAnimeRef>): boolean {
  if (!isWishOrDoing(item.collectionType))
    return false
  const row = trackedById.get(item.id)
  if (!row)
    return false
  return !isArchived(row.status)
}

function collectListedTracked(
  collections: CollectionAnime[],
  trackedById: Map<number, TrackedAnimeRef>,
): CollectionAnime[] {
  const seen = new Set<number>()
  const titles: CollectionAnime[] = []
  for (const item of collections) {
    if (!isListedTracked(item, trackedById))
      continue
    if (seen.has(item.id))
      continue
    seen.add(item.id)
    titles.push(item)
  }
  return titles
}

export function matchSeasonSubscriptions(
  collections: CollectionAnime[],
  tracked: TrackedAnimeRef[],
  now: Date = new Date(),
): SubscriptionMatch {
  const season = seasonWindow(now)
  const previousSeason = previousSeasonWindow(now)
  const trackedById = new Map(tracked.map(row => [row.id, row]))
  const current = collectSeasonTitles(collections, season)
  const previous = collectSeasonTitles(collections, previousSeason).filter(item => trackedById.has(item.id))
  const listed = collectListedTracked(collections, trackedById)
  const listedTracked = listed.filter(item => belongsToSeason(item.date, season))
  const listedIds = new Set(listedTracked.map(item => item.id))
  return {
    season,
    previousSeason,
    tracked: current.filter(item => trackedById.has(item.id)),
    untracked: current.filter(item => !trackedById.has(item.id)),
    previousTracked: previous.filter(item => isUnairedOrAiring(trackedById.get(item.id)?.status)),
    previousDelivery: previous.filter(item => !isArchived(trackedById.get(item.id)?.status)),
    listedTracked,
    listedEarlier: listed.filter(item => !listedIds.has(item.id)),
  }
}

export function deliverySubjectIds(match: SubscriptionMatch): Set<number> {
  return new Set([
    ...match.tracked.map(item => item.id),
    ...match.previousDelivery.map(item => item.id),
  ])
}

export const SUBSCRIPTION_LIST_PREFIX = '已绑定 Bangumi：'

function collectionLabel(collectionType: number): string {
  return collectionType === COLLECTION_WISH ? '想看' : '在看'
}

export function watchedCount(item: CollectionAnime): number {
  const count = Number(item.epStatus)
  return Number.isInteger(count) && count > 0 ? count : 0
}

export function progressLabel(item: CollectionAnime): string {
  const watched = watchedCount(item)
  if (watched <= 0)
    return '未看'
  if (item.totalEpisodes && item.totalEpisodes > 0)
    return `已看 ${watched}/${item.totalEpisodes} 集`
  return `看到第 ${watched} 集`
}

function seasonStart(eps: number | undefined): number {
  return eps && eps > 0 ? eps : 1
}

export function nextWatchFor(item: CollectionAnime, anime: WatchAnimeRow | undefined): NextWatch | null {
  if (!anime)
    return null
  const start = seasonStart(anime.eps)
  const episodeNum = start + watchedCount(item)
  const current = anime.current_episode ?? 0
  if (episodeNum > current)
    return null
  const slot = (anime.episodes ?? [])[episodeNum - start]
  const link = slot?.videoLink || ''
  if (!slot || !Number.isInteger(slot.id) || slot.id <= 0 || !isPublicEpisodeHit({ link }))
    return null
  return {
    subjectId: item.id,
    title: displayName(item) || (anime.name_cn || '').trim(),
    episodeNum,
    episodeId: slot.id,
    link,
  }
}

export function nextWatchesFor(
  match: SubscriptionMatch,
  animeRows: WatchAnimeRow[],
): NextWatch[] {
  const byId = new Map(animeRows.map(row => [row.id, row]))
  const watches: NextWatch[] = []
  for (const item of [...match.listedTracked, ...match.listedEarlier]) {
    const next = nextWatchFor(item, byId.get(item.id))
    if (next)
      watches.push(next)
  }
  return watches
}

function positiveInt(value: unknown): number | undefined {
  const count = Number(value)
  if (!Number.isInteger(count) || count <= 0)
    return undefined
  return count
}

export function internalSupergroupId(groupChatId: string | undefined): string | undefined {
  const raw = String(groupChatId ?? '').trim()
  if (!raw.startsWith('-100'))
    return undefined
  const internal = raw.slice(4)
  if (!/^\d+$/.test(internal))
    return undefined
  return internal
}

export function nextEpisodeGroupHref(
  groupChatId: string | undefined,
  anime: WatchAnimeRow | undefined,
  episodeNum: number,
): string | undefined {
  const internal = internalSupergroupId(groupChatId)
  if (!internal || !anime)
    return undefined
  const start = seasonStart(anime.eps)
  const slot = (anime.episodes ?? [])[episodeNum - start]
  const messageId = positiveInt(slot?.groupMessageId)
  const threadID = positiveInt(anime.threadID)
  if (messageId) {
    if (threadID)
      return `https://t.me/c/${internal}/${threadID}/${messageId}`
    return `https://t.me/c/${internal}/${messageId}`
  }
  if (threadID)
    return `https://t.me/c/${internal}/${threadID}`
  return undefined
}

function nextEpisodePart(
  episodeNum: number,
  anime: WatchAnimeRow | undefined,
  groupChatId: string | undefined,
): string {
  const text = `下一集可看第 ${episodeNum} 集`
  const href = nextEpisodeGroupHref(groupChatId, anime, episodeNum)
  return href ? `<a href="${href}">${text}</a>` : text
}

function lineFor(
  item: CollectionAnime,
  trackedById: Map<number, TrackedAnimeRef>,
  animeById: Map<number, WatchAnimeRow>,
  showWatch: boolean,
  groupChatId: string | undefined,
): string {
  const title = escapeHtml(displayName(item))
  const parts = [collectionLabel(item.collectionType)]
  if (showWatch) {
    parts.push(progressLabel(item))
    if (trackedById.get(item.id)?.status === STATUS.COMPLETED)
      parts.push('已完结')
    const anime = animeById.get(item.id)
    const next = nextWatchFor(item, anime)
    parts.push(next ? nextEpisodePart(next.episodeNum, anime, groupChatId) : '下一集未更新')
  }
  return `- <a href="https://bgm.tv/subject/${item.id}">${title}</a>（${parts.join('，')}）`
}

export function subscriptionListSendOptions(text: string) {
  return text.startsWith(SUBSCRIPTION_LIST_PREFIX) ? { parse_mode: 'HTML' as const } : undefined
}

export function formatSubscriptionList(
  match: SubscriptionMatch,
  username: string,
  tracked: TrackedAnimeRef[] = [],
  animeRows: WatchAnimeRow[] = [],
  groupChatId?: string,
): string {
  const trackedById = new Map(tracked.map(row => [row.id, row]))
  const animeById = new Map(animeRows.map(row => [row.id, row]))
  const listedTracked = match.listedTracked
  const listedEarlier = match.listedEarlier
  const lines = [
    `${SUBSCRIPTION_LIST_PREFIX}${escapeHtml(username)}`,
    `${escapeHtml(match.season.label)} 想看/在看，群里正在追更 ${listedTracked.length} 部：`,
  ]
  if (listedTracked.length === 0)
    lines.push('- （无）')
  for (const item of listedTracked)
    lines.push(lineFor(item, trackedById, animeById, true, groupChatId))
  lines.push(`本季想看/在看，群里还没有开始追更 ${match.untracked.length} 部：`)
  if (match.untracked.length === 0)
    lines.push('- （无）')
  for (const item of match.untracked)
    lines.push(lineFor(item, trackedById, animeById, false, groupChatId))
  if (listedEarlier.length > 0) {
    lines.push(`更早季或已完结、仍在想看/在看 ${listedEarlier.length} 部：`)
    for (const item of listedEarlier)
      lines.push(lineFor(item, trackedById, animeById, true, groupChatId))
  }
  lines.push('再看一次点「我的订阅」。解除绑定点「解除绑定」。')
  return lines.join('\n')
}
