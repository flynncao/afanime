import 'dotenv/config'
import { instantiateJobs } from './jobs.js'
import db from '#root/databases/store.js'
import Logger from '#root/utils/logger.js'

export async function initCrons() {
  db.cronInstance = await instantiateJobs()
  for (const job of db.cronInstance) {
    if (job.enabled)
      job.start()
  }
  Logger.logSuccess('Crons initialized')
}
