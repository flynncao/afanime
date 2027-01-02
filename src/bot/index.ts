import { GrammyError, HttpError } from 'grammy'
import 'dotenv/config'
import { ZonedDateTime } from '@js-joda/core'
import db from '../databases/store.js'
import registerCommandHandler from './command-handler.js'
import { publishBotCommands } from './publish-commands.js'
import Logger from '#root/utils/logger.js'
import { createAllConversations } from '#root/middlewares/conversation.js'
import { createAllMenus } from '#root/middlewares/menu.js'
import registerCriticalMiddlewares from '#root/middlewares/index.js'
import { initCrons } from '#root/modules/crons/index.js'
import { registerSubscribeCommands } from '#root/modules/subscribe/commands.js'
import { productionSubscribeDeps } from '#root/modules/subscribe/runtime.js'
import { registerFeedbackCommands } from '#root/modules/feedback/commands.js'
import { registerSearchCommands } from '#root/modules/search/commands.js'
import { productionSearchDeps } from '#root/modules/search/runtime.js'
import { config } from '#root/config/index.js'

export async function init() {
  const bot = db.bot
  if (!bot)
    throw new Error('Bot is not initialized')
  registerCriticalMiddlewares()
  createAllConversations()
  await createAllMenus()
  registerCommandHandler()
  registerSearchCommands(bot, productionSearchDeps())
  registerSubscribeCommands(bot, productionSubscribeDeps())
  registerFeedbackCommands(bot, { dir: config.feedbackDir })
  await publishBotCommands(bot.api, config.adminChatIDs ?? [], config.groupChatID)
  db.clock ??= ZonedDateTime
  await db.AT.initRelations()
  await initCrons()
  bot.catch((err) => {
    const ctx = err.ctx
    Logger.logError(`Error while handling update ${ctx.update.update_id}:`)
    const e = err.error
    if (e instanceof GrammyError)
      Logger.logError('Error in request:', e.description)
    else if (e instanceof HttpError)
      Logger.logError('Could not contact Telegram:', e)
    else
      Logger.logError('Unknown error:', e)
  })
}
