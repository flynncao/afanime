import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { register } from 'node:module'
import { it } from 'node:test'
import { fileURLToPath } from 'node:url'

process.env.BOT_TOKEN ??= '123:abcfedghijklmn'
process.env.GROUP_CHAT_ID ??= '-1003145216234'
process.env.MONGO_DB_URL ??= 'mongodb://localhost:27017/afanime'
process.env.REAL_SEARCH_URI ??= 'https://search.acgn.es'

register('./swc-load.mjs', import.meta.url)

const { default: store } = await import('../src/databases/store.ts')
const { AnimeModel } = await import('../src/models/Anime.ts')
const { activeJobs, updateAnimeLibraryMetaInfo } = await import('../src/modules/crons/jobs.ts')
const { STATUS } = await import('../src/types/index.ts')

it('a rejected admin failure notice does not exit the process', () => {
  const child = fileURLToPath(new URL('./notice-crash-child.mjs', import.meta.url))
  const result = spawnSync(process.execPath, [
    '--experimental-transform-types',
    '--import',
    './test/register.mjs',
    child,
  ], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    encoding: 'utf8',
    env: process.env,
  })
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`)
  assert.match(result.stdout, /notice child still running/)
})

it('a failing error notice in the weekly meta loop does not skip later anime', async () => {
  const fetched: number[] = []
  const notices: string[] = []
  const rows = [
    { id: 1, status: STATUS.AIRED, name_cn: '坏档' },
    { id: 2, status: STATUS.COMPLETED, name_cn: '完结番' },
    { id: 622206, status: STATUS.AIRED, name_cn: '尼古喵喵' },
  ]
  const originalFind = AnimeModel.find.bind(AnimeModel)
  const originalFindOne = AnimeModel.findOne.bind(AnimeModel)
  AnimeModel.find = (async () => rows) as typeof AnimeModel.find
  AnimeModel.findOne = (async (query: { id?: number }) => {
    const id = query.id ?? 0
    fetched.push(id)
    throw new Error(`meta fetch failed for ${id}`)
  }) as typeof AnimeModel.findOne
  store.bot = {
    api: {
      sendMessage: async (_chat: string, text: string) => {
        notices.push(text)
        if (text.startsWith('❗'))
          throw new Error('telegram 400 admin notice')
        return { message_id: notices.length }
      },
    },
  } as typeof store.bot

  try {
    updateAnimeLibraryMetaInfo()
    await Promise.allSettled([...activeJobs])
    assert.deepEqual(fetched, [1, 622206])
    assert.equal(notices.some(text => text.includes('更新「1」元信息失败')), true)
    assert.equal(notices.some(text => text.includes('更新「622206」元信息失败')), true)
    assert.equal(notices.some(text => text.includes('元信息拉取完成')), true)
    assert.equal(rows[1].status, STATUS.COMPLETED)
  }
  finally {
    AnimeModel.find = originalFind
    AnimeModel.findOne = originalFindOne
  }
})
