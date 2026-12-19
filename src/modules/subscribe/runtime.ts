import { bangumiUserApi } from './bangumi.js'
import type { SubscribeDeps } from './service.js'
import { readAnimes } from '#root/models/Anime.js'
import {
  deleteBangumiBinding,
  readBangumiBinding,
  saveBangumiBinding,
} from '#root/models/BangumiBinding.js'

export function productionSubscribeDeps(): SubscribeDeps {
  return {
    store: {
      get: readBangumiBinding,
      save: saveBangumiBinding,
      remove: deleteBangumiBinding,
    },
    bangumi: bangumiUserApi,
    tracked: async () => {
      const rows = await readAnimes()
      return rows.map(row => ({ id: row.id, name_cn: row.name_cn }))
    },
  }
}
