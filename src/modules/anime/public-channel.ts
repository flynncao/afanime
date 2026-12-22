export const NEP_CHANNEL_ID = -1001216816802
export const ANI_CHANNEL_ID = -1001308315775

const PUBLIC_CHANNEL_IDS = new Set([NEP_CHANNEL_ID, ANI_CHANNEL_ID])
const PRIVATE_TELEGRAM_LINK = /(?:^|\/\/)(?:t\.me|telegram\.me)\/c\//i
const PUBLIC_TELEGRAM_LINK = /^https?:\/\/(?:t\.me|telegram\.me)\/(?:AnimeNep|channel_ani)(?:\/|$)/i

export function isPublicEpisodeHit(hit: { channel_id?: number, link?: string }): boolean {
  const link = hit.link || ''
  if (!link || PRIVATE_TELEGRAM_LINK.test(link) || !PUBLIC_TELEGRAM_LINK.test(link))
    return false
  if (typeof hit.channel_id === 'number' && !PUBLIC_CHANNEL_IDS.has(hit.channel_id))
    return false
  return true
}
