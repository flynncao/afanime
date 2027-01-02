import { InlineKeyboard } from 'grammy'

export const EP_WATCHED_PREFIX = 'ep-watched:'
export const EP_WATCHED_DONE = 'ep-watched-done'
export const EP_NEXT_PREFIX = 'ep-next:'

export function episodePushText(link: string, episodeId: number): string {
  return `原视频：${link}\n评论区：https://bangumi.tv/ep/${episodeId}`
}

export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

export function privateEpisodePushText(
  title: string,
  episodeNum: number,
  link: string,
  episodeId: number,
  subjectId: number,
): string {
  const name = title.trim()
  const heading = name
    ? `<a href="https://bgm.tv/subject/${subjectId}">${escapeHtml(name)}</a> 第 ${episodeNum} 集`
    : `第 ${episodeNum} 集`
  return [
    `📺 <b>${heading}</b>`,
    `▶️ <a href="${escapeHtml(link)}">原视频</a>`,
    `💬 <a href="https://bangumi.tv/ep/${episodeId}">评论区</a>`,
  ].join('\n')
}

export function episodeWatchedCallback(episodeId: number): string {
  return `${EP_WATCHED_PREFIX}${episodeId}`
}

export function episodeNextCallback(episodeId: number): string {
  return `${EP_NEXT_PREFIX}${episodeId}`
}

export function parseEpisodeCallback(data: string | undefined, prefix: string): number | null {
  if (!data?.startsWith(prefix))
    return null
  const episodeId = Number(data.slice(prefix.length))
  if (!Number.isInteger(episodeId) || episodeId <= 0)
    return null
  return episodeId
}

export function episodeWatchedLabel(episodeNum: number): string {
  return `✅ 标记第 ${episodeNum} 集看过`
}

export function episodeWatchedKeyboard(episodeId: number, episodeNum: number) {
  return new InlineKeyboard().text(episodeWatchedLabel(episodeNum), episodeWatchedCallback(episodeId))
}

export function episodeWatchedDoneKeyboard() {
  return new InlineKeyboard().text('✅ 已标记看过', EP_WATCHED_DONE)
}

export function privateEpisodeSendOptions(link: string, episodeId: number, episodeNum: number) {
  return {
    parse_mode: 'HTML' as const,
    link_preview_options: {
      url: link,
      show_above_text: true as const,
    },
    reply_markup: episodeWatchedKeyboard(episodeId, episodeNum),
  }
}

export function groupEpisodeSendOptions(episodeId: number, episodeNum: number, threadId?: number) {
  return {
    message_thread_id: threadId,
    parse_mode: 'HTML' as const,
    reply_markup: episodeWatchedKeyboard(episodeId, episodeNum),
  }
}
