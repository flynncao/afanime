import type { PushItem } from './plan.js'

export async function sendPushList(
  list: PushItem[],
  send: (item: PushItem) => Promise<void>,
  commit: (item: PushItem) => Promise<void>,
): Promise<{ sent: number, error: unknown | null }> {
  let sent = 0
  for (const item of list) {
    if (!item.link)
      continue
    try {
      await send(item)
    }
    catch (error) {
      return { sent, error }
    }
    await commit(item)
    sent++
  }
  return { sent, error: null }
}
