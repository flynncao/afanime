import type { Bot } from 'grammy'
import { appendFeedback, displayNameFrom } from './store.js'
import { clearPrivateWaits } from '#root/modules/subscribe/private-input.js'
import type { AnimeContext } from '#root/types/index.js'
import Logger from '#root/utils/logger.js'

export const ASK_FEEDBACK = '请发送要反馈的内容。'
export const FEEDBACK_RECEIVED = '已收到反馈。'
export const FEEDBACK_PRIVATE_ONLY = '请在与机器人的私聊中发送 /feedback。'

export interface FeedbackDeps {
  dir: string
  now?: () => Date
}

async function storeAndReply(ctx: AnimeContext, deps: FeedbackDeps, text: string) {
  const from = ctx.from
  if (!from)
    return
  await appendFeedback(deps.dir, {
    at: deps.now?.() ?? new Date(),
    telegramUserId: from.id,
    displayName: displayNameFrom(from),
    username: from.username,
    text,
  })
  await ctx.reply(FEEDBACK_RECEIVED)
}

export function registerFeedbackCommands(bot: Bot<AnimeContext>, deps: FeedbackDeps) {
  bot.command('feedback', async (ctx) => {
    if (ctx.chat?.type !== 'private') {
      await ctx.reply(FEEDBACK_PRIVATE_ONLY)
      return
    }
    clearPrivateWaits(ctx.session)
    const text = String(ctx.match ?? '').trim()
    if (!text) {
      ctx.session.awaitingFeedback = true
      await ctx.reply(ASK_FEEDBACK)
      return
    }
    await storeAndReply(ctx, deps, text)
  })

  bot.on('message:text', async (ctx, next) => {
    if (ctx.chat?.type !== 'private' || !ctx.session.awaitingFeedback) {
      await next()
      return
    }
    if (ctx.session.awaitingBangumiToken) {
      await next()
      return
    }
    const text = ctx.message.text
    if (text.startsWith('/')) {
      clearPrivateWaits(ctx.session)
      await next()
      return
    }
    clearPrivateWaits(ctx.session)
    await storeAndReply(ctx, deps, text)
  })

  Logger.logSuccess('Feedback commands registered')
}
