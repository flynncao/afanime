import assert from 'node:assert/strict'
import { it } from 'node:test'
import { resolveCronJobs } from '../src/modules/crons/seed.ts'

const older = [
  { key: 'updateAnimeLibraryEpisodesInfo', value: '0 0 9 * * *', enabled: true },
  { key: 'updateAnimeLibraryMetaInfo', value: '0 0 0 * * 1', enabled: true },
  { key: 'timestamp', value: '*/5 * * * *', enabled: false },
]

it('an existing cron collection still gains the seasonal job', () => {
  const { insert, jobs } = resolveCronJobs(older)
  assert.deepEqual(insert, [{ key: 'provisionSeasonalTop', value: '0 30 7 * * *', enabled: true }])
  const seasonal = jobs.find(job => job.key === 'provisionSeasonalTop')
  assert.equal(seasonal?.value, '0 30 7 * * *')
  assert.equal(seasonal?.enabled, true)
  assert.equal(jobs.find(job => job.key === 'updateAnimeLibraryEpisodesInfo')?.value, '0 0 9 * * *')
  assert.equal(jobs.find(job => job.key === 'timestamp')?.value, '*/5 * * * *')
  assert.equal(jobs.find(job => job.key === 'timestamp')?.enabled, false)
})

it('an empty cron collection seeds every builtin, including the seasonal job', () => {
  const { insert, jobs } = resolveCronJobs([])
  assert.equal(insert.length, jobs.length)
  assert.equal(insert.some(job => job.key === 'provisionSeasonalTop' && job.enabled && job.value === '0 30 7 * * *'), true)
  assert.equal(jobs.some(job => job.key === 'updateAnimeLibraryEpisodesInfo'), true)
})

it('a seasonal row already saved is not inserted again', () => {
  const { insert, jobs } = resolveCronJobs([
    ...older,
    { key: 'provisionSeasonalTop', value: '0 15 7 * * *', enabled: false },
  ])
  assert.deepEqual(insert, [])
  const seasonal = jobs.find(job => job.key === 'provisionSeasonalTop')
  assert.equal(seasonal?.value, '0 15 7 * * *')
  assert.equal(seasonal?.enabled, false)
})
