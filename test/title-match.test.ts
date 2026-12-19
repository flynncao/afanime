import assert from 'node:assert/strict'
import { it } from 'node:test'
import { planEpisodePush } from '../src/modules/anime/plan.ts'
import { extractEpisodeNumber, titlesMatch } from '../src/utils/string.ts'
import { STATUS } from '../src/types/index.ts'

const lycorisFile = 'ANi | Lycoris Recoil 莉可麗絲 #lycoris 莉可麗絲：友誼是時間的竊賊 - 02  1080P | Baha | WEB-DL | AAC AVC | CHT'
const gameCenterS01E02 = '与游戏中心的少女异文化交流的故事 - S01E02 -  三明治摆烂组&Prejudice-Studio | 简日内嵌 | H264 8bit 1080P'
const ncRawsEp01 = '遊樂場少女的異文化交流 (EP 01) (ABEMA 1920x1080 AVC AAC MP4)'

function episode(id: number, sort: number) {
  return { id, name: `第${sort}话`, name_cn: '', videoLink: '', pushed: false }
}

function anime(over: Record<string, unknown> = {}) {
  const total = Number(over.total_episodes ?? 12)
  const eps = Number(over.eps ?? 1)
  return {
    id: 1,
    name_cn: '莉可丽丝 友谊是时间的窃贼',
    name_phantom: '莉可丽丝 友谊是时间的窃贼',
    query: '莉可丽丝',
    threadID: 9,
    current_episode: 0,
    last_episode: 0,
    total_episodes: total,
    eps,
    status: STATUS.AIRED,
    episodes: Array.from({ length: total }, (_, index) => episode(1000 + index + 1, eps + index)),
    summary: '',
    name: '',
    platform: 'TV',
    ...over,
  }
}

it('a colon-free Lycoris pattern matches the punctuated ANi filename', () => {
  assert.equal(titlesMatch(lycorisFile, '莉可麗絲 友誼是時間的竊賊'), true)
  assert.equal(titlesMatch(lycorisFile, '莉可麗絲：友誼是時間的竊賊'), true)
  assert.equal(extractEpisodeNumber(lycorisFile), 2)
})

it('the game-center S01E02 filename matches and reads episode 2', () => {
  assert.equal(titlesMatch(gameCenterS01E02, '与游戏中心的少女异文化交流的故事'), true)
  assert.equal(extractEpisodeNumber(gameCenterS01E02), 2)
})

it('the NC-Raws EP 01 filename matches and reads episode 1', () => {
  assert.equal(titlesMatch(ncRawsEp01, '游乐场少女的异文化交流'), true)
  assert.equal(titlesMatch(ncRawsEp01, '遊樂場少女的異文化交流'), true)
  assert.equal(extractEpisodeNumber(ncRawsEp01), 1)
})

it('愚者之夜 still does not match 沦落者之夜', () => {
  assert.equal(titlesMatch('沦落者之夜 - 01 [WebRip]', '愚者之夜'), false)
  assert.equal(titlesMatch('ANi | 淪落者之夜 - 01', '愚者之夜'), false)
})

it('the Lycoris episode 2 file plans only after episode 1 is already current', () => {
  const row = anime({
    id: 394542,
    name_cn: '莉可丽丝',
    name_phantom: '莉可麗絲 友誼是時間的竊賊',
    current_episode: 1,
    total_episodes: 13,
  })
  const before = JSON.parse(JSON.stringify(row))
  const plan = planEpisodePush(row, [{
    text: lycorisFile,
    link: 'https://t.me/AnimeNep/lycoris-02',
    date: 1_780_000_000,
  }])
  assert.deepEqual(row, before)
  assert.equal(plan.code, 3)
  assert.deepEqual(plan.list.map(item => item.pushEpisodeNum), [2])
})

it('a later Lycoris file does not skip a missing episode 1', () => {
  const row = anime({
    id: 394542,
    name_cn: '莉可丽丝',
    name_phantom: '莉可麗絲 友誼是時間的竊賊',
    current_episode: 0,
    total_episodes: 13,
  })
  const plan = planEpisodePush(row, [{
    text: lycorisFile,
    link: 'https://t.me/AnimeNep/lycoris-02',
    date: 1_780_000_000,
  }])
  assert.equal(plan.code, 1)
  assert.deepEqual(plan.list, [])
  assert.equal(row.current_episode, 0)
})

it('the game-center and NC-Raws files plan their own episode numbers', () => {
  const gameCenter = anime({
    id: 547888,
    name_cn: '与游戏中心的少女异文化交流的故事',
    name_phantom: '与游戏中心的少女异文化交流的故事',
    current_episode: 1,
    total_episodes: 12,
  })
  const gamePlan = planEpisodePush(gameCenter, [{
    text: gameCenterS01E02,
    link: 'https://t.me/AnimeNep/115175',
    date: 1_752_515_630,
  }])
  assert.deepEqual(gamePlan.list.map(item => item.pushEpisodeNum), [2])

  const ncRaws = anime({
    id: 547888,
    name_cn: '游乐场少女的异文化交流',
    name_phantom: '游乐场少女的异文化交流',
    current_episode: 0,
    total_episodes: 12,
  })
  const ncPlan = planEpisodePush(ncRaws, [{
    text: ncRawsEp01,
    link: 'https://t.me/AnimeNep/nc-01',
    date: 10,
  }])
  assert.deepEqual(ncPlan.list.map(item => item.pushEpisodeNum), [1])
})
