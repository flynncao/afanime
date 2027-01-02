import type { SessionData } from '#root/types/index.js'

export function clearPrivateWaits(session: SessionData) {
  session.awaitingBangumiToken = false
  session.awaitingFeedback = false
  session.awaitingSearch = false
}
