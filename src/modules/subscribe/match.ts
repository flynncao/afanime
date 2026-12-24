import { escapeHtml } from '#root/modules/anime/push-text.js'
import { displayName, seasonWindow } from '#root/modules/anime/season.js'
import type { SeasonWindow } from '#root/modules/anime/season.js'

export const COLLECTION_WISH = 1
export const COLLECTION_DOING = 3

export interface CollectionAnime {
  id: number
  name: string
  name_cn: string
  date?: string
  collectionType: number
}

export interface TrackedAnimeRef {
  id: number
  name_cn?: string
}

export interface SubscriptionMatch {
  season: SeasonWindow
  tracked: CollectionAnime[]
  untracked: CollectionAnime[]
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

export function matchSeasonSubscriptions(
  collections: CollectionAnime[],
  tracked: TrackedAnimeRef[],
  now: Date = new Date(),
): SubscriptionMatch {
  const season = seasonWindow(now)
  const trackedIds = new Set(tracked.map(row => row.id))
  const seen = new Set<number>()
  const current: CollectionAnime[] = []
  for (const item of collections) {
    if (!isWishOrDoing(item.collectionType))
      continue
    if (!belongsToSeason(item.date, season))
      continue
    if (seen.has(item.id))
      continue
    seen.add(item.id)
    current.push(item)
  }
  return {
    season,
    tracked: current.filter(item => trackedIds.has(item.id)),
    untracked: current.filter(item => !trackedIds.has(item.id)),
  }
}

export const SUBSCRIPTION_LIST_PREFIX = '已绑定 Bangumi：'

function collectionLabel(collectionType: number): string {
  return collectionType === COLLECTION_WISH ? '想看' : '在看'
}

function lineFor(item: CollectionAnime): string {
  const title = escapeHtml(displayName(item))
  return `- <a href="https://bgm.tv/subject/${item.id}">${title}</a>（${collectionLabel(item.collectionType)}）`
}

export function subscriptionListSendOptions(text: string) {
  return text.startsWith(SUBSCRIPTION_LIST_PREFIX) ? { parse_mode: 'HTML' as const } : undefined
}

export function formatSubscriptionList(match: SubscriptionMatch, username: string): string {
  const lines = [
    `${SUBSCRIPTION_LIST_PREFIX}${escapeHtml(username)}`,
    `${escapeHtml(match.season.label)} 想看/在看，群里正在追更 ${match.tracked.length} 部：`,
  ]
  if (match.tracked.length === 0)
    lines.push('- （无）')
  for (const item of match.tracked)
    lines.push(lineFor(item))
  lines.push(`本季想看/在看，群里还没有开始追更 ${match.untracked.length} 部：`)
  if (match.untracked.length === 0)
    lines.push('- （无）')
  for (const item of match.untracked)
    lines.push(lineFor(item))
  lines.push('再看一次点「我的订阅」。解除绑定点「解除绑定」。')
  return lines.join('\n')
}
