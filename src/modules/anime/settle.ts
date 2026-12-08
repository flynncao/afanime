export async function settleDiscovery(animeID: number, task: () => Promise<string>, onError: (error: unknown) => void = () => {}): Promise<string> {
  try {
    const result = await task()
    if (typeof result !== 'string' || result.length === 0)
      return `UAEI#error#${animeID}`
    return result
  }
  catch (error) {
    onError(error)
    return `UAEI#error#${animeID}`
  }
}
