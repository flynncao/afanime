import { BangumiAuthError, BangumiPermissionError } from './bangumi.js'
import type { ChatActor, SubscribeDeps } from './service.js'
import { ASK_BIND } from './service.js'
import { safeErrorText } from './token.js'
import {
  EP_NEXT_PREFIX,
  EP_WATCHED_DONE,
  EP_WATCHED_PREFIX,
  episodeWatchedDoneKeyboard,
  parseEpisodeCallback,
  privateEpisodePushText,
  privateEpisodeSendOptions,
} from '#root/modules/anime/push-text.js'
import { isPublicEpisodeHit } from '#root/modules/anime/public-channel.js'
import type { AnimeContext } from '#root/types/index.js'
import Logger from '#root/utils/logger.js'

export const WATCH_BIND_TOAST = '请先私聊机器人并 /bind 绑定 Bangumi。'
export const WATCH_PERMISSION_TOAST = '请私聊 /bind，并创建带写入收藏权限的 Access Token。'
export const WATCH_RETRY_TOAST = '同步失败，请稍后再试。'
export const WATCH_PRIVATE_OK = '已同步 Bangumi：看过'
export const WATCH_GROUP_OK = '已同步到你的 Bangumi：看过'
export const NEXT_UNAVAILABLE = '这一集暂时看不了。'

export function parseWatchedCallback(data: string | undefined): number | null {
  return parseEpisodeCallback(data, EP_WATCHED_PREFIX)
}

export function parseNextCallback(data: string | undefined): number | null {
  return parseEpisodeCallback(data, EP_NEXT_PREFIX)
}

export function isWatchedDoneCallback(data: string | undefined): boolean {
  return data === EP_WATCHED_DONE
}

function isPrivateChat(ctx: AnimeContext): boolean {
  return ctx.chat?.type === 'private'
}

async function answerToast(ctx: AnimeContext, text: string) {
  await ctx.answerCallbackQuery({ text, show_alert: false })
}

export async function handleWatchedCallback(ctx: AnimeContext, deps: SubscribeDeps, episodeId: number) {
  const telegramUserId = ctx.from?.id
  if (!Number.isInteger(telegramUserId)) {
    await answerToast(ctx, WATCH_BIND_TOAST)
    return
  }
  const binding = await deps.store.get(telegramUserId!)
  if (!binding) {
    await answerToast(ctx, WATCH_BIND_TOAST)
    return
  }
  try {
    await deps.bangumi.markEpisodeWatched(binding.accessToken, episodeId)
  }
  catch (error) {
    if (error instanceof BangumiAuthError || error instanceof BangumiPermissionError) {
      await answerToast(ctx, WATCH_PERMISSION_TOAST)
      return
    }
    Logger.logError(`Bangumi watch sync failed for ${telegramUserId}: ${safeErrorText(error, binding.accessToken)}`)
    await answerToast(ctx, WATCH_RETRY_TOAST)
    return
  }
  if (isPrivateChat(ctx)) {
    await answerToast(ctx, WATCH_PRIVATE_OK)
    try {
      await ctx.editMessageReplyMarkup({ reply_markup: episodeWatchedDoneKeyboard() })
    }
    catch {
    }
    return
  }
  await answerToast(ctx, WATCH_GROUP_OK)
}

function seasonStart(eps: number | undefined): number {
  return eps && eps > 0 ? eps : 1
}

async function findWatchEpisode(deps: SubscribeDeps, episodeId: number) {
  if (!deps.catchUpAnime)
    return null
  const rows = await deps.catchUpAnime()
  for (const anime of rows) {
    const start = seasonStart(anime.eps)
    const episodes = anime.episodes ?? []
    for (let index = 0; index < episodes.length; index++) {
      const slot = episodes[index]
      if (slot?.id !== episodeId)
        continue
      const link = slot.videoLink || ''
      if (!isPublicEpisodeHit({ link }))
        return null
      return {
        subjectId: anime.id,
        title: (anime.name_cn || '').trim(),
        episodeNum: start + index,
        episodeId,
        link,
      }
    }
  }
  return null
}

export async function handleNextWatchCallback(ctx: AnimeContext, deps: SubscribeDeps, actor: ChatActor, episodeId: number) {
  if (actor.chatType !== 'private' || !Number.isInteger(actor.telegramUserId) || !Number.isInteger(actor.telegramChatId)) {
    await answerToast(ctx, ASK_BIND)
    return
  }
  const binding = await deps.store.get(actor.telegramUserId!)
  if (!binding) {
    await answerToast(ctx, ASK_BIND)
    return
  }
  const episode = await findWatchEpisode(deps, episodeId)
  if (!episode || !deps.sendPrivate) {
    await answerToast(ctx, NEXT_UNAVAILABLE)
    return
  }
  try {
    await deps.sendPrivate(
      binding.telegramChatId,
      privateEpisodePushText(episode.title, episode.episodeNum, episode.link, episode.episodeId, episode.subjectId),
      privateEpisodeSendOptions(episode.link, episode.episodeId, episode.episodeNum),
    )
    if (deps.ledger && !(await deps.ledger.has(binding.telegramUserId, episode.episodeId)))
      await deps.ledger.record(binding.telegramUserId, episode.episodeId, episode.subjectId)
    await ctx.answerCallbackQuery()
  }
  catch (error) {
    Logger.logError(`Next episode send failed for ${binding.telegramUserId}: ${safeErrorText(error, binding.accessToken)}`)
    await answerToast(ctx, WATCH_RETRY_TOAST)
  }
}
