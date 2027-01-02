import assert from 'node:assert/strict'
import { it } from 'node:test'
import mongoose from 'mongoose'
import { extractEpisodeNumber, titlesMatch } from '../src/utils/string.ts'
import { planEpisodePush } from '../src/modules/anime/plan.ts'
import { ANI_CHANNEL_ID, NEP_CHANNEL_ID, isPublicEpisodeHit } from '../src/modules/anime/public-channel.ts'
import { episodePushText } from '../src/modules/anime/push-text.ts'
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
    current_episode: 23,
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

function sourceHit(name: string, episodeNum: number, date = 10) {
  const label = String(episodeNum).padStart(2, '0')
  return {
    text: `${name} - ${label} [1080p]`,
    link: `https://t.me/AnimeNep/${episodeNum}`,
    date,
  }
}

it('a hole stops the plan; later matches are not pushed', () => {
  const name = '无职转生 第三季 ～到了异世界就拿出真本事～'
  const row = anime({ current_episode: 5, name_cn: name })
  const before = JSON.parse(JSON.stringify(row))
  const plan = planEpisodePush(row, [sourceHit(name, 6), sourceHit(name, 8), sourceHit(name, 10)])
  assert.deepEqual(row, before)
  assert.equal(plan.code, 3)
  assert.deepEqual(plan.list.map(item => item.pushEpisodeNum), [6])
  assert.equal(plan.list[0].bangumiID, 1006)
  assert.equal(plan.list[0].link, 'https://t.me/AnimeNep/6')
  assert.equal(row.episodes[5].pushed, false)
})

it('a contiguous run from the next episode is pushed in order', () => {
  const name = '无职转生 第三季 ～到了异世界就拿出真本事～'
  const row = anime({ current_episode: 5, name_cn: name })
  const plan = planEpisodePush(row, [sourceHit(name, 8, 30), sourceHit(name, 6, 10), sourceHit(name, 7, 20)])
  assert.equal(plan.code, 3)
  assert.deepEqual(plan.list.map(item => item.pushEpisodeNum), [6, 7, 8])
  assert.deepEqual(plan.list.map(item => item.link), [
    'https://t.me/AnimeNep/6',
    'https://t.me/AnimeNep/7',
    'https://t.me/AnimeNep/8',
  ])
  assert.equal(row.current_episode, 5)
  assert.equal(row.episodes[7].pushed, false)
})

it('no video for the next episode yields an empty plan', () => {
  const name = '无职转生 第三季 ～到了异世界就拿出真本事～'
  const row = anime({ current_episode: 5, name_cn: name })
  const plan = planEpisodePush(row, [sourceHit(name, 10), sourceHit(name, 8)])
  assert.equal(plan.code, 1)
  assert.deepEqual(plan.list, [])
  assert.equal(row.current_episode, 5)
})

it('a traditional filename past a hole does not skip ahead', () => {
  const row = anime({
    id: 568572,
    name_cn: '黄泉使者',
    current_episode: 11,
    total_episodes: 24,
    episodes: Array.from({ length: 24 }, (_, index) => episode(2000 + index + 1, index + 1)),
  })
  const plan = planEpisodePush(row, [{
    text: 'ANi | Yomi no Tsugai 黃泉使者 - 24 [1080P Baha WEB-DL AAC AVC CHT]',
    link: 'https://t.me/AnimeNep/24',
    date: 1_780_000_000,
  }])
  assert.equal(plan.code, 1)
  assert.deepEqual(plan.list, [])
  assert.equal(row.current_episode, 11)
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

it('group push text stays the two-line original and comment links', () => {
  assert.equal(
    episodePushText('https://t.me/AnimeNep/139330', 9001),
    '原视频：https://t.me/AnimeNep/139330\n评论区：https://bangumi.tv/ep/9001',
  )
})

it('public NEP and ANi hits stay eligible', () => {
  assert.equal(isPublicEpisodeHit({
    channel_id: NEP_CHANNEL_ID,
    link: 'https://t.me/AnimeNep/139330',
  }), true)
  assert.equal(isPublicEpisodeHit({
    channel_id: ANI_CHANNEL_ID,
    link: 'https://t.me/channel_ani/18452',
  }), true)
})

it('NC-Raws, unknown channels, and t.me/c links are dropped', () => {
  assert.equal(isPublicEpisodeHit({
    channel_id: -1001328150145,
    link: 'https://t.me/c/1328150145/63898',
  }), false)
  assert.equal(isPublicEpisodeHit({
    channel_id: -1001999999999,
    link: 'https://t.me/unknown_channel/1',
  }), false)
  assert.equal(isPublicEpisodeHit({
    channel_id: NEP_CHANNEL_ID,
    link: 'https://t.me/c/1216816802/1',
  }), false)
})

it('a newer NC-Raws hit loses to an older public NEP or ANi hit', () => {
  const name = '学生会也有洞！'
  const row = anime({
    id: 554779,
    name_cn: name,
    query: name,
    current_episode: 9,
    total_episodes: 12,
    episodes: Array.from({ length: 12 }, (_, index) => episode(9000 + index + 1, index + 1)),
  })
  const ncRaws = {
    channel_id: -1001328150145,
    channel_name: 'NC-Raws | Channel',
    text: '學生會也有洞！ (EP 10) (ABEMA 1280x720 AVC AAC MKV)',
    link: 'https://t.me/c/1328150145/63898',
    date: 300,
  }
  const nep = planEpisodePush(row, [
    ncRaws,
    {
      channel_id: NEP_CHANNEL_ID,
      channel_name: 'NEP.Anime | 动画仓库',
      text: 'ANi | Seitokai ni mo Ana wa Aru 學生會也有洞！ - 10 [1080P Baha WEB-DL AAC AVC CHT]',
      link: 'https://t.me/AnimeNep/139330',
      date: 200,
    },
  ])
  assert.deepEqual(nep.list.map(item => item.link), ['https://t.me/AnimeNep/139330'])

  const ani = planEpisodePush(row, [
    ncRaws,
    {
      channel_id: ANI_CHANNEL_ID,
      channel_name: 'ANi',
      text: 'ANi | 學生會也有洞！ - 10 [1080P][Baha][WEB-DL][AAC AVC][CHT]',
      link: 'https://t.me/channel_ani/18452',
      date: 180,
    },
  ])
  assert.deepEqual(ani.list.map(item => item.link), ['https://t.me/channel_ani/18452'])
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

it('an incomplete later page does not move current_episode past a hole', async () => {
  const name = '无职转生 第三季 ～到了异世界就拿出真本事～'
  const row = anime({ current_episode: 0, name_cn: name, query: name })
  const searched: number[] = []
  const saved: number[][] = []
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
          text: `${name} - 13`,
          link: 'https://t.me/AnimeNep/13',
          date: 300,
        }],
      }
    },
  }, {
    setPlan(plan) {
      saved.push(plan.list.map((item: { pushEpisodeNum: number }) => item.pushEpisodeNum))
    },
    clearPlan() {},
  })
  assert.deepEqual(searched, [0, 1])
  assert.equal(result, 'UAEI#no-need-update#501963')
  assert.deepEqual(saved, [])
  assert.equal(row.current_episode, 0)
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
          text: '无职转生 第三季 ～到了异世界就拿出真本事～ - 05',
          link: 'https://t.me/AnimeNep/5',
          date: 300,
        }],
      }
    },
  }, sink)
  assert.deepEqual(searched, [0, 1])
  assert.equal(result, 'UAEI#update-available#501963')
  assert.deepEqual(saved[0], [5])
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
  const midway = progressAfterSend(pending, { link: 'https://t.me/AnimeNep/2', pushEpisodeNum: 2, bangumiID: 2 }, 441)
  assert.equal(midway.current_episode, 2)
  assert.equal(midway.status, STATUS.AIRED)
  assert.equal(midway.episodes[1].pushed, true)
  assert.equal(midway.episodes[1].groupMessageId, 441)
  assert.equal(midway.episodes[0].groupMessageId, undefined)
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

it('a prefix send stays airing when a later file was only seen', () => {
  const pending = {
    episodes: Array.from({ length: 12 }, (_, index) => episode(index + 1, index + 1)),
    maxInNEP: 12,
    eps: 1,
    totalEpisodes: 12,
  }
  const next = progressAfterSend(pending, {
    link: 'https://t.me/AnimeNep/6',
    pushEpisodeNum: 6,
    bangumiID: 6,
  })
  assert.equal(next.current_episode, 6)
  assert.equal(next.status, STATUS.AIRED)
  assert.equal(next.episodes[5].pushed, true)
  assert.equal(next.episodes[11].pushed, false)
})

const episodeProbe = new mongoose.Schema({
  id: Number,
  name: String,
  name_cn: String,
  videoLink: String,
  pushed: Boolean,
}, { _id: false })

const AnimeProbe = mongoose.models.AnimeProbePlan || mongoose.model('AnimeProbePlan', new mongoose.Schema({
  id: Number,
  name_cn: String,
  name_phantom: String,
  query: String,
  threadID: Number,
  current_episode: Number,
  last_episode: Number,
  total_episodes: Number,
  eps: Number,
  status: Number,
  episodes: [episodeProbe],
  summary: String,
  name: String,
  platform: String,
}))

// Recorded https://search.acgn.es/api hits (2026-12-08). Each file is past a hole, so the plan stays empty.
const heldRows = [
  {
    id: 501963,
    name_cn: '无职转生 第三季 ～到了异世界就拿出真本事～',
    current_episode: 5,
    total_episodes: 12,
    text: 'Comicat 爱恋字幕社 | Mushoku Tensei S3 无职转生 第三季 ～到了异世界就拿出真本事～ - 12 [1080P GB MP4]',
    link: 'https://t.me/AnimeNep/135200',
  },
  {
    id: 568572,
    name_cn: '黄泉使者',
    current_episode: 5,
    total_episodes: 24,
    text: 'ANi | Yomi no Tsugai 黃泉使者 - 12 [1080P Baha WEB-DL AAC AVC CHT]',
    link: 'https://t.me/AnimeNep/130353',
  },
  {
    id: 606263,
    name_cn: '主播女孩重度依赖',
    current_episode: 5,
    total_episodes: 13,
    text: 'ANi | 主播女孩重度依賴 - 13 [1080P Baha WEB-DL AAC AVC CHT]',
    link: 'https://t.me/AnimeNep/130661',
  },
  {
    id: 377130,
    name_cn: '尖帽子的魔法工房',
    current_episode: 2,
    total_episodes: 13,
    text: 'NEST | Witch Hat Atelier 尖帽子的魔法工房 - S01E13 [CR WEB-DL 1080p AVC AAC JPSC]',
    link: 'https://t.me/AnimeNep/130494',
  },
]

it('a later episode does not skip a hole, on a plain row or a findOne document', () => {
  for (const row of heldRows) {
    const length = row.total_episodes
    const record = anime({
      id: row.id,
      name_cn: row.name_cn,
      query: row.name_cn,
      current_episode: row.current_episode,
      total_episodes: length,
      episodes: Array.from({ length }, (_, index) => episode(4000 + index + 1, index + 1)),
    })
    const hits = [{ text: row.text, link: row.link, date: 1_780_000_000 }]
    const plain = planEpisodePush(record, hits)
    const document = AnimeProbe.hydrate(record)
    const fromDatabase = planEpisodePush(document as never, hits)
    assert.equal(plain.code, 1, row.name_cn)
    assert.deepEqual(plain.list, [], row.name_cn)
    assert.deepEqual(fromDatabase.list, [], row.name_cn)
    assert.equal(fromDatabase.code, plain.code)
    assert.equal(document.current_episode, row.current_episode)
    assert.equal(record.current_episode, row.current_episode)
  }
})

it('a findOne document plans the next episode the same way as the plain record', () => {
  const name = '无职转生 第三季 ～到了异世界就拿出真本事～'
  const record = anime({
    id: 501963,
    name_cn: name,
    query: name,
    current_episode: 5,
    total_episodes: 12,
    episodes: Array.from({ length: 12 }, (_, index) => episode(4000 + index + 1, index + 1)),
  })
  const hits = [{
    text: 'Comicat 爱恋字幕社 | Mushoku Tensei S3 无职转生 第三季 ～到了异世界就拿出真本事～ - 06 [1080P GB MP4]',
    link: 'https://t.me/AnimeNep/135200',
    date: 1_780_000_000,
  }]
  const plain = planEpisodePush(record, hits)
  const document = AnimeProbe.hydrate(record)
  const fromDatabase = planEpisodePush(document as never, hits)
  assert.equal(plain.code, 3)
  assert.deepEqual(plain.list.map(item => item.pushEpisodeNum), [6])
  assert.equal(plain.list[0].bangumiID, 4006)
  assert.deepEqual(fromDatabase.list.map(item => item.pushEpisodeNum), [6])
  assert.equal(fromDatabase.list[0].bangumiID, plain.list[0].bangumiID)
  assert.equal(fromDatabase.code, plain.code)
  assert.equal(document.current_episode, 5)
  assert.equal(document.episodes[5].pushed, false)
})

it('discovery marks a held mongoose row update-available when the next episode matches', async () => {
  const name = '黄泉使者'
  const record = anime({
    id: 568572,
    name_cn: name,
    query: name,
    current_episode: 5,
    total_episodes: 24,
    episodes: Array.from({ length: 24 }, (_, index) => episode(5000 + index + 1, index + 1)),
  })
  const document = AnimeProbe.hydrate(record)
  const saved: number[][] = []
  const result = await loadAndPlan(record.id, {
    read: async () => document as never,
    blacklist: ['Up to 21°C'],
    search: async () => ({
      data: [{
        text: 'ANi | Yomi no Tsugai 黃泉使者 - 06 [1080P Baha WEB-DL AAC AVC CHT]',
        link: 'https://t.me/AnimeNep/130353',
        date: 1_780_000_000,
      }],
    }),
  }, {
    setPlan(plan) {
      saved.push(plan.list.map((item: { pushEpisodeNum: number }) => item.pushEpisodeNum))
    },
    clearPlan() {},
  })
  assert.equal(result, 'UAEI#update-available#568572')
  assert.deepEqual(saved[0], [6])
  assert.equal(document.current_episode, 5)
  assert.equal(document.episodes[5].pushed, false)
})

it('discovery does not schedule a file that skips a hole', async () => {
  const row = heldRows[1]
  const record = anime({
    id: row.id,
    name_cn: row.name_cn,
    query: row.name_cn,
    current_episode: row.current_episode,
    total_episodes: row.total_episodes,
    episodes: Array.from({ length: row.total_episodes }, (_, index) => episode(5000 + index + 1, index + 1)),
  })
  const document = AnimeProbe.hydrate(record)
  const saved: number[][] = []
  const result = await loadAndPlan(row.id, {
    read: async () => document as never,
    blacklist: ['Up to 21°C'],
    search: async () => ({
      data: [{ text: row.text, link: row.link, date: 1_780_000_000 }],
    }),
  }, {
    setPlan(plan) {
      saved.push(plan.list.map((item: { pushEpisodeNum: number }) => item.pushEpisodeNum))
    },
    clearPlan() {},
  })
  assert.equal(result, `UAEI#no-need-update#${row.id}`)
  assert.deepEqual(saved, [])
  assert.equal(document.current_episode, row.current_episode)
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
