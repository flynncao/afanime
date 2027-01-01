import { STATUS } from '#root/types/index.js'
import type { IAnime } from '#root/types/index.js'
import { titleKey, trailingSeason } from '#root/utils/string.js'

export const DEFAULT_SEASON_LIMIT = 10
export const MAX_SEASON_LIMIT = 30

const SEASON_NAMES = ['冬季', '春季', '夏季', '秋季']

export interface SeasonWindow {
  label: string
  start: string
  end: string
}

export interface SeasonTitle {
  id: number
  name: string
  name_cn: string
}

export interface TrackedAnime {
  id: number
  status: number
  name_cn?: string
  current_episode?: number
  threadID?: number
}

export interface LoadedSeasonAnime {
  id: number
  name: string
  name_cn: string
  date?: string
  episodeCount?: number
  totalEpisodes?: number
  summary?: string
  platform?: string
  episodes?: { id: number, name: string, name_cn: string, sort?: number }[]
  infobox?: { key?: string, value?: unknown }[]
  images?: {
    small?: string
    grid?: string
    large?: string
    medium?: string
    common?: string
  }
}

export interface SavedSeasonAnime {
  id: number
  name_cn: string
  name: string
  query: string
  name_phantom: string
  aliases: string[]
  threadID: number
  status: number
  current_episode: number
  eps: number
  total_episodes: number
  summary: string
  platform: string
  date?: string
  episodes: { id: number, bangumiID: number, name: string, name_cn: string, videoLink: string, pushed: boolean }[]
  images?: { bangumiID: number, small: string, great: string, large: string, medium: string, common: string }
}

export interface ProvisionReport {
  dryRun: boolean
  season: SeasonWindow
  limit: number
  wouldAdd: { id: number, name_cn: string }[]
  added: { id: number, name_cn: string, threadID: number }[]
  skipped: { id: number, name_cn: string, status: number }[]
  failed: { id: number, name_cn: string, error: string }[]
}

export interface ProvisionDeps {
  dryRun: boolean
  limit?: number
  now?: Date
  top: (limit: number, window: SeasonWindow) => Promise<SeasonTitle[]>
  tracked: () => Promise<TrackedAnime[]>
  createTopic: (title: string) => Promise<number>
  load: (id: number) => Promise<LoadedSeasonAnime>
  save: (anime: SavedSeasonAnime) => Promise<void>
  remember?: (anime: { id: number, threadID: number, name_cn: string }) => void
  backfill?: (added: { id: number, name_cn: string, threadID: number }[]) => Promise<void>
}

function pad(month: number): string {
  return String(month).padStart(2, '0')
}

export function shanghaiDate(date: Date): string {
  const shifted = new Date(date.getTime() + 8 * 60 * 60 * 1000)
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`
}

export function seasonWindow(date: Date): SeasonWindow {
  const shifted = new Date(date.getTime() + 8 * 60 * 60 * 1000)
  const year = shifted.getUTCFullYear()
  const month = shifted.getUTCMonth() + 1
  const startMonth = Math.floor((month - 1) / 3) * 3 + 1
  const endMonthRaw = startMonth + 3
  const endYear = endMonthRaw > 12 ? year + 1 : year
  const endMonth = endMonthRaw > 12 ? endMonthRaw - 12 : endMonthRaw
  return {
    label: `${year}年${SEASON_NAMES[(startMonth - 1) / 3]}`,
    start: `${year}-${pad(startMonth)}-01`,
    end: `${endYear}-${pad(endMonth)}-01`,
  }
}

export function previousSeasonWindow(date: Date): SeasonWindow {
  const current = seasonWindow(date)
  const year = Number(current.start.slice(0, 4))
  const month = Number(current.start.slice(5, 7))
  const prevStartMonth = month === 1 ? 10 : month - 3
  const prevYear = month === 1 ? year - 1 : year
  return seasonWindow(new Date(Date.UTC(prevYear, prevStartMonth - 1, 15, 4, 0, 0)))
}

export function normalizeLimit(value: number | undefined): number {
  if (!value || !Number.isInteger(value) || value < 1)
    return DEFAULT_SEASON_LIMIT
  return Math.min(value, MAX_SEASON_LIMIT)
}

export function seasonSearchBody(window: SeasonWindow) {
  return {
    keyword: '',
    sort: 'heat' as const,
    filter: {
      type: [2],
      air_date: [`>=${window.start}`, `<${window.end}`],
      nsfw: false,
    },
  }
}

export function subjectsFromSearch(body: { data?: any[] } | null | undefined, limit: number): SeasonTitle[] {
  const rows = Array.isArray(body?.data) ? body.data : []
  const seen = new Set<number>()
  const titles: SeasonTitle[] = []
  for (const row of rows) {
    const id = Number(row?.id)
    if (!Number.isInteger(id) || id <= 0 || seen.has(id))
      continue
    seen.add(id)
    const name = String(row?.name || '')
    const nameCn = String(row?.name_cn || '').trim() || name
    titles.push({ id, name, name_cn: nameCn })
    if (titles.length >= limit)
      break
  }
  return titles
}

export function displayName(source: { name_cn?: string, name?: string }): string {
  const nameCn = (source.name_cn || '').trim()
  if (nameCn)
    return nameCn
  return (source.name || '').trim()
}

export function errorText(error: unknown): string {
  if (error && typeof error === 'object') {
    const description = (error as { description?: unknown }).description
    if (typeof description === 'string' && description)
      return description
    const message = (error as { message?: unknown }).message
    if (typeof message === 'string' && message)
      return message
  }
  return 'unknown error'
}

function wholeSort(value: unknown): number | null {
  const sort = Number(value)
  if (!Number.isInteger(sort) || sort < 1)
    return null
  return sort
}

export function firstEpisodeSort(episodes: LoadedSeasonAnime['episodes']): number | null {
  const sorts = (episodes ?? []).map(episode => wholeSort(episode.sort)).filter((sort): sort is number => sort !== null)
  if (sorts.length === 0)
    return null
  return Math.min(...sorts)
}

export function looksLikeSequel(anime: { name_cn?: string, name_phantom?: string, name?: string, eps?: number }): boolean {
  return Boolean(
    trailingSeason(anime.name_cn || '')
    || trailingSeason(anime.name_phantom || '')
    || trailingSeason(anime.name || '')
    || (anime.eps ?? 1) > 1,
  )
}

export function applyBangumiSeasonMeta(anime: IAnime, loaded: LoadedSeasonAnime): { eps: number, aliases: string[] } {
  const primary = (loaded.name_cn || anime.name_cn || '').trim()
  const aliases = aliasesFromInfobox(loaded.infobox, primary)
  const start = firstEpisodeSort(loaded.episodes)
  if (start === null) {
    if (looksLikeSequel(anime) || looksLikeSequel(loaded))
      throw new Error('sequel start unknown')
    return { eps: anime.eps ?? 1, aliases }
  }
  return { eps: start, aliases }
}

function orderedEpisodes(episodes: LoadedSeasonAnime['episodes']): { episodes: NonNullable<LoadedSeasonAnime['episodes']>, eps: number } {
  const source = episodes ?? []
  const ranked = source.map((episode, index) => ({ episode, index, sort: wholeSort(episode.sort) }))
  if (!ranked.some(item => item.sort !== null))
    return { episodes: source, eps: 1 }
  ranked.sort((a, b) => {
    if (a.sort === null && b.sort === null)
      return a.index - b.index
    if (a.sort === null)
      return 1
    if (b.sort === null)
      return -1
    if (a.sort !== b.sort)
      return a.sort - b.sort
    return a.index - b.index
  })
  const first = ranked.find(item => item.sort !== null)
  return { episodes: ranked.map(item => item.episode), eps: first?.sort ?? 1 }
}

function aliasValues(value: unknown): string[] {
  if (typeof value === 'string')
    return [value]
  if (!Array.isArray(value))
    return []
  const names: string[] = []
  for (const item of value) {
    if (typeof item === 'string')
      names.push(item)
    else if (item && typeof item === 'object' && typeof (item as { v?: unknown }).v === 'string')
      names.push((item as { v: string }).v)
  }
  return names
}

export function aliasesFromInfobox(infobox: LoadedSeasonAnime['infobox'], primary: string): string[] {
  const primaryKey = titleKey(primary)
  const seen = new Set<string>()
  const aliases: string[] = []
  for (const row of infobox ?? []) {
    if (row?.key !== '别名')
      continue
    for (const alias of aliasValues(row.value)) {
      const trimmed = alias.trim()
      if (!trimmed)
        continue
      const key = titleKey(trimmed)
      if (!key || key.length < 2 || key === primaryKey || seen.has(key))
        continue
      seen.add(key)
      aliases.push(trimmed)
    }
  }
  return aliases
}

function totalEpisodeCount(loaded: LoadedSeasonAnime): number {
  const count = loaded.episodeCount ?? 0
  const total = loaded.totalEpisodes ?? 0
  if (count === 0)
    return total
  if (total === 0)
    return count
  return Math.min(count, total)
}

function airStatus(date: string | undefined, today: string): number {
  if (date && date > today)
    return STATUS.UNAIRED
  return STATUS.AIRED
}

export function toSavedAnime(loaded: LoadedSeasonAnime, threadID: number, today: string): SavedSeasonAnime {
  const name = displayName(loaded)
  const ordered = orderedEpisodes(loaded.episodes)
  const saved: SavedSeasonAnime = {
    id: loaded.id,
    name_cn: name,
    name: (loaded.name || '').trim() || name,
    query: name,
    name_phantom: name,
    aliases: aliasesFromInfobox(loaded.infobox, name),
    threadID,
    status: airStatus(loaded.date, today),
    current_episode: 0,
    eps: ordered.eps,
    total_episodes: totalEpisodeCount(loaded),
    summary: loaded.summary ?? '',
    platform: loaded.platform || 'TV',
    date: loaded.date,
    episodes: ordered.episodes.map(episode => ({
      id: episode.id,
      bangumiID: loaded.id,
      name: episode.name || '',
      name_cn: episode.name_cn || '',
      videoLink: '',
      pushed: false,
    })),
  }
  if (loaded.images) {
    saved.images = {
      bangumiID: loaded.id,
      small: loaded.images.small || '',
      great: loaded.images.grid || loaded.images.large || '',
      large: loaded.images.large || '',
      medium: loaded.images.medium || '',
      common: loaded.images.common || '',
    }
  }
  return saved
}

export async function provisionSeasonal(deps: ProvisionDeps): Promise<ProvisionReport> {
  const limit = normalizeLimit(deps.limit)
  const now = deps.now ?? new Date()
  const season = seasonWindow(now)
  const report: ProvisionReport = {
    dryRun: deps.dryRun,
    season,
    limit,
    wouldAdd: [],
    added: [],
    skipped: [],
    failed: [],
  }
  const top = await deps.top(limit, season)
  const known = new Map((await deps.tracked()).map(row => [row.id, row]))
  const catchUp: { id: number, name_cn: string, threadID: number }[] = []
  for (const item of top) {
    const existing = known.get(item.id)
    if (existing) {
      report.skipped.push({
        id: item.id,
        name_cn: existing.name_cn || item.name_cn,
        status: existing.status,
      })
      if (
        !deps.dryRun
        && existing.status !== STATUS.COMPLETED
        && existing.current_episode === 0
        && existing.threadID
      ) {
        catchUp.push({
          id: existing.id,
          name_cn: existing.name_cn || item.name_cn,
          threadID: existing.threadID,
        })
      }
      continue
    }
    if (deps.dryRun) {
      report.wouldAdd.push({ id: item.id, name_cn: item.name_cn })
      continue
    }
    let threadID = 0
    try {
      threadID = await deps.createTopic(displayName(item))
      const loaded = await deps.load(item.id)
      const saved = toSavedAnime(loaded, threadID, shanghaiDate(now))
      if (!saved.name_cn)
        throw new Error('Bangumi 没有可用的中文名或原名')
      if (saved.status === STATUS.COMPLETED)
        throw new Error('拒绝写入已完结动画')
      await deps.save(saved)
      deps.remember?.({ id: saved.id, threadID, name_cn: saved.name_cn })
      known.set(saved.id, { id: saved.id, status: saved.status, name_cn: saved.name_cn })
      report.added.push({ id: saved.id, name_cn: saved.name_cn, threadID })
    }
    catch (error) {
      const detail = errorText(error)
      const errorMessage = threadID
        ? `话题已创建（thread ${threadID}），写入失败：${detail}`
        : detail
      report.failed.push({ id: item.id, name_cn: item.name_cn, error: errorMessage })
    }
  }
  const pending = [...report.added, ...catchUp]
  if (!deps.dryRun && pending.length > 0 && deps.backfill)
    await deps.backfill(pending)
  return report
}

export function formatProvisionReport(report: ProvisionReport): string {
  const mode = report.dryRun ? '预览（不建话题、不写库）' : '写入'
  const lines = [
    `${report.season.label} ${report.season.start} ~ ${report.season.end} 热度前 ${report.limit}`,
    `模式：${mode}`,
  ]
  const pending = report.dryRun ? report.wouldAdd : report.added
  lines.push(report.dryRun ? `将新增 ${pending.length} 部：` : `已新增 ${pending.length} 部：`)
  if (pending.length === 0)
    lines.push('- （无）')
  for (const item of pending) {
    const thread = 'threadID' in item && item.threadID ? ` topic ${item.threadID}` : ''
    lines.push(`- ${item.name_cn} (${item.id})${thread}`)
  }
  lines.push(`已在库，跳过 ${report.skipped.length} 部：`)
  if (report.skipped.length === 0)
    lines.push('- （无）')
  for (const item of report.skipped)
    lines.push(`- ${item.name_cn} (${item.id}) status=${item.status}`)
  if (report.failed.length > 0) {
    lines.push(`失败 ${report.failed.length} 部：`)
    for (const item of report.failed)
      lines.push(`- ${item.name_cn} (${item.id}) ${item.error}`)
  }
  return lines.join('\n')
}
