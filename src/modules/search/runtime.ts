import { searchSubjectsBody, trackStatusFromRow } from './card.js'
import type { SearchDeps } from './commands.js'
import { useFetchBangumiSubjectInfo, useSearchBangumiSubjects } from '#root/api/bangumi.js'
import { readSingleAnime } from '#root/models/Anime.js'
import { BangumiBindingModel } from '#root/models/BangumiBinding.js'

export function productionSearchDeps(): SearchDeps {
  return {
    async search(keyword) {
      return useSearchBangumiSubjects(searchSubjectsBody(keyword), 5)
    },
    async subject(id) {
      return useFetchBangumiSubjectInfo(id)
    },
    async track(id) {
      const row = await readSingleAnime(id)
      return trackStatusFromRow(row)
    },
    async bound(telegramUserId) {
      const row = await BangumiBindingModel.findOne({ telegramUserId })
      return row !== null
    },
  }
}
