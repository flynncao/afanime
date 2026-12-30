import { BangumiAuthError } from './bangumi.js'
import { matchSeasonSubscriptions } from './match.js'
import type { ChatActor, SubscribeDeps } from './service.js'
import { ASK_BIND, PRIVATE_CHAT_ONLY, TOKEN_EXPIRED } from './service.js'
import { safeErrorText } from './token.js'
import { displayName } from '#root/modules/anime/season.js'

export const REQUEST_CALLBACK_PREFIX = 'track-req:'
export const ALREADY_TRACKED = '群里已经在追更这部。请等推送，或点「补看已更新」。'
export const REQUEST_NOT_ELIGIBLE = '只能请求本季想看或在看、并且群里还没有开始追更的动画。'
export const REQUEST_UNAVAILABLE = '现在无法记录追更请求，请稍后再试。'

export interface TrackRequestStore {
  has: (telegramUserId: number, subjectId: number) => Promise<boolean>
  record: (telegramUserId: number, subjectId: number) => Promise<void>
  listUserIds: (subjectId: number) => Promise<number[]>
}

export function requestCallbackData(subjectId: number): string {
  return `${REQUEST_CALLBACK_PREFIX}${subjectId}`
}

export function parseRequestCallback(data: string | undefined): number | null {
  if (!data?.startsWith(REQUEST_CALLBACK_PREFIX))
    return null
  const subjectId = Number(data.slice(REQUEST_CALLBACK_PREFIX.length))
  if (!Number.isInteger(subjectId) || subjectId <= 0)
    return null
  return subjectId
}

export function requestRecordedText(title: string): string {
  return `已记录「${title}」的追更请求。群里开始推送后，我会把新一集发到这里。`
}

export function requestAlreadyRecordedText(title: string): string {
  return `已经记录过「${title}」的追更请求。`
}

function isPrivate(actor: ChatActor): boolean {
  return actor.chatType === 'private' && Number.isInteger(actor.telegramUserId) && Number.isInteger(actor.telegramChatId)
}

export async function requestTrackUpdate(
  deps: SubscribeDeps,
  actor: ChatActor,
  subjectId: number,
): Promise<string> {
  if (!isPrivate(actor))
    return PRIVATE_CHAT_ONLY
  const binding = await deps.store.get(actor.telegramUserId!)
  if (!binding)
    return ASK_BIND
  if (!deps.requests)
    return REQUEST_UNAVAILABLE
  try {
    const collections = await deps.bangumi.collections(binding.accessToken, binding.bangumiUsername)
    const tracked = await deps.tracked()
    if (tracked.some(row => row.id === subjectId))
      return ALREADY_TRACKED
    const match = matchSeasonSubscriptions(collections, tracked, deps.now ?? new Date())
    const item = match.untracked.find(row => row.id === subjectId)
    if (!item)
      return REQUEST_NOT_ELIGIBLE
    const title = displayName(item)
    if (await deps.requests.has(binding.telegramUserId, subjectId))
      return requestAlreadyRecordedText(title)
    await deps.requests.record(binding.telegramUserId, subjectId)
    return requestRecordedText(title)
  }
  catch (error) {
    if (error instanceof BangumiAuthError)
      return TOKEN_EXPIRED
    return safeErrorText(error, binding.accessToken)
  }
}
