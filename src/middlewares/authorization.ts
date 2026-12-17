import type { Context, NextFunction } from 'grammy'
import { config } from '@/config/index.js'
/** Measures the response time of the bot, and logs it to `console` */
const restrictedCommands = ['dashboard', 'settings', 'info', 'create', 'dailytask', 'getid', 'meta', 'dailytask', 'weeklytask', 'cron', 'relation', 'season']
export default async function authorization(
  ctx: Context,
  next: NextFunction,
): Promise<void> {
  let isAuthorized = true
  if (ctx.message) {
    const senderId = ctx.message.from?.id
    const message = ctx.message.text
    const command = message?.trim().split(/\s+/)[0]?.replace(/^\//, '').split('@')[0]
    if (command && restrictedCommands.includes(command)) {
      if (config.adminChatIDs && !config.adminChatIDs.includes(String(senderId ?? ''))) {
        isAuthorized = false
      }
    }
  }
  if (!isAuthorized) {
    ctx.reply('权限不足，请联系管理员！')
    return undefined
  }
  await next()
}
