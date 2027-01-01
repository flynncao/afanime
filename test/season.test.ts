import assert from 'node:assert/strict'
import { it } from 'node:test'
import { STATUS } from '../src/types/index.ts'
import {
  formatProvisionReport,
  normalizeLimit,
  previousSeasonWindow,
  provisionSeasonal,
  seasonSearchBody,
  seasonWindow,
  subjectsFromSearch,
  toSavedAnime,
} from '../src/modules/anime/season.ts'

const NOW = new Date('2026-12-17T03:00:00Z')

function deps(over: Record<string, unknown> = {}) {
  const topics: string[] = []
  const saved: any[] = []
  const loads: number[] = []
  const tracked = [
    { id: 100, status: STATUS.COMPLETED, name_cn: '已完结' },
    { id: 101, status: STATUS.AIRED, name_cn: '已在追' },
  ]
  const api = {
    topics,
    saved,
    loads,
    tracked,
    async run(extra: Record<string, unknown> = {}) {
      return provisionSeasonal({
        dryRun: false,
        now: NOW,
        limit: 10,
        top: async () => [
          { id: 100, name: 'Done', name_cn: '已完结' },
          { id: 554779, name: 'Seitokai', name_cn: '学生会也有洞！' },
          { id: 101, name: 'Airing', name_cn: '已在追' },
        ],
        tracked: async () => tracked,
        createTopic: async (title) => {
          topics.push(title)
          return 3200 + topics.length
        },
        load: async (id) => {
          loads.push(id)
          return {
            id,
            name: 'Seitokai',
            name_cn: '学生会也有洞！',
            date: '2026-10-03',
            episodeCount: 12,
            totalEpisodes: 12,
            episodes: [{ id: 9001, name: 'Episode 1', name_cn: '第一话' }],
          }
        },
        save: async (anime) => {
          saved.push(anime)
          tracked.push({ id: anime.id, status: anime.status, name_cn: anime.name_cn })
        },
        ...over,
        ...extra,
      } as any)
    },
  }
  return api
}

it('fall 2026 heat search is the current season window', () => {
  const window = seasonWindow(NOW)
  assert.equal(window.label, '2026年秋季')
  assert.equal(window.start, '2026-10-01')
  assert.equal(window.end, '2027-01-01')
  assert.equal(seasonWindow(new Date('2026-04-01T00:00:00Z')).label, '2026年春季')
  assert.equal(seasonWindow(new Date('2026-12-31T16:00:00Z')).start, '2027-01-01')
  const previous = previousSeasonWindow(new Date('2026-12-31T16:00:00Z'))
  assert.equal(previous.label, '2026年秋季')
  assert.equal(previous.start, '2026-10-01')
  assert.equal(previous.end, '2027-01-01')
  assert.equal(previousSeasonWindow(NOW).label, '2026年夏季')
  const body = seasonSearchBody(window)
  assert.equal(body.sort, 'heat')
  assert.deepEqual(body.filter.type, [2])
  assert.equal(body.filter.nsfw, false)
  assert.deepEqual(body.filter.air_date, ['>=2026-10-01', '<2027-01-01'])
  assert.equal(normalizeLimit(undefined), 10)
  assert.equal(normalizeLimit(100), 30)
})

it('search results keep heat order, drop duplicates, and fill an empty Chinese name', () => {
  const titles = subjectsFromSearch({
    data: [
      { id: 1, name: 'A', name_cn: '甲' },
      { id: 1, name: 'A', name_cn: '甲' },
      { id: 2, name: 'Only Original', name_cn: '  ' },
      { id: 3, name: 'C', name_cn: '丙' },
    ],
  }, 2)
  assert.deepEqual(titles, [
    { id: 1, name: 'A', name_cn: '甲' },
    { id: 2, name: 'Only Original', name_cn: 'Only Original' },
  ])
})

it('provisions a new seasonal show once and leaves tracked shows alone', async () => {
  const api = deps()
  const first = await api.run()
  const second = await api.run()

  assert.equal(api.topics.length, 1)
  assert.equal(api.topics[0], '学生会也有洞！')
  assert.equal(api.saved.length, 1)
  assert.deepEqual(api.loads, [554779])
  const saved = api.saved[0]
  assert.equal(saved.query, '学生会也有洞！')
  assert.equal(saved.name_phantom, '学生会也有洞！')
  assert.equal(saved.query.includes('|'), false)
  assert.equal(saved.name_phantom.includes('|'), false)
  assert.equal(saved.current_episode, 0)
  assert.equal(saved.eps, 1)
  assert.equal(saved.total_episodes, 12)
  assert.equal(saved.status, STATUS.AIRED)
  assert.notEqual(saved.status, STATUS.COMPLETED)
  assert.equal(saved.episodes[0].pushed, false)
  assert.equal(saved.threadID, 3201)
  assert.deepEqual(first.added.map(item => item.id), [554779])
  assert.deepEqual(first.skipped.map(item => item.status), [STATUS.COMPLETED, STATUS.AIRED])
  assert.equal(second.added.length, 0)
  assert.equal(second.skipped.some(item => item.id === 554779), true)
  assert.equal(api.topics.length, 1)
  assert.equal(api.saved.length, 1)
})

it('a future premiere is stored as unaired, not completed', async () => {
  const api = deps()
  await api.run({
    top: async () => [{ id: 8, name: 'Soon', name_cn: '未开播' }],
    load: async () => ({
      id: 8,
      name: 'Soon',
      name_cn: '未开播',
      date: '2026-12-20',
      episodeCount: 12,
      totalEpisodes: 12,
      episodes: [],
    }),
  })
  assert.equal(api.saved[0].status, STATUS.UNAIRED)
  assert.notEqual(api.saved[0].status, STATUS.COMPLETED)
})

it('dry-run previews adds and does not create topics or write', async () => {
  const api = deps()
  const report = await api.run({ dryRun: true })
  assert.equal(api.topics.length, 0)
  assert.equal(api.saved.length, 0)
  assert.equal(api.loads.length, 0)
  assert.deepEqual(report.wouldAdd, [{ id: 554779, name_cn: '学生会也有洞！' }])
  assert.equal(report.added.length, 0)
  const text = formatProvisionReport(report)
  assert.equal(text.includes('预览'), true)
  assert.equal(text.includes('学生会也有洞！'), true)
  assert.equal(text.includes('status=2'), true)
})

it('a sequel stores the first Bangumi sort and infobox aliases', () => {
  const saved = toSavedAnime({
    id: 568244,
    name: 'Kusuriya no Hitorigoto 3rd Season',
    name_cn: '药屋少女的呢喃 第三季',
    date: '2026-10-04',
    episodeCount: 12,
    totalEpisodes: 24,
    infobox: [{
      key: '别名',
      value: [
        { v: '药屋少女的呢喃 第三季' },
        { v: 'The Apothecary Diaries Season 3' },
      ],
    }],
    episodes: [
      { id: 3, name: 'c', name_cn: '', sort: 51 },
      { id: 1, name: 'a', name_cn: '', sort: 49 },
      { id: 2, name: 'b', name_cn: '', sort: 50 },
    ],
  }, 9, '2026-12-18')
  assert.equal(saved.eps, 49)
  assert.equal(saved.current_episode, 0)
  assert.equal(saved.total_episodes, 12)
  assert.deepEqual(saved.episodes.map(episode => episode.id), [1, 2, 3])
  assert.equal(saved.episodes.every(episode => episode.pushed === false), true)
  assert.equal(saved.name_phantom, '药屋少女的呢喃 第三季')
  assert.equal(saved.name_phantom.includes('|'), false)
  assert.deepEqual(saved.aliases, ['The Apothecary Diaries Season 3'])
  assert.equal(saved.status, STATUS.AIRED)
})

it('backfill runs only for newly added shows and never on dry-run', async () => {
  const seen: number[][] = []
  const api = deps({
    backfill: async (added: { id: number }[]) => {
      seen.push(added.map(item => item.id))
    },
  })
  await api.run()
  assert.deepEqual(seen, [[554779]])

  const drySeen: number[][] = []
  const dry = deps({
    backfill: async (added: { id: number }[]) => {
      drySeen.push(added.map(item => item.id))
    },
  })
  await dry.run({ dryRun: true })
  assert.deepEqual(drySeen, [])
  assert.equal(dry.saved.length, 0)

  const failed: number[] = []
  const blocked = deps({
    backfill: async (added: { id: number }[]) => {
      failed.push(...added.map(item => item.id))
    },
    createTopic: async () => {
      throw new Error('not enough rights')
    },
  })
  await blocked.run()
  assert.deepEqual(failed, [])
})

it('already stored seasonal shows at episode 0 are backfilled without a new topic', async () => {
  const topics: string[] = []
  const saved: unknown[] = []
  const backfilled: { id: number, threadID: number }[][] = []
  const tracked = [
    { id: 100, status: STATUS.COMPLETED, name_cn: '已完结', current_episode: 0, threadID: 11 },
    { id: 568244, status: STATUS.AIRED, name_cn: '药屋少女的呢喃 第三季', current_episode: 0, threadID: 42 },
    { id: 101, status: STATUS.AIRED, name_cn: '已在追', current_episode: 4, threadID: 12 },
  ]
  const report = await provisionSeasonal({
    dryRun: false,
    now: NOW,
    limit: 10,
    top: async () => [
      { id: 100, name: 'Done', name_cn: '已完结' },
      { id: 568244, name: 'Kusuriya', name_cn: '药屋少女的呢喃 第三季' },
      { id: 101, name: 'Airing', name_cn: '已在追' },
      { id: 554779, name: 'Seitokai', name_cn: '学生会也有洞！' },
    ],
    tracked: async () => tracked,
    createTopic: async (title) => {
      topics.push(title)
      return 3200 + topics.length
    },
    load: async id => ({
      id,
      name: 'Seitokai',
      name_cn: '学生会也有洞！',
      date: '2026-10-03',
      episodeCount: 12,
      totalEpisodes: 12,
      episodes: [{ id: 9001, name: 'Episode 1', name_cn: '第一话' }],
    }),
    save: async (anime) => {
      saved.push(anime)
      tracked.push({
        id: anime.id,
        status: anime.status,
        name_cn: anime.name_cn,
        current_episode: anime.current_episode,
        threadID: anime.threadID,
      })
    },
    backfill: async (rows) => {
      backfilled.push(rows.map(item => ({ id: item.id, threadID: item.threadID })))
    },
  } as any)

  assert.deepEqual(topics, ['学生会也有洞！'])
  assert.equal(saved.length, 1)
  assert.deepEqual(report.added.map(item => item.id), [554779])
  assert.equal(report.skipped.some(item => item.id === 568244), true)
  assert.equal(backfilled.length, 1)
  assert.deepEqual(backfilled[0].map(item => item.id).sort((a, b) => a - b), [554779, 568244])
  assert.equal(backfilled[0].some(item => item.id === 100), false)
  assert.equal(backfilled[0].some(item => item.id === 101), false)
  assert.equal(backfilled[0].find(item => item.id === 568244)?.threadID, 42)

  const againTopics = topics.length
  const second = await provisionSeasonal({
    dryRun: false,
    now: NOW,
    limit: 10,
    top: async () => [
      { id: 100, name: 'Done', name_cn: '已完结' },
      { id: 568244, name: 'Kusuriya', name_cn: '药屋少女的呢喃 第三季' },
      { id: 101, name: 'Airing', name_cn: '已在追' },
      { id: 554779, name: 'Seitokai', name_cn: '学生会也有洞！' },
    ],
    tracked: async () => tracked,
    createTopic: async (title) => {
      topics.push(title)
      return 3300 + topics.length
    },
    load: async () => {
      throw new Error('should not load a tracked show')
    },
    save: async () => {
      throw new Error('should not save a tracked show')
    },
    backfill: async (rows) => {
      backfilled.push(rows.map(item => ({ id: item.id, threadID: item.threadID })))
    },
  } as any)
  assert.equal(topics.length, againTopics)
  assert.equal(second.added.length, 0)
  assert.equal(saved.length, 1)
})

it('a forum permission error is reported and nothing is saved', async () => {
  const api = deps()
  const report = await api.run({
    createTopic: async () => {
      const error = new Error('createForumTopic failed')
      Object.assign(error, { description: 'Bad Request: not enough rights to create a topic' })
      throw error
    },
  })
  assert.equal(api.saved.length, 0)
  assert.equal(api.loads.length, 0)
  assert.equal(report.added.length, 0)
  assert.equal(report.failed[0].error.includes('not enough rights'), true)
})
