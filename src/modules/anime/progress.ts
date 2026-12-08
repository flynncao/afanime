import { STATUS } from '../../types/index.js'
import type { PushItem, PushPending } from './plan.js'

export function progressAfterSend(pending: PushPending, item: PushItem) {
  const episodes = pending.episodes.map(episode => ({ ...episode }))
  const index = item.pushEpisodeNum - pending.eps
  if (index >= 0 && episodes[index]) {
    episodes[index] = {
      ...episodes[index],
      videoLink: item.link,
      pushed: true,
    }
  }
  const fillsSeason = item.pushEpisodeNum === pending.maxInNEP
    && pending.maxInNEP - pending.eps + 1 === pending.totalEpisodes
  return {
    episodes,
    current_episode: item.pushEpisodeNum,
    last_episode: pending.maxInNEP,
    status: fillsSeason ? STATUS.COMPLETED : STATUS.AIRED,
  }
}
