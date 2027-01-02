import { displayName } from '#root/modules/anime/season.js'
import { escapeHtml } from '#root/modules/anime/push-text.js'
import { STATUS } from '#root/types/index.js'

export const SEARCH_LIMIT = 5
export const TELEGRAM_TEXT_LIMIT = 4096
export const SEARCH_CALLBACK_PREFIX = 'search-sub:'
export const ORIGINAL_SUMMARY_MARK = '[简介原文]'

export interface SearchHit {
  id: number
  title: string
  year: string
}

export interface SubjectCard {
  id: number
  title: string
  date: string
  score?: number
  summary: string
}

export type TrackStatus = 'tracked' | 'archived' | 'untracked'

export function searchSubjectsBody(keyword: string) {
  return {
    keyword,
    sort: 'match' as const,
    filter: {
      type: [2],
      nsfw: false,
    },
  }
}

export function yearFromDate(date: unknown): string {
  const text = String(date ?? '').trim()
  const match = text.match(/^(\d{4})/)
  return match?.[1] ?? ''
}

export function hitsFromSearch(body: { data?: unknown } | null | undefined, limit = SEARCH_LIMIT): SearchHit[] {
  const rows = Array.isArray(body?.data) ? body.data : []
  const seen = new Set<number>()
  const hits: SearchHit[] = []
  for (const row of rows) {
    if (!row || typeof row !== 'object')
      continue
    const item = row as { id?: unknown, type?: unknown, nsfw?: unknown, name?: unknown, name_cn?: unknown, date?: unknown }
    if (item.type !== 2 || item.nsfw === true)
      continue
    const id = Number(item.id)
    if (!Number.isInteger(id) || id <= 0 || seen.has(id))
      continue
    const title = displayName({ name_cn: String(item.name_cn ?? ''), name: String(item.name ?? '') })
    if (!title)
      continue
    seen.add(id)
    hits.push({ id, title, year: yearFromDate(item.date) })
    if (hits.length >= limit)
      break
  }
  return hits
}

export function hitButtonLabel(hit: SearchHit): string {
  const label = hit.year ? `${hit.title} (${hit.year})` : hit.title
  return label.slice(0, 64)
}

export function searchCallbackData(id: number): string {
  return `${SEARCH_CALLBACK_PREFIX}${id}`
}

export function parseSearchCallback(data: string | undefined): number | undefined {
  if (!data?.startsWith(SEARCH_CALLBACK_PREFIX))
    return undefined
  const id = Number(data.slice(SEARCH_CALLBACK_PREFIX.length))
  if (!Number.isInteger(id) || id <= 0)
    return undefined
  return id
}

export function chineseSynopsis(summary: string): string {
  const mark = summary.indexOf(ORIGINAL_SUMMARY_MARK)
  const text = (mark >= 0 ? summary.slice(0, mark) : summary).trim()
  return text
}

export function subjectFromInfo(raw: unknown): SubjectCard | null {
  if (!raw || typeof raw !== 'object')
    return null
  const item = raw as {
    id?: unknown
    type?: unknown
    nsfw?: unknown
    name?: unknown
    name_cn?: unknown
    date?: unknown
    summary?: unknown
    rating?: { score?: unknown }
  }
  if (item.type !== 2 || item.nsfw === true)
    return null
  const id = Number(item.id)
  if (!Number.isInteger(id) || id <= 0)
    return null
  const title = displayName({ name_cn: String(item.name_cn ?? ''), name: String(item.name ?? '') })
  if (!title)
    return null
  const score = Number(item.rating?.score)
  return {
    id,
    title,
    date: String(item.date ?? '').trim(),
    score: Number.isFinite(score) && score > 0 ? score : undefined,
    summary: chineseSynopsis(String(item.summary ?? '')),
  }
}

export function trackStatusFromRow(row: { status?: number } | null | undefined): TrackStatus {
  if (!row)
    return 'untracked'
  if (row.status === STATUS.ARCHIVED)
    return 'archived'
  return 'tracked'
}

function truncateEscaped(text: string, max: number): string {
  if (text.length <= max)
    return text
  if (max <= 1)
    return '…'
  let cut = text.slice(0, max - 1)
  const amp = cut.lastIndexOf('&')
  if (amp >= 0 && !cut.slice(amp).includes(';'))
    cut = cut.slice(0, amp)
  const last = cut.charCodeAt(cut.length - 1)
  if (last >= 0xD800 && last <= 0xDBFF)
    cut = cut.slice(0, -1)
  return `${cut}…`
}

export function trackingNote(status: TrackStatus, bound: boolean): string {
  if (status === 'tracked') {
    if (bound)
      return '群里正在追更这部动画。在 Bangumi 标记想看或在看后，有新一集时我会推送到这个私聊。'
    return '群里正在追更这部动画。绑定 Bangumi 后，把这部标为想看或在看，有新一集时我会推送到这个私聊。点「绑定」或发送 /bind。'
  }
  if (status === 'archived')
    return '这部动画已归档，群里目前没有在追更。'
  return '群里目前没有追更这部动画。'
}

export function formatSubjectCard(card: SubjectCard, status: TrackStatus, bound: boolean): string {
  const dateLine = card.date ? `放送：${escapeHtml(card.date)}` : '放送：未知'
  const lines = [
    `<b>${escapeHtml(card.title)}</b>`,
    dateLine,
  ]
  if (card.score !== undefined)
    lines.push(`评分：${card.score}`)
  lines.push('')
  const synopsis = card.summary ? escapeHtml(card.summary) : '暂无简介。'
  const footer = [
    '',
    `<a href="https://bgm.tv/subject/${card.id}">Bangumi</a>`,
    '',
    trackingNote(status, bound),
  ]
  const shell = [...lines, '', ...footer].join('\n')
  const budget = TELEGRAM_TEXT_LIMIT - shell.length
  const body = truncateEscaped(synopsis, Math.max(budget, 1))
  const text = [...lines, body, ...footer].join('\n')
  if (text.length <= TELEGRAM_TEXT_LIMIT)
    return text
  return `${text.slice(0, TELEGRAM_TEXT_LIMIT - 1)}…`
}
