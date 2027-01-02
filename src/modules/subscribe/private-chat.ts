import { InlineKeyboard, Keyboard } from 'grammy'
import { clearPrivateWaits } from './private-input.js'
import { requestCallbackData } from './request.js'
import type { NextWatch } from './match.js'
import { episodeNextCallback } from '#root/modules/anime/push-text.js'
import { displayName } from '#root/modules/anime/season.js'
import type { AnimeContext } from '#root/types/index.js'

export const TOKEN_CREATE_URL = 'https://next.bgm.tv/demo/access-token'
export const MENU_BIND = '绑定'
export const MENU_SUBS = '我的订阅'
export const MENU_UNBIND = '解除绑定'
export const MENU_CATCH_UP = '补看已更新'
export const MENU_REQUEST = '请求追更'
export const MENU_SEARCH = '搜索番剧'
export const CATCH_UP_CALLBACK = 'catchup-updated'
export const CREATE_TOKEN_BUTTON = '创建 Access Token'

export const PRIVATE_START = [
  '你好。绑定 Bangumi 后，你想看或在看的本季动画有新一集时，我会把原视频链接发到这个私聊。',
  '',
  '点下方「绑定」，或发送 /bind。',
  '查看订阅用「我的订阅」或 /subs。',
  '解除绑定用「解除绑定」或 /unbind。',
  '搜索番剧简介用「搜索番剧」或 /search。',
].join('\n')

export const ASK_TOKEN = [
  '请按下面步骤绑定 Bangumi：',
  '1. 点「创建 Access Token」打开 Bangumi',
  '2. 权限勾选「获取用户收藏」（read:collection）和「修改用户收藏」（write:collection）',
  '3. 创建后把 Access Token 发到这里',
  '已有只读令牌仍可用于 /subs 和推送。标记看过需要写入权限，请重新 /bind。',
  '发送 /exit 取消。',
].join('\n')

const GREETINGS = new Set(['hi', 'hello', 'hey', '你好', '您好', 'こんにちは'])

export function privateMenuKeyboard() {
  return new Keyboard()
    .text(MENU_BIND)
    .text(MENU_SUBS)
    .text(MENU_UNBIND)
    .row()
    .text(MENU_SEARCH)
    .resized()
    .persistent()
}

export function bindTokenKeyboard() {
  return new InlineKeyboard().url(CREATE_TOKEN_BUTTON, TOKEN_CREATE_URL)
}

export function nextWatchButtonLabel(title: string, episodeNum: number): string {
  const name = title.trim()
  const label = name ? `▶️ 看《${name}》第 ${episodeNum} 集` : `▶️ 看第 ${episodeNum} 集`
  return label.slice(0, 64)
}

export function subscriptionListKeyboard(
  untracked: { id: number, name?: string, name_cn?: string }[],
  nextWatches: NextWatch[] = [],
) {
  const keyboard = new InlineKeyboard().text(MENU_CATCH_UP, CATCH_UP_CALLBACK)
  for (const watch of nextWatches)
    keyboard.row().text(nextWatchButtonLabel(watch.title, watch.episodeNum), episodeNextCallback(watch.episodeId))
  for (const item of untracked) {
    const title = displayName(item)
    const label = title ? `${MENU_REQUEST}：${title}` : MENU_REQUEST
    keyboard.row().text(label.slice(0, 64), requestCallbackData(item.id))
  }
  return keyboard
}

export function isPrivateGreeting(text: string): boolean {
  const trimmed = text.trim().replace(/[!！.。~～]+$/u, '').trim()
  return GREETINGS.has(trimmed) || GREETINGS.has(trimmed.toLowerCase())
}

export async function replyPrivateStart(ctx: AnimeContext) {
  clearPrivateWaits(ctx.session)
  await ctx.reply(PRIVATE_START, { reply_markup: privateMenuKeyboard() })
}

export async function replyAskToken(ctx: AnimeContext) {
  await ctx.reply(ASK_TOKEN, { reply_markup: bindTokenKeyboard() })
}

export async function handleStart(ctx: AnimeContext, groupWelcome: () => string) {
  if (ctx.chat?.type === 'private') {
    await replyPrivateStart(ctx)
    return
  }
  await ctx.reply(groupWelcome())
}
