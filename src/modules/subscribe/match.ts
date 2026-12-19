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

function lineFor(item: CollectionAnime): string {
  return `- ${displayName(item)} (${item.id})`
}

export function formatSubscriptionList(match: SubscriptionMatch, username: string): string {
  const lines = [
    `已绑定 Bangumi：${username}`,
    `${match.season.label} 想看/在看，且 afanime 已追踪 ${match.tracked.length} 部：`,
  ]
  if (match.tracked.length === 0)
    lines.push('- （无）')
  for (const item of match.tracked)
    lines.push(lineFor(item))
  lines.push(`本季想看/在看但尚未追踪 ${match.untracked.length} 部：`)
  if (match.untracked.length === 0)
    lines.push('- （无）')
  for (const item of match.untracked)
    lines.push(lineFor(item))
  lines.push('用 /subs 再看一次。用 /unbind 解除绑定。')
  return lines.join('\n')
}
