import { STATUS } from '../../types/index.js'
import type { PushItem, PushPending } from './plan.js'

export function progressAfterSend(pending: PushPending, item: PushItem, groupMessageId?: number) {
  const episodes = pending.episodes.map(episode => ({ ...episode }))
  const index = item.pushEpisodeNum - pending.eps
  if (index >= 0 && episodes[index]) {
    const slot = {
      ...episodes[index],
      videoLink: item.link,
      pushed: true,
    }
    if (typeof groupMessageId === 'number' && Number.isInteger(groupMessageId) && groupMessageId > 0)
      slot.groupMessageId = groupMessageId
    episodes[index] = slot
  }
  // 完结 only when this send is the season finale. The planner stops at the first
  // hole, so a later file cannot be sent — or complete the season — while a gap
  // sits between it and the cursor. Episodes already behind current_episode are
  // not rechecked here.
  const fillsSeason = item.pushEpisodeNum === pending.maxInNEP
    && pending.maxInNEP - pending.eps + 1 === pending.totalEpisodes
  return {
    episodes,
    current_episode: item.pushEpisodeNum,
    last_episode: pending.maxInNEP,
    status: fillsSeason ? STATUS.COMPLETED : STATUS.AIRED,
  }
}
