import type { Bot } from 'grammy'
import { catchUpBoundUser } from './catchup.js'
import { subscriptionListSendOptions } from './match.js'
import {
  BIND_CANCELLED,
  PRIVATE_CHAT_ONLY,
  bindBangumi,
  listSubscriptions,
  unbindBangumi,
} from './service.js'
import type { ChatActor, SubscribeDeps } from './service.js'
import {
  CATCH_UP_CALLBACK,
  MENU_BIND,
  MENU_CATCH_UP,
  MENU_SUBS,
  MENU_UNBIND,
  catchUpKeyboard,
  isPrivateGreeting,
  replyAskToken,
  replyPrivateStart,
} from './private-chat.js'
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

function listReplyOptions(text: string) {
  const base = subscriptionListSendOptions(text)
  if (!base)
    return undefined
  return { ...base, reply_markup: catchUpKeyboard() }
}

async function replySafe(ctx: AnimeContext, text: string, secret?: string) {
  const safe = redactSecret(text, secret)
  await ctx.reply(safe, listReplyOptions(safe))
}

async function finishBind(ctx: AnimeContext, deps: SubscribeDeps, rawToken: string) {
  const token = normalizeAccessToken(rawToken)
  const deleted = token ? await tryDeleteMessage(ctx) : true
  const reply = await bindBangumi(deps, actorFrom(ctx), token)
  await replySafe(ctx, `${reply}${token ? deletionNote(deleted) : ''}`, token)
}

async function handleBind(ctx: AnimeContext, deps: SubscribeDeps, rawArg: string) {
  ctx.session.awaitingBangumiToken = false
  ctx.session.awaitingFeedback = false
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
  ctx.session.awaitingBangumiToken = false
  ctx.session.awaitingFeedback = false
  const reply = await listSubscriptions(deps, actorFrom(ctx))
  await ctx.reply(reply, listReplyOptions(reply))
}

async function handleUnbind(ctx: AnimeContext, deps: SubscribeDeps) {
  ctx.session.awaitingBangumiToken = false
  ctx.session.awaitingFeedback = false
  const reply = await unbindBangumi(deps, actorFrom(ctx))
  await ctx.reply(reply)
}

async function handleCatchUp(ctx: AnimeContext, deps: SubscribeDeps) {
  ctx.session.awaitingBangumiToken = false
  ctx.session.awaitingFeedback = false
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
      ctx.session.awaitingBangumiToken = false
      await ctx.reply(BIND_CANCELLED)
      return
    }
    if (text.startsWith('/')) {
      await next()
      return
    }
    ctx.session.awaitingBangumiToken = false
    await finishBind(ctx, deps, text)
  })

  Logger.logSuccess('Subscribe commands registered')
}
