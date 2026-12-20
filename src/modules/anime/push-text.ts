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
): string {
  return [
    `📺 <b>${escapeHtml(title)} 第 ${episodeNum} 集</b>`,
    `▶️ <a href="${escapeHtml(link)}">原视频</a>`,
    `💬 <a href="https://bangumi.tv/ep/${episodeId}">评论区</a>`,
  ].join('\n')
}

export function privateEpisodeSendOptions(link: string) {
  return {
    parse_mode: 'HTML' as const,
    link_preview_options: {
      url: link,
      show_above_text: true as const,
    },
  }
}
