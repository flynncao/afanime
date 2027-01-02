import axios from 'axios'
import type { CollectionAnime } from './match.js'
import { COLLECTION_DOING, COLLECTION_WISH } from './match.js'
import { safeErrorText } from './token.js'

const BANGUMI_BASE_URL = 'https://api.bgm.tv'
const BANGUMI_UA = 'flynncao/afanime/0.2.5 (https://github.com/flynncao/afanime)'
const PAGE_SIZE = 50
const EPISODE_WATCHED = 2

export class BangumiAuthError extends Error {
  constructor(message = 'Bangumi access token is invalid or expired') {
    super(message)
    this.name = 'BangumiAuthError'
  }
}

export class BangumiPermissionError extends Error {
  constructor(message = 'Bangumi access token cannot write collections') {
    super(message)
    this.name = 'BangumiPermissionError'
  }
}

export interface BangumiMe {
  id: number
  username: string
  nickname: string
}

export interface BangumiUserApi {
  me: (token: string) => Promise<BangumiMe>
  collections: (token: string, username: string) => Promise<CollectionAnime[]>
  markEpisodeWatched: (token: string, episodeId: number) => Promise<void>
}

interface BangumiRequest {
  get: (url: string, token: string, params?: Record<string, string | number>) => Promise<{ status: number, data: any }>
  put?: (url: string, token: string, body: unknown) => Promise<{ status: number, data: any }>
}

function authHeaders(token: string) {
  return {
    'Authorization': `Bearer ${token}`,
    'User-Agent': BANGUMI_UA,
    'Accept': 'application/json',
  }
}

function createRequester(): BangumiRequest {
  const client = axios.create({
    baseURL: BANGUMI_BASE_URL,
    timeout: 15000,
    validateStatus: () => true,
  })
  return {
    async get(url, token, params) {
      try {
        const response = await client.get(url, {
          params,
          headers: authHeaders(token),
        })
        return { status: response.status, data: response.data }
      }
      catch (error) {
        throw new Error(safeErrorText(error, token))
      }
    },
    async put(url, token, body) {
      try {
        const response = await client.put(url, body, {
          headers: {
            ...authHeaders(token),
            'Content-Type': 'application/json',
          },
        })
        return { status: response.status, data: response.data }
      }
      catch (error) {
        throw new Error(safeErrorText(error, token))
      }
    },
  }
}

function parseMe(data: any): BangumiMe {
  const id = Number(data?.id)
  const username = String(data?.username || '').trim()
  if (!Number.isInteger(id) || id <= 0 || !username)
    throw new Error('Bangumi /v0/me returned an incomplete user')
  return {
    id,
    username,
    nickname: String(data?.nickname || username),
  }
}

function parseEpisodeCount(value: unknown): number | undefined {
  const count = Number(value)
  if (!Number.isInteger(count) || count <= 0)
    return undefined
  return count
}

function parseCollectionRow(row: any, collectionType: number): CollectionAnime | null {
  const id = Number(row?.subject_id ?? row?.subject?.id)
  if (!Number.isInteger(id) || id <= 0)
    return null
  const type = Number(row?.type ?? collectionType)
  const subject = row?.subject ?? {}
  const epStatus = Number(row?.ep_status)
  const totalEpisodes = parseEpisodeCount(subject.eps) ?? parseEpisodeCount(subject.total_episodes)
  return {
    id,
    name: String(subject.name || ''),
    name_cn: String(subject.name_cn || ''),
    date: typeof subject.date === 'string' ? subject.date : undefined,
    collectionType: type,
    epStatus: Number.isInteger(epStatus) && epStatus > 0 ? epStatus : 0,
    totalEpisodes,
  }
}

async function fetchCollectionPages(
  request: BangumiRequest,
  token: string,
  username: string,
  collectionType: number,
): Promise<CollectionAnime[]> {
  const items: CollectionAnime[] = []
  let offset = 0
  for (;;) {
    const response = await request.get(`/v0/users/${encodeURIComponent(username)}/collections`, token, {
      subject_type: 2,
      type: collectionType,
      limit: PAGE_SIZE,
      offset,
    })
    if (response.status === 401)
      throw new BangumiAuthError()
    if (response.status !== 200)
      throw new Error(`Bangumi collections request failed (${response.status})`)
    const rows = Array.isArray(response.data?.data) ? response.data.data : []
    for (const row of rows) {
      const parsed = parseCollectionRow(row, collectionType)
      if (parsed)
        items.push(parsed)
    }
    const total = Number(response.data?.total)
    offset += rows.length
    if (rows.length < PAGE_SIZE)
      break
    if (Number.isInteger(total) && offset >= total)
      break
  }
  return items
}

export function createBangumiUserApi(request: BangumiRequest = createRequester()): BangumiUserApi {
  return {
    async me(token) {
      const response = await request.get('/v0/me', token)
      if (response.status === 401)
        throw new BangumiAuthError()
      if (response.status !== 200)
        throw new Error(`Bangumi /v0/me failed (${response.status})`)
      return parseMe(response.data)
    },
    async collections(token, username) {
      const wish = await fetchCollectionPages(request, token, username, COLLECTION_WISH)
      const doing = await fetchCollectionPages(request, token, username, COLLECTION_DOING)
      return [...wish, ...doing]
    },
    async markEpisodeWatched(token, episodeId) {
      if (!Number.isInteger(episodeId) || episodeId <= 0)
        throw new Error('Bangumi episode id is invalid')
      if (!request.put)
        throw new Error('Bangumi episode update is unavailable')
      let response: { status: number, data: any }
      try {
        response = await request.put(
          `/v0/users/-/collections/-/episodes/${episodeId}`,
          token,
          { type: EPISODE_WATCHED },
        )
      }
      catch (error) {
        throw new Error(safeErrorText(error, token))
      }
      if (response.status === 200 || response.status === 204)
        return
      if (response.status === 401)
        throw new BangumiAuthError()
      if (response.status === 403)
        throw new BangumiPermissionError()
      throw new Error(`Bangumi episode update failed (${response.status})`)
    },
  }
}

export const bangumiUserApi = createBangumiUserApi()
