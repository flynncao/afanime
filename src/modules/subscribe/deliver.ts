import { BangumiAuthError } from './bangumi.js'
import type { BangumiUserApi } from './bangumi.js'
import type { StoredBangumiBinding } from './binding.js'
import { deliverySubjectIds, matchSeasonSubscriptions } from './match.js'
import type { TrackedAnimeRef } from './match.js'
import { safeErrorText } from './token.js'
import { episodePushText, privateEpisodePushText, privateEpisodeSendOptions } from '#root/modules/anime/push-text.js'
import type { PushItem } from '#root/modules/anime/plan.js'
import Logger from '#root/utils/logger.js'

export interface SuccessfulGroupPush {
  subjectId: number
  episodeId: number
  pushEpisodeNum: number
  link: string
  text: string
}

export type PrivateSendOptions = ReturnType<typeof privateEpisodeSendOptions>

export interface DeliveryLedger {
  has: (telegramUserId: number, episodeId: number) => Promise<boolean>
  record: (telegramUserId: number, episodeId: number, subjectId: number) => Promise<void>
}

export interface TrackRequestLookup {
  listUserIds: (subjectId: number) => Promise<number[]>
}

export interface DeliverDeps {
  now?: Date
  listBindings: () => Promise<StoredBangumiBinding[]>
  getBinding: (telegramUserId: number) => Promise<StoredBangumiBinding | null>
  bangumi: BangumiUserApi
  tracked: () => Promise<TrackedAnimeRef[]>
  ledger: DeliveryLedger
  sendPrivate: (chatId: number, text: string, options: PrivateSendOptions) => Promise<void>
  requests?: TrackRequestLookup
}

let activeRun: SuccessfulGroupPush[] | null = null

export function beginDailyPushRun(): void {
  activeRun = []
}

export function recordSuccessfulGroupPush(subjectId: number, item: PushItem): void {
  if (!activeRun)
    return
  activeRun.push({
    subjectId,
    episodeId: item.bangumiID,
    pushEpisodeNum: item.pushEpisodeNum,
    link: item.link,
    text: episodePushText(item.link, item.bangumiID),
  })
}

export function takeDailyPushRun(): SuccessfulGroupPush[] {
  const pushes = activeRun ?? []
  activeRun = null
  return pushes
}

export function resetDailyPushRun(): void {
  activeRun = null
}

async function sendPrivateEpisode(
  deps: DeliverDeps,
  live: StoredBangumiBinding,
  push: SuccessfulGroupPush,
  title: string,
): Promise<void> {
  if (await deps.ledger.has(live.telegramUserId, push.episodeId))
    return
  try {
    await deps.sendPrivate(
      live.telegramChatId,
      privateEpisodePushText(title, push.pushEpisodeNum, push.link, push.episodeId, push.subjectId),
      privateEpisodeSendOptions(push.link, push.episodeId, push.pushEpisodeNum),
    )
    await deps.ledger.record(live.telegramUserId, push.episodeId, push.subjectId)
  }
  catch (error) {
    Logger.logError(`Private delivery failed for ${live.telegramUserId}: ${safeErrorText(error, live.accessToken)}`)
  }
}

export async function notifyBoundUsersOfPushes(
  pushes: SuccessfulGroupPush[],
  deps: DeliverDeps,
): Promise<void> {
  if (pushes.length === 0)
    return

  const bindings = await deps.listBindings()
  if (bindings.length === 0)
    return

  const tracked = await deps.tracked()
  const titles = new Map(tracked.map(item => [item.id, (item.name_cn || '').trim()]))
  const now = deps.now ?? new Date()

  for (const listed of bindings) {
    const binding = await deps.getBinding(listed.telegramUserId)
    if (!binding)
      continue

    let collections
    try {
      collections = await deps.bangumi.collections(binding.accessToken, binding.bangumiUsername)
    }
    catch (error) {
      const reason = error instanceof BangumiAuthError
        ? 'Bangumi access token is invalid or expired'
        : safeErrorText(error, binding.accessToken)
      Logger.logError(`Private delivery skipped for ${binding.telegramUserId}: ${reason}`)
      continue
    }

    const subscribed = deliverySubjectIds(matchSeasonSubscriptions(collections, tracked, now))
    const eligible = pushes.filter(push => subscribed.has(push.subjectId))

    for (const push of eligible) {
      const live = await deps.getBinding(binding.telegramUserId)
      if (!live)
        break
      await sendPrivateEpisode(deps, live, push, titles.get(push.subjectId) || '')
    }
  }

  if (!deps.requests)
    return

  for (const push of pushes) {
    const requesterIds = await deps.requests.listUserIds(push.subjectId)
    for (const telegramUserId of requesterIds) {
      const live = await deps.getBinding(telegramUserId)
      if (!live)
        continue
      await sendPrivateEpisode(deps, live, push, titles.get(push.subjectId) || '')
    }
  }
}
