import type { Command } from '#root/types/index.js'
import { adminCommandList, userCommandList } from '#root/constants/index.js'

export interface CommandPublisher {
  setMyCommands: (
    commands: readonly Command[],
    other?: { scope?: { type: 'chat', chat_id: number } | { type: 'chat_member', chat_id: number, user_id: number } },
  ) => Promise<unknown>
}

export function publishedAdminCommands(): Command[] {
  return [...userCommandList, ...adminCommandList]
}

function parseChatId(value: string): number | undefined {
  const chatId = Number(value)
  if (!Number.isSafeInteger(chatId))
    return undefined
  return chatId
}

export async function publishBotCommands(
  api: CommandPublisher,
  adminChatIDs: readonly string[] = [],
  groupChatID = '',
): Promise<void> {
  await api.setMyCommands(userCommandList)
  const adminCommands = publishedAdminCommands()
  const groupChatId = parseChatId(groupChatID)
  for (const adminChatID of adminChatIDs) {
    const adminId = parseChatId(adminChatID)
    if (adminId === undefined)
      continue
    await api.setMyCommands(adminCommands, {
      scope: { type: 'chat', chat_id: adminId },
    })
    if (groupChatId === undefined)
      continue
    await api.setMyCommands(adminCommands, {
      scope: { type: 'chat_member', chat_id: groupChatId, user_id: adminId },
    })
  }
}
