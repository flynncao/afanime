import { appendFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'

export interface FeedbackRecord {
  at: Date
  telegramUserId: number
  displayName: string
  username?: string
  text: string
}

let writeChain = Promise.resolve()

export function displayNameFrom(from: { first_name: string, last_name?: string }): string {
  return [from.first_name, from.last_name].filter(Boolean).join(' ')
}

export function feedbackDayStamp(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at)
}

export function formatFeedbackRecord(record: FeedbackRecord): string {
  const lines = [
    '---',
    `time: ${record.at.toISOString()}`,
    `telegram_user_id: ${record.telegramUserId}`,
    `display_name: ${record.displayName}`,
  ]
  if (record.username)
    lines.push(`username: ${record.username}`)
  lines.push('text:', record.text, '')
  return `${lines.join('\n')}\n`
}

export function appendFeedback(dir: string, record: FeedbackRecord): Promise<string> {
  const path = join(dir, `${feedbackDayStamp(record.at)}.txt`)
  const body = formatFeedbackRecord(record)
  const run = writeChain.then(async () => {
    await mkdir(dir, { recursive: true })
    await appendFile(path, body, 'utf8')
    return path
  })
  writeChain = run.then(() => undefined, () => undefined)
  return run
}
