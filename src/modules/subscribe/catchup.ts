import { BangumiAuthError } from './bangumi.js'
import type { DeliveryLedger, PrivateSendOptions } from './deliver.js'
import { matchSeasonSubscriptions } from './match.js'
import type { ChatActor, SubscribeDeps } from './service.js'
import { ASK_BIND, PRIVATE_CHAT_ONLY, TOKEN_EXPIRED } from './service.js'
import { safeErrorText } from './token.js'
import { isPublicEpisodeHit } from '#root/modules/anime/public-channel.js'
import { privateEpisodePushText, privateEpisodeSendOptions } from '#root/modules/anime/push-text.js'
import Logger from '#root/utils/logger.js'

export const NOTHING_TO_CATCH_UP = '没有可补看的已更新剧集。'
export const CATCH_UP_FAILED = '补看已更新发送失败，请稍后再试。'
export const CATCH_UP_RUNNING = '正在补看，请稍等。'

const catchingUp = new Set<number>()

export interface CatchUpEpisodeSlot {
  id: number
  videoLink?: string
  groupMessageId?: number
}

export interface CatchUpAnimeRow {
  id: number
  name_cn?: string
  status?: number
  current_episode?: number
  eps?: number
  threadID?: number
  episodes?: CatchUpEpisodeSlot[]
}

export interface CatchUpEpisode {
  subjectId: number
  title: string
  episodeNum: number
  episodeId: number
  link: string
}

export interface CatchUpDeps extends SubscribeDeps {
  catchUpAnime: () => Promise<CatchUpAnimeRow[]>
  ledger: DeliveryLedger
  sendPrivate: (chatId: number, text: string, options: PrivateSendOptions) => Promise<void>
}

function isPrivate(actor: ChatActor): boolean {
  return actor.chatType === 'private' && Number.isInteger(actor.telegramUserId) && Number.isInteger(actor.telegramChatId)
}

function seasonStart(eps: number | undefined): number {
  return eps && eps > 0 ? eps : 1
}

export function contiguousCatchUpEpisodes(anime: CatchUpAnimeRow): CatchUpEpisode[] {
  const start = seasonStart(anime.eps)
  const current = anime.current_episode ?? 0
  const episodes = anime.episodes ?? []
  const title = (anime.name_cn || '').trim()
  const ready: CatchUpEpisode[] = []
  if (current < start)
    return ready
  for (let episodeNum = start; episodeNum <= current; episodeNum++) {
    const slot = episodes[episodeNum - start]
    const link = slot?.videoLink || ''
    if (!slot || !isPublicEpisodeHit({ link }))
      break
    ready.push({
      subjectId: anime.id,
      title,
      episodeNum,
      episodeId: slot.id,
      link,
    })
  }
  return ready
}

export function hasCatchUpDeps(deps: SubscribeDeps): deps is CatchUpDeps {
  return typeof (deps as CatchUpDeps).catchUpAnime === 'function'
    && typeof (deps as CatchUpDeps).ledger?.has === 'function'
    && typeof (deps as CatchUpDeps).ledger?.record === 'function'
    && typeof (deps as CatchUpDeps).sendPrivate === 'function'
}

export async function catchUpBoundUser(deps: SubscribeDeps, actor: ChatActor): Promise<string> {
  if (!isPrivate(actor))
    return PRIVATE_CHAT_ONLY
  const binding = await deps.store.get(actor.telegramUserId!)
  if (!binding)
    return ASK_BIND
  if (!hasCatchUpDeps(deps))
    return NOTHING_TO_CATCH_UP
  if (catchingUp.has(binding.telegramUserId))
    return CATCH_UP_RUNNING
  catchingUp.add(binding.telegramUserId)
  try {
    const collections = await deps.bangumi.collections(binding.accessToken, binding.bangumiUsername)
    const rows = await deps.catchUpAnime()
    const match = matchSeasonSubscriptions(collections, rows, deps.now ?? new Date())
    const byId = new Map(rows.map(row => [row.id, row]))
    let sent = 0
    for (const item of [...match.listedTracked, ...match.listedEarlier]) {
      const anime = byId.get(item.id)
      if (!anime)
        continue
      const rawStatus = Number(item.epStatus)
      const epStatus = Number.isFinite(rawStatus) ? Math.max(0, Math.floor(rawStatus)) : 0
      const firstUnwatched = seasonStart(anime.eps) + epStatus
      for (const episode of contiguousCatchUpEpisodes(anime)) {
        if (episode.episodeNum < firstUnwatched)
          continue
        const live = await deps.store.get(binding.telegramUserId)
        if (!live)
          return ASK_BIND
        if (await deps.ledger.has(live.telegramUserId, episode.episodeId))
          continue
        try {
          await deps.sendPrivate(
            live.telegramChatId,
            privateEpisodePushText(episode.title, episode.episodeNum, episode.link, episode.episodeId, episode.subjectId),
            privateEpisodeSendOptions(episode.link, episode.episodeId, episode.episodeNum),
          )
          await deps.ledger.record(live.telegramUserId, episode.episodeId, episode.subjectId)
          sent++
        }
        catch (error) {
          Logger.logError(`Catch-up delivery failed for ${live.telegramUserId}: ${safeErrorText(error, live.accessToken)}`)
          return CATCH_UP_FAILED
        }
      }
    }
    return sent === 0 ? NOTHING_TO_CATCH_UP : ''
  }
  catch (error) {
    if (error instanceof BangumiAuthError)
      return TOKEN_EXPIRED
    return safeErrorText(error, binding.accessToken)
  }
  finally {
    catchingUp.delete(binding.telegramUserId)
  }
}
