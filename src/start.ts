import { rmSync, writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { Bot } from 'grammy'
import 'dotenv/config'
import { run } from '@grammyjs/runner'
import { apiThrottler } from '@grammyjs/transformer-throttler'
import { autoRetry } from '@grammyjs/auto-retry'
import { SocksProxyAgent } from 'socks-proxy-agent'
import Logger from './utils/logger.js'
import db from './databases/store.js'
import { init } from './bot/index.js'
import { runnerOptions } from './bot/runner-options.js'
import { activeJobs } from './modules/crons/jobs.js'
import type { AnimeContext } from './types/index.js'
import { connectMongodb } from './utils/mongodb.js'
import { config } from '@/config/index.js'
import throttlerConfig from '#root/config/throttler.js'

const botToken = config.botToken

const throttler = apiThrottler(throttlerConfig)

const socksAgent = config.proxyAddress ? new SocksProxyAgent(config.proxyAddress!) : false

try {
  const readyFile = process.env.AFANIME_READY_FILE
  if (readyFile)
    rmSync(readyFile, { force: true })
  if (!db.bot) {
    db.bot = new Bot<AnimeContext>(botToken, {
      client: {
        baseFetchConfig: {
          agent: socksAgent,
        },
      },
    })
  }
  await connectMongodb()
  db.bot.api.config.use(throttler)
  db.bot.api.config.use(autoRetry())
  await init()
  let ready = false
  db.bot.api.config.use(async (prev, method, payload, signal) => {
    const response = await prev(method, payload, signal)
    if (!ready && method === 'getUpdates' && response.ok) {
      if (readyFile)
        writeFileSync(readyFile, '')
      ready = true
      Logger.logSuccess('Bot polling ready')
    }
    return response
  })

  const runner = run(db.bot, runnerOptions)
  const stop = () => {
    for (const job of db.cronInstance!)
      job.stop()
    void runner.stop()
  }
  process.once('SIGTERM', stop)
  process.once('SIGINT', stop)
  await runner.task()
  // The runner's fetch loop can finish before concurrent middleware returns.
  while (runner.size() > 0)
    await delay(100)
  await Promise.allSettled(activeJobs)
  process.exit(0)
}
catch (error) {
  Logger.logError(String(error))
  process.exit(1)
}
