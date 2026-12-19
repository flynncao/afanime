import { getModelForClass, prop } from '@typegoose/typegoose'
import type { StoredBangumiBinding } from '#root/modules/subscribe/binding.js'

export class BangumiBinding {
  @prop({ required: true, unique: true, index: true })
  public telegramUserId!: number

  @prop({ required: true })
  public telegramChatId!: number

  @prop({ required: true })
  public bangumiUserId!: number

  @prop({ required: true })
  public bangumiUsername!: string

  @prop({ required: true, select: false })
  public accessToken!: string

  @prop({ required: true })
  public boundAt!: Date
}

export const BangumiBindingModel = getModelForClass(BangumiBinding)

export async function readBangumiBinding(telegramUserId: number): Promise<StoredBangumiBinding | null> {
  const row = await BangumiBindingModel.findOne({ telegramUserId }).select('+accessToken')
  if (!row)
    return null
  return {
    telegramUserId: row.telegramUserId,
    telegramChatId: row.telegramChatId,
    bangumiUserId: row.bangumiUserId,
    bangumiUsername: row.bangumiUsername,
    accessToken: row.accessToken,
    boundAt: row.boundAt,
  }
}

export async function saveBangumiBinding(binding: StoredBangumiBinding): Promise<void> {
  await BangumiBindingModel.updateOne(
    { telegramUserId: binding.telegramUserId },
    {
      telegramUserId: binding.telegramUserId,
      telegramChatId: binding.telegramChatId,
      bangumiUserId: binding.bangumiUserId,
      bangumiUsername: binding.bangumiUsername,
      accessToken: binding.accessToken,
      boundAt: binding.boundAt,
    },
    { upsert: true },
  )
}

export async function deleteBangumiBinding(telegramUserId: number): Promise<boolean> {
  const result = await BangumiBindingModel.deleteOne({ telegramUserId })
  return result.deletedCount > 0
}

export async function listBangumiBindings(): Promise<StoredBangumiBinding[]> {
  const rows = await BangumiBindingModel.find().select('+accessToken')
  return rows.map(row => ({
    telegramUserId: row.telegramUserId,
    telegramChatId: row.telegramChatId,
    bangumiUserId: row.bangumiUserId,
    bangumiUsername: row.bangumiUsername,
    accessToken: row.accessToken,
    boundAt: row.boundAt,
  }))
}
