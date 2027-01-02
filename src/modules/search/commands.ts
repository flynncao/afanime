import { InlineKeyboard } from 'grammy'
import type { Bot } from 'grammy'
import {
  SEARCH_LIMIT,
  formatSubjectCard,
  hitButtonLabel,
  hitsFromSearch,
  parseSearchCallback,
  searchCallbackData,
  subjectFromInfo,
} from './card.js'
import type { SearchHit, TrackStatus } from './card.js'
import { MENU_BIND, MENU_SEARCH, MENU_SUBS, MENU_UNBIND } from '#root/modules/subscribe/private-chat.js'
import { clearPrivateWaits } from '#root/modules/subscribe/private-input.js'
import { looksLikeAccessToken } from '#root/modules/subscribe/token.js'
import type { AnimeContext } from '#root/types/index.js'
import Logger from '#root/utils/logger.js'

export const ASK_SEARCH = '请发送要搜索的番剧名称。发送 /exit 取消。'
export const SEARCH_CANCELLED = '已取消搜索。'
export const SEARCH_EMPTY = '请发送番剧名称。'
export const SEARCH_NONE = '没有找到相关动画。'
export const SEARCH_FAILED = '搜索失败，请稍后再试。'
export const SEARCH_PRIVATE_ONLY = '请在与机器人的私聊中搜索番剧。'
export const SEARCH_TOKEN = '这不像番剧名。请发送番剧名称，或 /exit 取消。'
export const SEARCH_MISSING = '没有找到这部动画。'
export const SEARCH_PICK = '找到这些动画，点选查看简介：'

export interface SearchDeps {
  search: (keyword: string) => Promise<{ data?: unknown } | null | undefined>
  subject: (id: number) => Promise<unknown>
  track: (id: number) => Promise<TrackStatus>
  bound: (telegramUserId: number) => Promise<boolean>
}

function isPrivate(ctx: AnimeContext): boolean {
  return ctx.chat?.type === 'private'
}

function resultsKeyboard(hits: SearchHit[]) {
  const keyboard = new InlineKeyboard()
  for (const [index, hit] of hits.entries()) {
    if (index > 0)
      keyboard.row()
    keyboard.text(hitButtonLabel(hit), searchCallbackData(hit.id))
  }
  return keyboard
}

async function promptSearch(ctx: AnimeContext) {
  clearPrivateWaits(ctx.session)
  ctx.session.awaitingSearch = true
  await ctx.reply(ASK_SEARCH)
}

async function runSearch(ctx: AnimeContext, deps: SearchDeps, raw: string) {
  clearPrivateWaits(ctx.session)
  const keyword = raw.trim()
  if (!keyword) {
    await ctx.reply(SEARCH_EMPTY)
    return
  }
  if (looksLikeAccessToken(keyword)) {
    await ctx.reply(SEARCH_TOKEN)
    return
  }
  try {
    const body = await deps.search(keyword)
    const hits = hitsFromSearch(body, SEARCH_LIMIT)
    if (hits.length === 0) {
      await ctx.reply(SEARCH_NONE)
      return
    }
    await ctx.reply(SEARCH_PICK, { reply_markup: resultsKeyboard(hits) })
  }
  catch {
    Logger.logError('Bangumi subject search failed')
    await ctx.reply(SEARCH_FAILED)
  }
}

async function showSubject(ctx: AnimeContext, deps: SearchDeps, id: number) {
  const userId = ctx.from?.id
  try {
    const raw = await deps.subject(id)
    const card = subjectFromInfo(raw)
    if (!card) {
      await ctx.reply(SEARCH_MISSING)
      return
    }
    const status = await deps.track(id)
    const bound = Number.isInteger(userId) ? await deps.bound(userId!) : false
    await ctx.reply(formatSubjectCard(card, status, bound), { parse_mode: 'HTML' })
  }
  catch {
    Logger.logError('Bangumi subject lookup failed')
    await ctx.reply(SEARCH_FAILED)
  }
}

export function registerSearchCommands(bot: Bot<AnimeContext>, deps: SearchDeps) {
  bot.command('search', async (ctx) => {
    if (!isPrivate(ctx)) {
      await ctx.reply(SEARCH_PRIVATE_ONLY)
      return
    }
    const keyword = String(ctx.match ?? '').trim()
    if (!keyword) {
      await promptSearch(ctx)
      return
    }
    await runSearch(ctx, deps, keyword)
  })

  bot.callbackQuery(/^search-sub:\d+$/, async (ctx) => {
    await ctx.answerCallbackQuery()
    if (!isPrivate(ctx)) {
      await ctx.reply(SEARCH_PRIVATE_ONLY)
      return
    }
    const id = parseSearchCallback(ctx.callbackQuery.data)
    if (!id) {
      await ctx.reply(SEARCH_MISSING)
      return
    }
    await showSubject(ctx, deps, id)
  })

  bot.on('message:text', async (ctx, next) => {
    if (!isPrivate(ctx)) {
      await next()
      return
    }
    const text = ctx.message.text
    const trimmed = text.trim()
    if (trimmed === MENU_SEARCH) {
      await promptSearch(ctx)
      return
    }
    if (!ctx.session.awaitingSearch) {
      await next()
      return
    }
    if (text === '/exit') {
      clearPrivateWaits(ctx.session)
      await ctx.reply(SEARCH_CANCELLED)
      return
    }
    if (text.startsWith('/')) {
      await next()
      return
    }
    if (trimmed === MENU_BIND || trimmed === MENU_SUBS || trimmed === MENU_UNBIND) {
      await next()
      return
    }
    await runSearch(ctx, deps, text)
  })

  Logger.logSuccess('Search commands registered')
}
