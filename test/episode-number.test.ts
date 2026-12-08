import assert from 'node:assert/strict'
import { it } from 'node:test'
import { extractEpisodeNumber } from '../src/utils/string.ts'

it('episode number reads S01E13 and a resolution glued to the episode', () => {
  assert.equal(extractEpisodeNumber('NEST | Witch Hat Atelier 尖帽子的魔法工房 - S01E13 [CR WEB-DL 1080p]'), 13)
  assert.equal(extractEpisodeNumber('与游戏中心的少女异文化交流的故事 - S01E02'), 2)
  assert.equal(extractEpisodeNumber('樱桃花字幕组 | 尼古喵喵 Yanineko - 41080p | 简日内嵌'), 4)
  assert.equal(extractEpisodeNumber('樱桃花字幕组 | 尼古喵喵 Yanineko -31080p | 简日内嵌'), 3)
  assert.equal(extractEpisodeNumber('ANi | 敗北女角太多了！ - 12  1080P | Baha'), 12)
  assert.equal(extractEpisodeNumber('Mushoku Tensei 無職轉生 | 09 | BIG5 | 1080P'), 9)
  assert.equal(Number.isNaN(extractEpisodeNumber('1920x1080 AVC AAC')), true)
})
