import store from '#root/databases/store.js'
import Logger from '#root/utils/logger.js'
import { config } from '#root/config/index.js'

const { groupChatID } = config

function sendAdminNotice(message: string, otherConfig?: any) {
  const { bot } = store
  if (bot && groupChatID)
    return bot.api.sendMessage(groupChatID, message, otherConfig)

  Logger.logError('FATAL: Bot is not initialized or env file not found, cannot send message')
}

export default class BotLogger {
  static sendServerMessage = (message: string, otherConfig?: any): void => {
    const pending = sendAdminNotice(message, otherConfig)
    if (pending)
      void pending.catch(error => Logger.logError(`Admin notice failed: ${error}`))
  }

  static sendServerMessageAsync = (message: string, otherConfig?: any, getInstance: boolean = false): Promise<any> | void => {
    const pending = sendAdminNotice(message, otherConfig)
    if (!pending)
      return
    if (!getInstance) {
      void pending.catch(error => Logger.logError(`Admin notice failed: ${error}`))
      return
    }
    return pending
  }

  static sentMessageId(sent: unknown): number | undefined {
    const messageId = Number((sent as { message_id?: unknown } | undefined)?.message_id)
    if (!Number.isInteger(messageId) || messageId <= 0)
      return undefined
    return messageId
  }
}
