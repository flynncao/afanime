export async function updateEachAnime<T>(
  animes: T[],
  step: (anime: T) => Promise<boolean>,
  onError: (anime: T, error: unknown) => void,
): Promise<number> {
  let willUpdate = 0
  for (const anime of animes) {
    try {
      if (await step(anime))
        willUpdate += 1
    }
    catch (error) {
      onError(anime, error)
    }
  }
  return willUpdate
}
