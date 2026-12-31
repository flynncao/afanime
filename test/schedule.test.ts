import assert from 'node:assert/strict'
import { register } from 'node:module'
import { it } from 'node:test'
import axios from 'axios'
import moment from 'moment'

process.env.BOT_TOKEN ??= '123:abcfedghijklmn'
process.env.GROUP_CHAT_ID ??= '-1003145216234'
process.env.MONGO_DB_URL ??= 'mongodb://localhost:27017/afanime'
process.env.REAL_SEARCH_URI ??= 'https://search.acgn.es'
process.env.ADMIN_CHAT_IDS ??= '5762880723'

register('./swc-load.mjs', import.meta.url)

const { formatWeeklySchedule, weeklyScheduleSendOptions, default: displayWeeklyScheduleFromRealsearch } = await import('../src/modules/realsearch/index.ts')
const { default: store } = await import('../src/databases/store.ts')

function unixOn(weekday: number, hour: number, minute: number) {
  return moment().day(weekday).hour(hour).minute(minute).second(0).millisecond(0).unix()
}

function title(over: {
  name_cn: string
  status?: string
  date_end: number
  date_start?: number
}) {
  return {
    name_cn: over.name_cn,
    status: over.status ?? 'onAir',
    date_end: over.date_end,
    date_start: over.date_start ?? over.date_end,
  }
}

it('hides suspended titles and keeps airing titles', () => {
  const message = formatWeeklySchedule([
    title({ name_cn: '还在播', date_end: unixOn(1, 21, 0) }),
    title({ name_cn: '已暂停', status: 'suspended', date_end: unixOn(1, 22, 0) }),
  ])
  assert.equal(message.includes('还在播'), true)
  assert.equal(message.includes('已暂停'), false)
})

it('separates weekday sections with a blank line and bolds each heading', () => {
  const message = formatWeeklySchedule([
    title({ name_cn: '周日番', date_end: unixOn(0, 10, 0) }),
    title({ name_cn: '周一番', date_end: unixOn(1, 11, 0) }),
  ])
  assert.match(message, /<b>🎬 周日<\/b>/)
  assert.match(message, /<b>🎬 周一<\/b>/)
  assert.equal(message.includes('<b>🎬 周日</b>\n10:00 - <b>周日番</b>\n\n<b>🎬 周一</b>'), true)
})

it('sorts each day by the displayed date_end time', () => {
  const message = formatWeeklySchedule([
    title({
      name_cn: '晚上',
      date_start: unixOn(2, 8, 0),
      date_end: unixOn(2, 21, 0),
    }),
    title({
      name_cn: '早上',
      date_start: unixOn(2, 22, 0),
      date_end: unixOn(2, 9, 0),
    }),
  ], 2)
  const morning = message.indexOf('早上')
  const evening = message.indexOf('晚上')
  assert.equal(morning > -1 && evening > -1, true)
  assert.equal(morning < evening, true)
  assert.match(message, /09:00 - <b>早上<\/b>[\s\S]*21:00 - <b>晚上<\/b>/)
})

it('escapes HTML in titles', () => {
  const message = formatWeeklySchedule([
    title({ name_cn: 'A & B <C>', date_end: unixOn(3, 12, 0) }),
  ], 3)
  assert.equal(message.includes('A &amp; B &lt;C&gt;'), true)
  assert.equal(message.includes('A & B <C>'), false)
})

it('sends HTML parse mode for a normal user reply and the server message', async () => {
  const items = [
    title({ name_cn: '测试番', date_end: unixOn(4, 18, 0) }),
  ]
  const originalGet = axios.get
  axios.get = (async () => ({ data: { data: items } })) as typeof axios.get

  const userReplies: { text: string, parse_mode?: string }[] = []
  const serverMessages: { text: string, parse_mode?: string }[] = []
  store.bot = {
    api: {
      sendMessage: async (_chat: string, text: string, otherConfig?: { parse_mode?: string }) => {
        serverMessages.push({ text, parse_mode: otherConfig?.parse_mode })
        return { message_id: serverMessages.length }
      },
    },
  } as typeof store.bot

  try {
    await displayWeeklyScheduleFromRealsearch(-1, {
      message: { from: { id: 1 } },
      reply: async (text: string, otherConfig?: { parse_mode?: string }) => {
        userReplies.push({ text, parse_mode: otherConfig?.parse_mode })
      },
    } as never)
    await displayWeeklyScheduleFromRealsearch(-1)

    assert.equal(userReplies.length, 1)
    assert.equal(userReplies[0].parse_mode, 'HTML')
    assert.match(userReplies[0].text, /<b>🎬 /)
    assert.equal(serverMessages.length, 1)
    assert.equal(serverMessages[0].parse_mode, weeklyScheduleSendOptions.parse_mode)
    assert.match(serverMessages[0].text, /<b>🎬 /)
  }
  finally {
    axios.get = originalGet
  }
})
