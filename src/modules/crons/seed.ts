export interface CronSeed {
  key: string
  value: string
  enabled: boolean
}

export interface StoredCron {
  key: string
  value?: string
  enabled?: boolean
}

export const BUILTIN_CRONS: CronSeed[] = [
  { key: 'updateAnimeLibraryEpisodesInfo', value: '0 0 8 * * *', enabled: true },
  { key: 'updateAnimeLibraryMetaInfo', value: '0 0 0 * * 1', enabled: true },
  { key: 'timestamp', value: '*/1 * * * *', enabled: false },
  { key: 'provisionSeasonalTop', value: '0 30 7 * * *', enabled: true },
]

export function resolveCronJobs(existing: StoredCron[]): { insert: CronSeed[], jobs: CronSeed[] } {
  const byKey = new Map(existing.map(row => [row.key, row]))
  const insert: CronSeed[] = []
  const jobs = BUILTIN_CRONS.map((seed) => {
    const saved = byKey.get(seed.key)
    if (!saved) {
      insert.push({ ...seed })
      return { ...seed }
    }
    return {
      key: seed.key,
      value: saved.value || seed.value,
      enabled: typeof saved.enabled === 'boolean' ? saved.enabled : seed.enabled,
    }
  })
  return { insert, jobs }
}
