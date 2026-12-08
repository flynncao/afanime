import { ZH_TO_SIMPLIFIED } from './zh-fold-data.js'

// export function extractEpisodeNumber(inputString: string) {

//   // Define the regular expression pattern to match episode numbers
//   const regex = /\b(\d+)(?:END)?\b/g

//   // Use the match method on the input string to find the first match
//   const match = inputString.match(regex)

//   // Return the matched episode number without "END" suffix
//   return match ? Number.parseInt(match[0], 10) : null
// }

export function extractEpisodeNumber(inputString: string) {
  const seasonEpisode = inputString.match(/S\d{1,2}E(\d{1,3})/i)
  if (seasonEpisode)
    return Number(seasonEpisode[1])

  // Sub groups sometimes glue the episode to the resolution: "- 41080p" is episode 4.
  const glued = inputString.match(/[-–—]\s*(\d{1,2})1080p/i)
  if (glued)
    return Number(glued[1])

  const regex = /\b(\d{2})(?:v2)?(?:END)?\b/g
  const match = inputString.match(regex)
  const rawNum = match ? String(match[0]) : null
  if (!rawNum)
    return Number.NaN
  if (rawNum.includes('END'))
    return Number(rawNum.slice(0, rawNum.indexOf('END')))

  else if (rawNum.match(/v\d+/))
    return Number(rawNum.slice(0, rawNum.indexOf('v')))

  else
    return Number(rawNum)
}

export function objToString(obj: any) {
  return JSON.stringify(obj, null, 2)
}

export function foldChinese(input: string): string {
  let folded = ''
  for (const char of input)
    folded += ZH_TO_SIMPLIFIED[char] ?? char
  return folded
}

export function titlesMatch(text: string, phantom: string, blacklist: string[] = []): boolean {
  let pattern = phantom || ''
  if (!pattern.includes('|') && pattern.includes(','))
    pattern = pattern.replaceAll(',', '|')
  const parts = pattern.split('|').map(part => foldChinese(normalizedAnimeTitle(part.trim()))).filter(Boolean)
  if (parts.length === 0)
    return false
  if (blacklist.some(item => item && (text.includes(item) || foldChinese(text).includes(foldChinese(item)))))
    return false
  const foldedText = foldChinese(normalizedAnimeTitle(text))
  return parts.every(part => foldedText.includes(part))
}

export function normalizedAnimeTitle(inputString: string): string {
  // The hyphen is at the end so it is literal. Between two characters it was a range that deleted CJK.
  const reg = /[\s【】!！・「」.。（）/\\［］『』×☆★♪-]/g
  return inputString.replace(reg, '')
}
