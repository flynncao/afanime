import moment from 'moment'
import { useFetchSchedule } from '#root/api/realsearch.js'
import { isAdminChatID } from '@/modules/user/index.js'
import BotLogger from '#root/bot/logger.js'
import { escapeHtml } from '#root/modules/anime/push-text.js'
import type { AnimeContext } from '#root/types/index.js'

export interface ScheduleTitle {
  name_cn: string
  status: string
  date_end: number
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export const weeklyScheduleSendOptions = { parse_mode: 'HTML' as const }

export function formatWeeklySchedule(items: ScheduleTitle[], weekday = -1): string {
  const days: { time: string, line: string }[][] = [[], [], [], [], [], [], []]
  for (const item of items) {
    if (item.status === 'suspended')
      continue
    const airDate = moment.unix(item.date_end)
    const airWeekday = airDate.day()
    if (weekday !== -1 && weekday !== airWeekday)
      continue
    const time = `${airDate.format('HH:mm').slice(0, 4)}0`
    const name = escapeHtml(item.name_cn)
    const mark = item.status === 'new' ? ' 🆕' : ''
    days[airWeekday].push({
      time,
      line: `${time} - <b>${name}</b>${mark}`,
    })
  }

  const indexes = weekday === -1 ? [0, 1, 2, 3, 4, 5, 6] : [weekday]
  return indexes.map((index) => {
    const lines = days[index]
      .slice()
      .sort((left, right) => left.time.localeCompare(right.time))
      .map(entry => entry.line)
    return [`<b>🎬 ${WEEKDAYS[index]}</b>`, ...lines].join('\n')
  }).join('\n\n')
}

export default function displayWeeklyScheduleFromRealsearch(weekday = -1, ctx?: AnimeContext) {
  return useFetchSchedule().then(async (res) => {
    const message = formatWeeklySchedule(res.data, weekday)
    if (ctx && ctx.message && !isAdminChatID(ctx.message.from.id)) {
      await ctx.reply(message, weeklyScheduleSendOptions)
    }
    else {
      await BotLogger.sendServerMessageAsync(message, weeklyScheduleSendOptions, true)
    }
  }).catch((error) => {
    console.log('=>(command-handler.ts:125) error', error)
  })
}
