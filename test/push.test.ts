import assert from 'node:assert/strict'
import { it } from 'node:test'
import { extractEpisodeNumber, titlesMatch } from '../src/utils/string.ts'
import { planEpisodePush } from '../src/modules/anime/plan.ts'
import { NEP_PAGE_SIZE, loadAndPlan } from '../src/modules/anime/discover.ts'
import { settleDiscovery } from '../src/modules/anime/settle.ts'
import { progressAfterSend } from '../src/modules/anime/progress.ts'
import { sendPushList } from '../src/modules/anime/send-plan.ts'
import { updateEachAnime } from '../src/modules/crons/update-loop.ts'
import { STATUS } from '../src/types/index.ts'

function episode(id: number, sort: number) {
  return { id, name: `第${sort}话`, name_cn: '', videoLink: '', pushed: false }
}

function anime(over: Record<string, unknown> = {}) {
  const episodes = Array.from({ length: 14 }, (_, index) => episode(1000 + index + 1, index + 1))
  return {
    id: 501963,
    name_cn: '无职转生 第三季 ～到了异世界就拿出真本事～',
    name_phantom: '',
    query: '无职转生',
    threadID: 9,
    current_episode: 4,
    last_episode: 4,
    total_episodes: 14,
    eps: 1,
    status: STATUS.AIRED,
    episodes,
    summary: '',
    name: '',
    platform: 'TV',
    ...over,
  }
}

it('episode number reads S01E13 and a resolution glued to the episode', () => {
  assert.equal(extractEpisodeNumber('NEST | Witch Hat Atelier 尖帽子的魔法工房 - S01E13 [CR WEB-DL 1080p]'), 13)
  assert.equal(extractEpisodeNumber('与游戏中心的少女异文化交流的故事 - S01E02'), 2)
  assert.equal(extractEpisodeNumber('樱桃花字幕组 | 尼古喵喵 Yanineko - 41080p | 简日内嵌'), 4)
  assert.equal(extractEpisodeNumber('樱桃花字幕组 | 尼古喵喵 Yanineko -31080p | 简日内嵌'), 3)
  assert.equal(extractEpisodeNumber('ANi | 敗北女角太多了！ - 12  1080P | Baha'), 12)
  assert.equal(extractEpisodeNumber('Mushoku Tensei 無職轉生 | 09 | BIG5 | 1080P'), 9)
  assert.equal(extractEpisodeNumber('Comicat | 无职转生 第三季 - 12 [1080p]'), 12)
  assert.equal(Number.isNaN(extractEpisodeNumber('1920x1080 AVC AAC')), true)
})

it('title match folds traditional and simplified', () => {
  assert.equal(titlesMatch('ANi | Yomi no Tsugai 黃泉使者 - 24 [1080P]', '黄泉使者'), true)
  assert.equal(titlesMatch('ANi | 主播女孩重度依賴 - 13 [1080P]', '主播女孩重度依赖'), true)
  assert.equal(titlesMatch(
    'Comicat | 無職轉生 第三季 ～到了異世界就拿出真本事～ - 14',
    '无职转生 第三季 ～到了异世界就拿出真本事～',
  ), true)
  assert.equal(titlesMatch('ANi | 黃泉使者 - 12 [Up to 21°C]', '黄泉使者', ['Up to 21°C']), false)
})

it('a traditional filename builds a push list without moving the cursor', () => {
  const row = anime({
    id: 568572,
    name_cn: '黄泉使者',
    current_episode: 11,
    total_episodes: 24,
    episodes: Array.from({ length: 24 }, (_, index) => episode(2000 + index + 1, index + 1)),
  })
  const before = JSON.parse(JSON.stringify(row))
  const plan = planEpisodePush(row, [{
    text: 'ANi | Yomi no Tsugai 黃泉使者 - 24 [1080P Baha WEB-DL AAC AVC CHT]',
    link: 'https://t.me/AnimeNep/24',
    date: 1_780_000_000,
  }])
  assert.deepEqual(row, before)
  assert.equal(plan.code, 3)
  assert.deepEqual(plan.list.map(item => item.pushEpisodeNum), [24])
  assert.equal(plan.list[0].link, 'https://t.me/AnimeNep/24')
})

it('glued 1080p and S01E13 become pushable episode numbers', () => {
  const row = anime({
    id: 622206,
    name_cn: '尼古喵喵',
    current_episode: 3,
    total_episodes: 12,
    episodes: Array.from({ length: 12 }, (_, index) => episode(3000 + index + 1, index + 1)),
  })
  const plan = planEpisodePush(row, [
    { text: '樱桃花字幕组 | 尼古喵喵 Yanineko - 41080p | 简日内嵌', link: 'https://t.me/AnimeNep/4', date: 10 },
    { text: 'NEST | 尖帽子的魔法工房 - S01E13', link: 'https://t.me/AnimeNep/13', date: 10 },
  ])
  assert.deepEqual(plan.list.map(item => item.pushEpisodeNum), [4])
  assert.equal(row.current_episode, 3)
  assert.equal(row.episodes[3].pushed, false)
})

it('newer file wins when the same episode appears twice', () => {
  const row = anime({ current_episode: 11 })
  const plan = planEpisodePush(row, [
    { text: '无职转生 第三季 ～到了异世界就拿出真本事～ - 12 old', link: 'https://t.me/AnimeNep/old', date: 100 },
    { text: '无职转生 第三季 ～到了异世界就拿出真本事～ - 12 new', link: 'https://t.me/AnimeNep/new', date: 200 },
  ])
  assert.equal(plan.list[0].link, 'https://t.me/AnimeNep/new')
})

it('cursor already at the latest episode does not build a push list', () => {
  const row = anime({ current_episode: 14 })
  const plan = planEpisodePush(row, [{
    text: '无职转生 第三季 ～到了异世界就拿出真本事～ - 14',
    link: 'https://t.me/AnimeNep/14',
    date: 200,
  }])
  assert.equal(plan.code, 1)
  assert.deepEqual(plan.list, [])
})

it('discovery reads a later page and settles a fetch error', async () => {
  const row = anime()
  const searched: number[] = []
  const sink = { setPlan: () => {}, clearPlan: () => {} }
  const saved: unknown[] = []
  Object.assign(sink, {
    setPlan(plan: { list: { pushEpisodeNum: number }[] }) {
      saved.push(plan.list.map(item => item.pushEpisodeNum))
    },
  })
  const result = await loadAndPlan(row.id, {
    read: async () => row,
    blacklist: [],
    search: async (_word, page) => {
      searched.push(page)
      if (page === 0) {
        return { data: Array.from({ length: NEP_PAGE_SIZE }, () => ({ text: 'not this show 01', link: 'https://t.me/x/1', date: 1 })) }
      }
      return {
        data: [{
          text: '无职转生 第三季 ～到了异世界就拿出真本事～ - 12',
          link: 'https://t.me/AnimeNep/12',
          date: 300,
        }],
      }
    },
  }, sink)
  assert.deepEqual(searched, [0, 1])
  assert.equal(result, 'UAEI#update-available#501963')
  assert.deepEqual(saved[0], [12])
  assert.equal(row.current_episode, 4)

  const settled = await Promise.race([
    settleDiscovery(622206, async () => {
      throw new Error('nep down')
    }),
    new Promise((_resolve, reject) => setTimeout(() => reject(new Error('hung')), 500)),
  ])
  assert.equal(settled, 'UAEI#error#622206')
})

it('empty local episodes settle instead of hanging', async () => {
  const result = await settleDiscovery(7, () => loadAndPlan(7, {
    read: async () => anime({ id: 7, episodes: [] }),
    search: async () => { throw new Error('should not search') },
    blacklist: [],
  }, { setPlan() {}, clearPlan() {} }))
  assert.equal(result, 'UAEI#error#7')
})

it('a failed send does not commit that episode or anything after it', async () => {
  const committed: number[] = []
  const result = await sendPushList([
    { link: 'https://t.me/AnimeNep/5', pushEpisodeNum: 5, bangumiID: 1 },
    { link: 'https://t.me/AnimeNep/6', pushEpisodeNum: 6, bangumiID: 2 },
  ], async (item) => {
    if (item.pushEpisodeNum === 6)
      throw new Error('telegram 400')
  }, async (item) => {
    committed.push(item.pushEpisodeNum)
  })
  assert.deepEqual(committed, [5])
  assert.equal(result.sent, 1)
  assert.ok(result.error)
})

it('progress is written only for the episode that was sent', () => {
  const pending = {
    episodes: [episode(1, 1), episode(2, 2), episode(3, 3)],
    maxInNEP: 3,
    eps: 1,
    totalEpisodes: 3,
  }
  pending.episodes[0].pushed = true
  const midway = progressAfterSend(pending, { link: 'https://t.me/AnimeNep/2', pushEpisodeNum: 2, bangumiID: 2 })
  assert.equal(midway.current_episode, 2)
  assert.equal(midway.status, STATUS.AIRED)
  assert.equal(midway.episodes[1].pushed, true)
  assert.equal(midway.episodes[2].pushed, false)
  assert.equal(pending.episodes[1].pushed, false)

  const done = progressAfterSend({ ...pending, episodes: midway.episodes }, {
    link: 'https://t.me/AnimeNep/3',
    pushEpisodeNum: 3,
    bangumiID: 3,
  })
  assert.equal(done.current_episode, 3)
  assert.equal(done.status, STATUS.COMPLETED)
})

it('one anime failure does not stop the next anime', async () => {
  const seen: number[] = []
  const errors: number[] = []
  const updated = await updateEachAnime([
    { id: 1, name_cn: '坏档' },
    { id: 622206, name_cn: '尼古喵喵' },
  ], async (row) => {
    seen.push(row.id)
    if (row.id === 1)
      throw new Error('UAEI#error#1')
    return true
  }, (row) => {
    errors.push(row.id)
  })
  assert.deepEqual(seen, [1, 622206])
  assert.deepEqual(errors, [1])
  assert.equal(updated, 1)
})
