import type { Bot } from 'grammy'
import { catchUpBoundUser } from './catchup.js'
import { SUBSCRIPTION_LIST_PREFIX, subscriptionListSendOptions } from './match.js'
import { parseRequestCallback, requestTrackUpdate } from './request.js'
import {
  BIND_CANCELLED,
  PRIVATE_CHAT_ONLY,
  bindBangumi,
  readSubscriptionView,
  unbindBangumi,
} from './service.js'
import type { ChatActor, SubscribeDeps } from './service.js'
import type { CollectionAnime, NextWatch } from './match.js'
import {
  CATCH_UP_CALLBACK,
  MENU_BIND,
  MENU_CATCH_UP,
  MENU_SUBS,
  MENU_UNBIND,
  isPrivateGreeting,
  replyAskToken,
  replyPrivateStart,
  subscriptionListKeyboard,
} from './private-chat.js'
import {
  handleNextWatchCallback,
  handleWatchedCallback,
  isWatchedDoneCallback,
  parseNextCallback,
  parseWatchedCallback,
} from './watch.js'
import { clearPrivateWaits } from './private-input.js'
import { looksLikeAccessToken, normalizeAccessToken, redactSecret } from './token.js'
import type { AnimeContext } from '#root/types/index.js'
import Logger from '#root/utils/logger.js'

function actorFrom(ctx: AnimeContext): ChatActor {
  return {
    chatType: ctx.chat?.type,
    telegramUserId: ctx.from?.id,
    telegramChatId: ctx.chat?.id,
  }
}

async function tryDeleteMessage(ctx: AnimeContext): Promise<boolean> {
  try {
    await ctx.deleteMessage()
    return true
  }
  catch {
    return false
  }
}

function deletionNote(deleted: boolean): string {
  return deleted ? '' : '\n请删除刚才包含令牌的消息。'
}

function listReplyOptions(text: string, untracked: CollectionAnime[] = [], nextWatches: NextWatch[] = []) {
  const base = subscriptionListSendOptions(text)
  if (!base)
    return undefined
  return { ...base, reply_markup: subscriptionListKeyboard(untracked, nextWatches) }
}

async function replySafe(
  ctx: AnimeContext,
  text: string,
  secret?: string,
  untracked: CollectionAnime[] = [],
  nextWatches: NextWatch[] = [],
) {
  const safe = redactSecret(text, secret)
  await ctx.reply(safe, listReplyOptions(text, untracked, nextWatches) ?? listReplyOptions(safe, untracked, nextWatches))
}

async function finishBind(ctx: AnimeContext, deps: SubscribeDeps, rawToken: string) {
  const token = normalizeAccessToken(rawToken)
  const deleted = token ? await tryDeleteMessage(ctx) : true
  const reply = await bindBangumi(deps, actorFrom(ctx), token)
  const view = reply.startsWith(SUBSCRIPTION_LIST_PREFIX)
    ? await readSubscriptionView(deps, actorFrom(ctx))
    : { untracked: [] as CollectionAnime[], nextWatches: [] as NextWatch[] }
  await replySafe(ctx, `${reply}${token ? deletionNote(deleted) : ''}`, token, view.untracked, view.nextWatches)
}

async function handleBind(ctx: AnimeContext, deps: SubscribeDeps, rawArg: string) {
  clearPrivateWaits(ctx.session)
  if (ctx.chat?.type !== 'private') {
    const arg = normalizeAccessToken(rawArg)
    if (arg)
      await tryDeleteMessage(ctx)
    await replySafe(ctx, PRIVATE_CHAT_ONLY, arg)
    return
  }
  const arg = normalizeAccessToken(rawArg)
  if (!arg) {
    ctx.session.awaitingBangumiToken = true
    await replyAskToken(ctx)
    return
  }
  await finishBind(ctx, deps, arg)
}

async function handleSubs(ctx: AnimeContext, deps: SubscribeDeps) {
  clearPrivateWaits(ctx.session)
  const view = await readSubscriptionView(deps, actorFrom(ctx))
  await ctx.reply(view.text, listReplyOptions(view.text, view.untracked, view.nextWatches))
}

async function handleTrackRequest(ctx: AnimeContext, deps: SubscribeDeps, subjectId: number) {
  clearPrivateWaits(ctx.session)
  const reply = await requestTrackUpdate(deps, actorFrom(ctx), subjectId)
  await ctx.reply(reply)
}

async function handleUnbind(ctx: AnimeContext, deps: SubscribeDeps) {
  clearPrivateWaits(ctx.session)
  const reply = await unbindBangumi(deps, actorFrom(ctx))
  await ctx.reply(reply)
}

async function handleCatchUp(ctx: AnimeContext, deps: SubscribeDeps) {
  clearPrivateWaits(ctx.session)
  const reply = await catchUpBoundUser(deps, actorFrom(ctx))
  if (reply)
    await ctx.reply(reply)
}

export function registerSubscribeCommands(bot: Bot<AnimeContext>, deps: SubscribeDeps) {
  bot.command('bind', async (ctx) => {
    await handleBind(ctx, deps, String(ctx.match ?? ''))
  })

  bot.command('subs', async (ctx) => {
    await handleSubs(ctx, deps)
  })

  bot.command('unbind', async (ctx) => {
    await handleUnbind(ctx, deps)
  })

  bot.callbackQuery(CATCH_UP_CALLBACK, async (ctx) => {
    await ctx.answerCallbackQuery()
    await handleCatchUp(ctx, deps)
  })

  bot.callbackQuery(/^track-req:\d+$/, async (ctx) => {
    await ctx.answerCallbackQuery()
    const subjectId = parseRequestCallback(ctx.callbackQuery.data)
    if (subjectId)
      await handleTrackRequest(ctx, deps, subjectId)
  })

  bot.callbackQuery(/^ep-next:\d+$/, async (ctx) => {
    const episodeId = parseNextCallback(ctx.callbackQuery.data)
    if (!episodeId) {
      await ctx.answerCallbackQuery()
      return
    }
    await handleNextWatchCallback(ctx, deps, actorFrom(ctx), episodeId)
  })

  bot.callbackQuery(/^ep-watched:\d+$/, async (ctx) => {
    const episodeId = parseWatchedCallback(ctx.callbackQuery.data)
    if (!episodeId) {
      await ctx.answerCallbackQuery()
      return
    }
    await handleWatchedCallback(ctx, deps, episodeId)
  })

  bot.callbackQuery('ep-watched-done', async (ctx) => {
    if (isWatchedDoneCallback(ctx.callbackQuery.data))
      await ctx.answerCallbackQuery()
  })

  bot.on('message:text', async (ctx, next) => {
    const text = ctx.message.text
    if (ctx.chat?.type !== 'private') {
      if (looksLikeAccessToken(text)) {
        try {
          await deps.bangumi.me(normalizeAccessToken(text))
          await tryDeleteMessage(ctx)
          await replySafe(ctx, PRIVATE_CHAT_ONLY, normalizeAccessToken(text))
        }
        catch {
        }
      }
      await next()
      return
    }
    const trimmed = text.trim()
    if (trimmed === MENU_BIND) {
      await handleBind(ctx, deps, '')
      return
    }
    if (trimmed === MENU_SUBS) {
      await handleSubs(ctx, deps)
      return
    }
    if (trimmed === MENU_UNBIND) {
      await handleUnbind(ctx, deps)
      return
    }
    if (trimmed === MENU_CATCH_UP) {
      await handleCatchUp(ctx, deps)
      return
    }
    if (!ctx.session.awaitingBangumiToken) {
      if (isPrivateGreeting(text) && !ctx.session.awaitingFeedback) {
        await replyPrivateStart(ctx)
        return
      }
      await next()
      return
    }
    if (text === '/exit') {
      clearPrivateWaits(ctx.session)
      await ctx.reply(BIND_CANCELLED)
      return
    }
    if (text.startsWith('/')) {
      await next()
      return
    }
    clearPrivateWaits(ctx.session)
    await finishBind(ctx, deps, text)
  })

  Logger.logSuccess('Subscribe commands registered')
}
