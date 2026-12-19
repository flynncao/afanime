import assert from 'node:assert/strict'
import { it } from 'node:test'
import { loadAndPlan } from '../src/modules/anime/discover.ts'
import { planEpisodePush } from '../src/modules/anime/plan.ts'
import { applyBangumiSeasonMeta } from '../src/modules/anime/season.ts'
import { titlesMatch } from '../src/utils/string.ts'
import { STATUS } from '../src/types/index.ts'

function row(opts: { id?: number, name: string, eps?: number, total?: number, current?: number, aliases?: string[] }) {
  const eps = opts.eps ?? 1
  const total = opts.total ?? 12
  return {
    id: opts.id ?? 1,
    name_cn: opts.name,
    name_phantom: opts.name,
    name: opts.name,
    query: opts.name,
    threadID: 3,
    current_episode: opts.current ?? 0,
    last_episode: 0,
    total_episodes: total,
    eps,
    status: STATUS.AIRED,
    summary: '',
    platform: 'TV',
    ...(opts.aliases ? { aliases: opts.aliases } : {}),
    episodes: Array.from({ length: total }, (_, index) => ({
      id: 1000 + index,
      name: '',
      name_cn: '',
      videoLink: '',
      pushed: false,
    })),
  }
}

function file(title: string, episode: number, date = 10) {
  const label = String(episode).padStart(2, '0')
  return {
    text: `${title} - ${label} [WebRip]`,
    link: `https://t.me/AnimeNep/${episode}`,
    date,
  }
}

it('a sequel at sort 49 plans absolute 49, 50, 51 and stops before a hole', () => {
  const name = '药屋少女的呢喃 第三季'
  const anime = row({ id: 568244, name, eps: 49, total: 12 })
  const before = JSON.parse(JSON.stringify(anime))
  const stem = `Studio GreenTea 绿茶字幕组 | Kusuriya no Hitorigoto ${name}`
  const plan = planEpisodePush(anime, [file(stem, 49), file(stem, 50), file(stem, 51)])
  assert.deepEqual(anime, before)
  assert.equal(plan.code, 3)
  assert.deepEqual(plan.list.map(item => item.pushEpisodeNum), [49, 50, 51])
  assert.deepEqual(plan.list.map(item => item.bangumiID), [1000, 1001, 1002])
  assert.equal(anime.episodes[0].pushed, false)

  const hole = planEpisodePush(anime, [file(stem, 49), file(stem, 50), file(stem, 52)])
  assert.deepEqual(hole.list.map(item => item.pushEpisodeNum), [49, 50])
  assert.equal(hole.list.some(item => item.pushEpisodeNum === 52), false)
  assert.equal(anime.current_episode, 0)
  assert.equal(anime.episodes[3].pushed, false)
})

it('a season-relative 01 maps only when the filename names this season', () => {
  const name = '药屋少女的呢喃 第三季'
  const anime = row({ id: 568244, name, eps: 49, total: 12 })
  const plan = planEpisodePush(anime, [
    file(name, 1),
    file(name, 2),
    file(name, 4),
    file('药屋少女的呢喃', 1),
  ])
  assert.deepEqual(plan.list.map(item => item.pushEpisodeNum), [49, 50])
  assert.equal(plan.list.some(item => item.pushEpisodeNum === 52), false)
})

it('冰之城墙 - 15 matches 冰之城墙 第二季 and an earlier - 01 does not', () => {
  const anime = row({ id: 665390, name: '冰之城墙 第二季', eps: 15, total: 13 })
  const before = JSON.parse(JSON.stringify(anime))
  const plan = planEpisodePush(anime, [
    file('SweetSub | Koori no Jouheki 冰之城墙', 1),
    file('SweetSub | Koori no Jouheki 冰之城墙', 15),
    file('SweetSub | Koori no Jouheki 冰之城墙', 16),
    file('SweetSub | Koori no Jouheki 冰之城墙', 17),
  ])
  assert.deepEqual(anime, before)
  assert.deepEqual(plan.list.map(item => item.pushEpisodeNum), [15, 16, 17])
  assert.equal(titlesMatch('SweetSub | Koori no Jouheki 冰之城墙 - 25 [WebRip]', '冰之城墙 第二季'), true)
})

it('an alias continues the plan after episode 1', () => {
  const name = '黑暗召唤师在地下恋爱中'
  const anime = row({
    id: 630160,
    name,
    aliases: ['与暗黑召唤师秘密恋爱中'],
  })
  const before = JSON.parse(JSON.stringify(anime))
  const plan = planEpisodePush(anime, [
    file('Skymoon-Raws | 黑暗召喚師在地下戀愛中', 1),
    file('64bitsub 六四位元字幕組 | Dark Summoner to Dekiteiru 與暗黑召喚師秘密戀愛中', 2),
    file('64bitsub 六四位元字幕組 | Dark Summoner to Dekiteiru 與暗黑召喚師秘密戀愛中', 3),
    file('64bitsub 六四位元字幕組 | Dark Summoner to Dekiteiru 與暗黑召喚師秘密戀愛中', 4),
  ])
  assert.deepEqual(anime, before)
  assert.deepEqual(plan.list.map(item => item.pushEpisodeNum), [1, 2, 3, 4])
  assert.equal(anime.episodes[1].pushed, false)
})

it('沦落者之夜 does not match 愚者之夜', () => {
  assert.equal(titlesMatch('沦落者之夜 - 01 [WebRip]', '愚者之夜'), false)
  assert.equal(titlesMatch('ANi | 淪落者之夜 - 01', '愚者之夜'), false)
  const anime = row({ id: 661692, name: '愚者之夜' })
  const before = JSON.parse(JSON.stringify(anime))
  const plan = planEpisodePush(anime, [
    file('沦落者之夜', 1),
    file('沦落者之夜', 2),
    file('沦落者之夜', 3),
  ])
  assert.deepEqual(anime, before)
  assert.equal(plan.code, 1)
  assert.deepEqual(plan.list, [])
})

it('a stored sequel with eps 1 does not plan previous-season episode numbers', async () => {
  const stored = row({ id: 568244, name: '药屋少女的呢喃 第三季', eps: 1, total: 12 })
  const hits = [
    ...Array.from({ length: 12 }, (_, index) => file('药屋少女的呢喃', index + 1)),
    file('药屋少女的呢喃 第三季', 49),
    file('药屋少女的呢喃 第三季', 50),
    file('药屋少女的呢喃 第三季', 51),
    file('药屋少女的呢喃 第三季', 52),
    file('药屋少女的呢喃 第三季', 54),
  ]
  const planned: number[][] = []
  const result = await loadAndPlan(stored.id, {
    read: async () => stored,
    search: async () => ({ data: hits }),
    blacklist: [],
    refresh: async anime => ({
      ...anime,
      eps: 49,
      aliases: ['The Apothecary Diaries Season 3'],
    }),
  }, {
    setPlan(plan) {
      planned.push(plan.list.map((item: { pushEpisodeNum: number }) => item.pushEpisodeNum))
    },
    clearPlan() {},
  })
  assert.equal(result, 'UAEI#update-available#568244')
  assert.deepEqual(planned[0], [49, 50, 51, 52])
  assert.equal(planned[0].includes(1), false)
  assert.equal(planned[0].includes(53), false)
  assert.equal(planned[0].some(episode => episode >= 53), false)
})

it('冰之城墙 stored at eps 1 plans 15 through 26 after the Bangumi start is applied', async () => {
  const stored = row({ id: 665390, name: '冰之城墙 第二季', eps: 1, total: 13 })
  const hits = [
    ...Array.from({ length: 13 }, (_, index) => file('冰之城墙', index + 1)),
    ...Array.from({ length: 12 }, (_, index) => file('冰之城墙', index + 15)),
  ]
  const planned: number[][] = []
  await loadAndPlan(stored.id, {
    read: async () => stored,
    search: async () => ({ data: hits }),
    blacklist: [],
    refresh: async anime => ({ ...anime, eps: 15 }),
  }, {
    setPlan(plan) {
      planned.push(plan.list.map((item: { pushEpisodeNum: number }) => item.pushEpisodeNum))
    },
    clearPlan() {},
  })
  assert.deepEqual(planned[0], [15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26])
})

it('Bangumi aliases let 黑暗召唤师 match later filenames through episode 11', async () => {
  const stored = row({ id: 630160, name: '黑暗召唤师在地下恋爱中', total: 12 })
  const hits = [
    file('黑暗召唤师在地下恋爱中', 1),
    ...Array.from({ length: 10 }, (_, index) => file('Dark Summoner to Dekiteiru 與暗黑召喚師秘密戀愛中', index + 2)),
  ]
  const planned: number[][] = []
  await loadAndPlan(stored.id, {
    read: async () => stored,
    search: async () => ({ data: hits }),
    blacklist: [],
    refresh: async anime => ({
      ...anime,
      aliases: ['Dark Summoner to Dekiteiru', 'I\'m Dating a Dark Summoner!'],
    }),
  }, {
    setPlan(plan) {
      planned.push(plan.list.map((item: { pushEpisodeNum: number }) => item.pushEpisodeNum))
    },
    clearPlan() {},
  })
  assert.deepEqual(planned[0], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
})

it('愚者之夜 stays unmatched after Bangumi aliases are applied', async () => {
  const stored = row({ id: 661692, name: '愚者之夜' })
  const planned: number[][] = []
  const result = await loadAndPlan(stored.id, {
    read: async () => stored,
    search: async () => ({
      data: [file('沦落者之夜', 1), file('沦落者之夜', 2), file('沦落者之夜', 3)],
    }),
    blacklist: [],
    refresh: async anime => ({ ...anime, aliases: ['Fool Night'] }),
  }, {
    setPlan(plan) {
      planned.push(plan.list.map((item: { pushEpisodeNum: number }) => item.pushEpisodeNum))
    },
    clearPlan() {},
  })
  assert.equal(result, 'UAEI#no-need-update#661692')
  assert.deepEqual(planned, [])
})

it('Bangumi sort and aliases replace a stale stored sequel start', async () => {
  const stored = row({ id: 568244, name: '药屋少女的呢喃 第三季', eps: 1, total: 12 })
  const next = applyBangumiSeasonMeta(stored, {
    id: 568244,
    name: 'Kusuriya',
    name_cn: '药屋少女的呢喃 第三季',
    infobox: [{ key: '别名', value: [{ v: 'The Apothecary Diaries Season 3' }] }],
    episodes: [
      { id: 1, name: 'a', name_cn: '', sort: 49 },
      { id: 2, name: 'b', name_cn: '', sort: 50 },
    ],
  })
  assert.equal(next.eps, 49)
  assert.deepEqual(next.aliases, ['The Apothecary Diaries Season 3'])
  assert.throws(
    () => applyBangumiSeasonMeta(stored, {
      id: 568244,
      name: 'Kusuriya',
      name_cn: '药屋少女的呢喃 第三季',
      episodes: [{ id: 1, name: 'a', name_cn: '' }],
    }),
    /sequel start unknown/,
  )
})

it('an alias does not drop subgroup or language constraints from the match string', () => {
  const match = 'heibaiSub  Kuroiwa Medaka ni Watashi no Kawaii ga Tsuujinai  | WebRip | AVC-8bit 1080P AAC | CHT&JPN'
  const anime = {
    ...row({
      id: 494267,
      name: '我的可爱对黑岩目高不管用',
      current: 6,
      aliases: [
        '黑岩目高不把我的可爱放在眼里',
        'Kuroiwa Medaka ni Watashi no Kawaii ga Tsuujinai',
        'Medaka Kuroiwa Is Impervious to My Charms',
      ],
    }),
    name_phantom: match,
    query: 'Kuroiwa Medaka ni Watashi no Kawaii ga Tsuujinai',
  }
  const ncRaws07 = {
    text: '我的可爱对黑岩目高不管用 (EP 07) (CR 1920x1080 AVC AAC MKV)\n\n备用标题：Kuroiwa Medaka ni Watashi no Kawaii ga Tsuujinai',
    link: 'https://t.me/c/1328150145/42570',
    date: 1739811935,
  }
  const heibai06 = {
    text: 'heibaiSub  Kuroiwa Medaka ni Watashi no Kawaii ga Tsuujinai  06 | WebRip | AVC-8bit 1080P AAC | CHT&JPN',
    link: 'https://t.me/AnimeNep/109775',
    date: 1739636889,
  }
  assert.equal(titlesMatch(ncRaws07.text, match), false)
  assert.equal(titlesMatch(ncRaws07.text, 'Kuroiwa Medaka ni Watashi no Kawaii ga Tsuujinai'), true)
  const plan = planEpisodePush(anime, [heibai06, ncRaws07])
  assert.equal(plan.list.some(item => item.link === ncRaws07.link), false)
  assert.deepEqual(plan.list, [])
})

it('an unknown sequel start refuses to plan instead of falling back to episode 1', async () => {
  const stored = row({ id: 568244, name: '药屋少女的呢喃 第三季', eps: 1, total: 12 })
  await assert.rejects(
    () => loadAndPlan(stored.id, {
      read: async () => stored,
      search: async () => ({ data: [file('药屋少女的呢喃', 1)] }),
      blacklist: [],
      refresh: async () => {
        throw new Error('sequel start unknown')
      },
    }, { setPlan() {}, clearPlan() {} }),
    /sequel start unknown/,
  )
})
