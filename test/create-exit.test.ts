import assert from 'node:assert/strict'
import { register } from 'node:module'
import { it } from 'node:test'

process.env.BOT_TOKEN ??= '123:abcfedghijklmn'
process.env.GROUP_CHAT_ID ??= '-1003145216234'
process.env.MONGO_DB_URL ??= 'mongodb://localhost:27017/afanime'
process.env.REAL_SEARCH_URI ??= 'https://search.acgn.es'

register('./swc-load.mjs', import.meta.url)

const { createNewConversation } = await import('../src/middlewares/conversation.ts')
const { AnimeModel } = await import('../src/models/Anime.ts')

function fakeConversation(texts: string[]) {
  return {
    waitFor: async () => ({ update: { message: { text: texts.shift() } } }),
    external: (fn: () => Promise<void>) => {
      void fn()
    },
  }
}

it('typing /exit as the first /create query cancels instead of creating', async () => {
  const replies: string[] = []
  let saved = 0
  const originalSave = AnimeModel.prototype.save
  AnimeModel.prototype.save = (async function save() {
    saved += 1
    return this
  }) as typeof AnimeModel.prototype.save
  try {
    await createNewConversation(fakeConversation(['501963,9', '/exit']) as never, {
      reply: async (message: string) => {
        replies.push(message)
      },
    } as never)
    await new Promise(resolve => setTimeout(resolve, 20))
    assert.equal(replies.includes('退出成功'), true)
    assert.equal(saved, 0)
    assert.equal(replies.some(message => message.includes('创建成功')), false)
  }
  finally {
    AnimeModel.prototype.save = originalSave
  }
})
