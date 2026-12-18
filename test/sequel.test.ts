import assert from 'node:assert/strict'
import { it } from 'node:test'
import { planEpisodePush } from '../src/modules/anime/plan.ts'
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
