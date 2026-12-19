import { useFetchBangumiEpisodesInfo, useFetchBangumiSubjectInfo } from '#root/api/bangumi.js'
import { updateSingleAnimeQuick } from '#root/models/Anime.js'
import { applyBangumiSeasonMeta, looksLikeSequel } from '#root/modules/anime/season.js'
import type { LoadedSeasonAnime } from '#root/modules/anime/season.js'
import { STATUS } from '#root/types/index.js'
import type { IAnime } from '#root/types/index.js'

export async function loadSeasonAnime(id: number): Promise<LoadedSeasonAnime> {
  const subject = await useFetchBangumiSubjectInfo(id)
  let episodes: { id: number, name: string, name_cn: string, sort?: number }[] = []
  try {
    const result = await useFetchBangumiEpisodesInfo(id)
    if (Array.isArray(result)) {
      episodes = result.map(episode => ({
        id: episode.id,
        name: episode.name,
        name_cn: episode.name_cn,
        sort: episode.sort,
      }))
    }
  }
  catch {
    episodes = []
  }
  return {
    id: subject.id,
    name: subject.name,
    name_cn: subject.name_cn,
    date: subject.date,
    episodeCount: subject.eps,
    totalEpisodes: subject.total_episodes,
    summary: subject.summary,
    platform: subject.platform,
    episodes,
    infobox: subject.infobox,
    images: subject.images,
  }
}

export async function refreshStoredSeasonMeta(
  anime: IAnime,
  load: (id: number) => Promise<LoadedSeasonAnime> = loadSeasonAnime,
  save: (id: number, patch: { eps: number, aliases: string[] }) => Promise<unknown> = (id, patch) => updateSingleAnimeQuick(id, patch),
): Promise<IAnime> {
  const source = plainAnime(anime)
  if (source.status === STATUS.COMPLETED || source.status === STATUS.ARCHIVED)
    return source
  let loaded: LoadedSeasonAnime
  try {
    loaded = await load(source.id)
  }
  catch (error) {
    if (looksLikeSequel(source))
      throw error instanceof Error ? error : new Error('sequel start unknown')
    return source
  }
  const next = applyBangumiSeasonMeta(source, loaded)
  if (next.eps !== source.eps || !sameAliases(source.aliases, next.aliases))
    await save(source.id, next)
  return { ...source, eps: next.eps, aliases: next.aliases }
}

function sameAliases(left: string[] | undefined, right: string[]): boolean {
  const a = Array.isArray(left) ? left : []
  if (a.length !== right.length)
    return false
  return a.every((value, index) => value === right[index])
}

function plainAnime(anime: IAnime): IAnime {
  const record = unwrap(anime)
  const episodes = (record.episodes || []).map(episode => ({ ...unwrap(episode) }))
  return { ...record, episodes }
}

function unwrap<T>(value: T): T {
  if (value !== null && typeof value === 'object' && 'toObject' in value) {
    const toObject = (value as { toObject?: unknown }).toObject
    if (typeof toObject === 'function')
      return toObject.call(value) as T
  }
  return value
}
