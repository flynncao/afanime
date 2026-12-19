export function episodePushText(link: string, episodeId: number): string {
  return `原视频：${link}\n评论区：https://bangumi.tv/ep/${episodeId}`
}
