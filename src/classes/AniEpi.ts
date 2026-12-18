import Logger from '../utils/logger.js'
import { titlesMatch } from '../utils/string.js'
import type { IAnime } from '../types/index.js'
import type { AniSub } from './AniSub.js'

interface RSEpiInfo {
  num: number
  title: string
  link: string
}
export class AniEpi {
  private num: number
  private title: string
  private parent: AniSub
  private link: string

  public setParent(parent: AniSub) {
    this.parent = parent
  }

  public setLink(link: string) {
    this.link = link
  }

  constructor(rsEpisodeInfo: RSEpiInfo, parent: AniSub) {
    this.num = rsEpisodeInfo.num
    this.title = rsEpisodeInfo.title
    this.link = rsEpisodeInfo.link
    this.parent = parent
  }

  public isAllInfoValid(blacklist: string[] = []): boolean {
    return this.isValidLink() && this.isValidNum() && this.isValidEpisode() && this.isValidTitle(blacklist)
  }

  private isValidEpisode(): boolean {
    const episodes = this.parent.getAnimeInstance().episodes
    const epStartNum = this.parent.getAnimeInstance().eps!
    if (!episodes || !epStartNum)
      return false
    const slot = episodes[this.num - epStartNum]
    // A real Bangumi slot is enough. Empty name/name_cn used to reject the episode and leave the cursor unchanged.
    if (!slot || slot.id === undefined || slot.id === null) {
      Logger.logError('isValidEpisode Error', this.num, this.title, this.link)
      return false
    }
    return true
  }

  private isValidLink(): boolean {
    const isValidLink = this.link !== null && this.link !== ''
    if (!isValidLink)
      Logger.logError('isValidLink Error', this.num, this.title, this.link)
    return isValidLink
  }

  private isValidNum(): boolean {
    const epStartNum = this.parent.getAnimeInstance().eps!
    const totalEpisodesCount = this.parent.getAnimeInstance().episodes?.length
    if (!totalEpisodesCount || !epStartNum)
      return false
    const isValidNum = this.num !== null && this.num >= epStartNum && this.num <= (totalEpisodesCount + epStartNum - 1)
    if (!isValidNum)
      Logger.logError('isValidNum Error', this.num, this.title, this.link)
    return isValidNum
  }

  private isValidTitle(blacklist: string[] = []): boolean {
    const anime = this.parent.getAnimeInstance()
    if (!anime)
      return false
    const isValidTitle = candidateTitles(anime).some(name => titlesMatch(this.title, name, blacklist))
    if (this.title && !isValidTitle)
      Logger.logError('isValidTitle Error', this.num, this.title, this.link)
    return isValidTitle
  }

  public printResult() {
    Logger.logInfo(`${this.isAllInfoValid()}-Episode ${this.num} - ${this.title} - ${this.link}`, 'validLink:', this.isValidLink(), 'validNum:', this.isValidNum(), 'validTitle:', this.isValidTitle())
  }

  public getTitle(): string {
    return this.title
  }
}

function candidateTitles(anime: IAnime): string[] {
  const primary = (anime.name_phantom || anime.name_cn || '').trim()
  const extra = Array.isArray(anime.aliases) ? anime.aliases : []
  const seen = new Set<string>()
  const names: string[] = []
  for (const name of [primary, ...extra]) {
    const trimmed = String(name || '').trim()
    if (!trimmed || seen.has(trimmed))
      continue
    seen.add(trimmed)
    names.push(trimmed)
  }
  return names
}
