import type { BangumiUserApi } from './bangumi.js'
import { BangumiAuthError } from './bangumi.js'
import type { BindingStore, StoredBangumiBinding } from './binding.js'
import type { CatchUpAnimeRow } from './catchup.js'
import type { DeliveryLedger, PrivateSendOptions } from './deliver.js'
import { formatSubscriptionList, matchSeasonSubscriptions, nextWatchesFor } from './match.js'
import type { CollectionAnime, NextWatch, TrackedAnimeRef } from './match.js'
import type { TrackRequestStore } from './request.js'
import { ASK_TOKEN } from './private-chat.js'
import { normalizeAccessToken, redactSecret, safeErrorText } from './token.js'

export { ASK_TOKEN }

export const PRIVATE_CHAT_ONLY = '请在与机器人的私聊中绑定 Bangumi。群聊里发送的令牌不会被保存。'
export const ASK_BIND = '还没有绑定 Bangumi。请点「绑定」或私聊发送 /bind ，再发送 Access Token。'
export const INVALID_TOKEN = 'Bangumi 访问令牌无效或已过期，没有保存。请重新创建后再 /bind。'
export const BIND_CANCELLED = '已取消绑定。'
export const UNBOUND = '已解除 Bangumi 绑定，保存的令牌已删除。'
export const NOT_BOUND = '当前没有绑定 Bangumi。'
export const TOKEN_EXPIRED = '保存的 Bangumi 访问令牌无效或已过期。请重新 /bind。'

export type { BindingStore }

export interface SubscribeDeps {
  now?: Date
  store: BindingStore
  bangumi: BangumiUserApi
  tracked: () => Promise<TrackedAnimeRef[]>
  catchUpAnime?: () => Promise<CatchUpAnimeRow[]>
  ledger?: DeliveryLedger
  sendPrivate?: (chatId: number, text: string, options: PrivateSendOptions) => Promise<void>
  requests?: TrackRequestStore
  groupChatId?: string
}

export interface SubscriptionView {
  text: string
  untracked: CollectionAnime[]
  nextWatches: NextWatch[]
}

export interface ChatActor {
  chatType: string | undefined
  telegramUserId: number | undefined
  telegramChatId: number | undefined
}

function isPrivate(actor: ChatActor): boolean {
  return actor.chatType === 'private' && Number.isInteger(actor.telegramUserId) && Number.isInteger(actor.telegramChatId)
}

async function loadAnimeRows(deps: SubscribeDeps): Promise<CatchUpAnimeRow[]> {
  if (!deps.catchUpAnime)
    return []
  return deps.catchUpAnime()
}

async function loadMatch(deps: SubscribeDeps, binding: StoredBangumiBinding) {
  const collections: CollectionAnime[] = await deps.bangumi.collections(binding.accessToken, binding.bangumiUsername)
  const tracked = await deps.tracked()
  const animeRows = await loadAnimeRows(deps)
  const match = matchSeasonSubscriptions(collections, tracked, deps.now ?? new Date())
  return { match, tracked, animeRows }
}

export async function bindBangumi(deps: SubscribeDeps, actor: ChatActor, rawToken: string): Promise<string> {
  if (!isPrivate(actor))
    return PRIVATE_CHAT_ONLY
  const token = normalizeAccessToken(rawToken)
  if (!token)
    return ASK_TOKEN
  try {
    const me = await deps.bangumi.me(token)
    const collections = await deps.bangumi.collections(token, me.username)
    const binding: StoredBangumiBinding = {
      telegramUserId: actor.telegramUserId!,
      telegramChatId: actor.telegramChatId!,
      bangumiUserId: me.id,
      bangumiUsername: me.username,
      accessToken: token,
      boundAt: deps.now ?? new Date(),
    }
    const tracked = await deps.tracked()
    const match = matchSeasonSubscriptions(collections, tracked, deps.now ?? new Date())
    await deps.store.save(binding)
    return redactSecret(formatSubscriptionList(match, me.username, tracked, await loadAnimeRows(deps), deps.groupChatId), token)
  }
  catch (error) {
    if (error instanceof BangumiAuthError)
      return INVALID_TOKEN
    return redactSecret(`绑定失败：${safeErrorText(error, token)}`, token)
  }
}

export async function readSubscriptionView(deps: SubscribeDeps, actor: ChatActor): Promise<SubscriptionView> {
  if (!isPrivate(actor))
    return { text: PRIVATE_CHAT_ONLY, untracked: [], nextWatches: [] }
  const binding = await deps.store.get(actor.telegramUserId!)
  if (!binding)
    return { text: ASK_BIND, untracked: [], nextWatches: [] }
  try {
    const { match, tracked, animeRows } = await loadMatch(deps, binding)
    return {
      text: redactSecret(formatSubscriptionList(match, binding.bangumiUsername, tracked, animeRows, deps.groupChatId), binding.accessToken),
      untracked: match.untracked,
      nextWatches: nextWatchesFor(match, animeRows),
    }
  }
  catch (error) {
    if (error instanceof BangumiAuthError)
      return { text: TOKEN_EXPIRED, untracked: [], nextWatches: [] }
    return {
      text: redactSecret(`读取订阅失败：${safeErrorText(error, binding.accessToken)}`, binding.accessToken),
      untracked: [],
      nextWatches: [],
    }
  }
}

export async function listSubscriptions(deps: SubscribeDeps, actor: ChatActor): Promise<string> {
  return (await readSubscriptionView(deps, actor)).text
}

export async function unbindBangumi(deps: SubscribeDeps, actor: ChatActor): Promise<string> {
  if (!isPrivate(actor))
    return PRIVATE_CHAT_ONLY
  const removed = await deps.store.remove(actor.telegramUserId!)
  return removed ? UNBOUND : NOT_BOUND
}
