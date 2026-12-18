import { CronJob, CronTime } from 'cron'
import 'dotenv/config'
import moment from 'moment'
import { executeAnimeEpisodeInfoTaskInOrder } from '../anime/task.js'
import { fetchAndUpdateAnimeMetaInfo } from '../anime/index.js'
import { handleAnimeResolve } from '../anime/event.js'
import displayWeeklyScheduleFromRealsearch from '../realsearch/index.js'
import { updateEachAnime } from './update-loop.js'
import { BUILTIN_CRONS, resolveCronJobs } from './seed.js'
import { formatProvisionReport, runSeasonalProvision } from '#root/modules/anime/provision.js'
import BotLogger from '#root/bot/logger.js'

import { readAnimes } from '#root/models/Anime.js'
import store from '#root/databases/store.js'
import type { AnimeContext } from '#root/types/index.js'
import { CronModel, readCrons } from '#root/models/Cron.js'
import Logger from '#root/utils/logger.js'

const locale = 'Asia/Shanghai'

interface IAnimeJob {
  name: string
  schedule: string
  handler: () => void
  instance: CronJob
  enabled: boolean
}

export class AnimeJob extends CronJob {
  name: string
  schedule: string
  handler: () => void
  instance: CronJob
  enabled: boolean

  constructor(name: string, schedule: string, handler: () => void, enabled: boolean) {
    super(schedule, handler, null, false, locale)
    this.name = name
    this.schedule = schedule
    this.handler = handler
    this.enabled = enabled
    this.instance = new CronJob(schedule, handler, null, false, locale)
  }

  start() {
    this.instance.start()
  }

  stop() {
    this.instance.stop()
  }

  restart() {
    this.instance.stop()
    this.instance.start()
  }

  setName(name: string) {
    this.name = name
  }

  setTime(time: CronTime) {
    this.instance.setTime(time)
  }

  setEnabled(enabled: boolean) {
    this.enabled = enabled
  }
}

function optionalMessenger(msg: string, ctx?: AnimeContext, otherConfig: { message_thread_id?: number } = {}): any {
  return ctx ? ctx.reply(msg, otherConfig) : BotLogger.sendServerMessageAsync(msg, otherConfig, true)
}

export function updateAnimeLibraryEpisodesInfo(ctx?: AnimeContext) {
  const formattedDate = moment().format('YYYY-MM-DD HH:mm:ss')
  displayWeeklyScheduleFromRealsearch(moment().day())
  BotLogger.sendServerMessageAsync(`现在是${formattedDate}！拉取动画仓库中～`, {}, true)!.then(() => {
    readAnimes().then(async (res) => {
      const activeAnimes = res.filter(item => item.status === 1)
      const inactiveAnimeNum = res.length - activeAnimes.length
      const willUpdateAnimeNum = await updateEachAnime(activeAnimes, async (anime) => {
        store.AT.ensure(anime.id, anime.threadID, anime.name_cn)
        const actions = await executeAnimeEpisodeInfoTaskInOrder(anime.id, anime.name_cn)
        const callback = actions.split('#')[1]
        if (callback === 'error')
          throw new Error(actions)
        return handleAnimeResolve(actions, undefined)
      }, (anime, error) => {
        const errMsg = `❗动画 ${anime.id}（${anime.name_cn}）推送失败：${error}`
        Logger.logError(errMsg)
        BotLogger.sendServerMessageAsync(errMsg)
      })
      const msg = `${willUpdateAnimeNum}部动画推送中，有${activeAnimes.length - willUpdateAnimeNum}部动画无需更新，有${inactiveAnimeNum}部动画已归档或者放送结束`
      if (ctx) {
        await ctx.reply(msg)
      }
      BotLogger.sendServerMessageAsync(msg)
    })
  })
}

export function updateAnimeLibraryMetaInfo(ctx?: AnimeContext) {
  const formattedDate = moment().format('YYYY-MM-DD HH:mm:ss')
  optionalMessenger(`现在是${formattedDate}！拉取动画元信息中～`, undefined, {}).then(() => {
    readAnimes().then(async (res) => {
      let success = 0
      let total = res.length
      for (const anime of res) {
        if (anime.status === 2 || anime.status === 3) {
          // skip completed or archived anime
          total--
          continue
        }
        const actions = (await fetchAndUpdateAnimeMetaInfo(anime.id)).split('#')
        if (actions[0] === 'error') {
          BotLogger.sendServerMessageAsync(`❗${actions[1]}`, undefined, true)
        }
        else {
          success += 1
        }
      }
      const message = `✅${success}部动画元信息拉取完成！成功率${(success / total * 100.0).toFixed(0)}%。`
      if (ctx) {
        await ctx.reply(message)
      }
      BotLogger.sendServerMessageAsync(`✅${success}部动画元信息拉取完成！成功率${(success / total * 100.0).toFixed(0)}%。`)
    })
  },
  )
}

export function timestamp() {
  console.log('⌛Timestamp:', new Date().valueOf())
}

export function provisionSeasonalTop() {
  runSeasonalProvision().then((report) => {
    BotLogger.sendServerMessageAsync(formatProvisionReport(report), {}, true)
  }).catch((error) => {
    Logger.logError(`seasonal provision failed: ${error}`)
  })
}

const handlers: Record<string, () => void> = {
  updateAnimeLibraryEpisodesInfo,
  updateAnimeLibraryMetaInfo,
  timestamp,
  provisionSeasonalTop,
}

export async function instantiateJobs(): Promise<AnimeJob[]> {
  const jobs = BUILTIN_CRONS.map((seed) => {
    const handler = handlers[seed.key]
    if (!handler)
      throw new Error(`missing cron handler: ${seed.key}`)
    return new AnimeJob(seed.key, seed.value, handler, seed.enabled)
  })

  try {
    const data = await readCrons()
    const resolved = resolveCronJobs(data.map(row => ({
      key: row.key,
      value: row.value,
      enabled: row.enabled,
    })))
    if (resolved.insert.length > 0) {
      await Promise.all(resolved.insert.map(row => CronModel.updateOne(
        { key: row.key },
        { $setOnInsert: row },
        { upsert: true },
      )))
    }
    for (const job of jobs) {
      const row = resolved.jobs.find(item => item.key === job.name)
      if (!row)
        continue
      job.setTime(new CronTime(row.value))
      job.setEnabled(row.enabled)
    }
    return jobs
  }
  catch (error) {
    Logger.logError(`Error while loading or saving crons from DB', ${error}`)
    return []
  }
}

export function setCronTime(jobName: string, time: string) {
  CronModel.findOneAndUpdate({ key: jobName }, { value: time }).then(() => {
    Logger.logSuccess(`Cron ${jobName} time updated to ${time}`)
  }).catch((err) => {
    Logger.logError(err.message)
  })
}
