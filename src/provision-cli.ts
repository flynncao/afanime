import mongoose from 'mongoose'
import { Bot } from 'grammy'
import 'dotenv/config'
import store from '#root/databases/store.js'
import { config } from '#root/config/index.js'
import { connectMongodb } from '#root/utils/mongodb.js'
import { formatProvisionReport, runSeasonalProvision } from '#root/modules/anime/provision.js'
import { normalizeLimit } from '#root/modules/anime/season.js'

function readOptions(argv: string[]) {
  const dryRun = argv.includes('--dry-run')
  const limitFlag = argv.find(arg => arg.startsWith('--limit='))
  const limit = limitFlag ? Number(limitFlag.slice('--limit='.length)) : undefined
  return { dryRun, limit: limitFlag ? normalizeLimit(limit) : undefined }
}

const options = readOptions(process.argv.slice(2))
store.bot = new Bot(config.botToken)
await connectMongodb()
if (mongoose.connection.readyState < 1) {
  console.error('MongoDB did not connect')
  process.exit(1)
}
const report = await runSeasonalProvision(options)
console.log(formatProvisionReport(report))
await mongoose.disconnect()
process.exit(report.failed.length > 0 ? 1 : 0)
