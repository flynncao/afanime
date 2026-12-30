import { getModelForClass, index, prop } from '@typegoose/typegoose'

@index({ telegramUserId: 1, subjectId: 1 }, { unique: true })
export class BangumiTrackRequest {
  @prop({ required: true, index: true })
  public telegramUserId!: number

  @prop({ required: true, index: true })
  public subjectId!: number

  @prop({ required: true })
  public requestedAt!: Date
}

export const BangumiTrackRequestModel = getModelForClass(BangumiTrackRequest)

export async function hasBangumiTrackRequest(telegramUserId: number, subjectId: number): Promise<boolean> {
  const row = await BangumiTrackRequestModel.exists({ telegramUserId, subjectId })
  return row !== null
}

export async function recordBangumiTrackRequest(telegramUserId: number, subjectId: number): Promise<void> {
  await BangumiTrackRequestModel.updateOne(
    { telegramUserId, subjectId },
    {
      $setOnInsert: {
        telegramUserId,
        subjectId,
        requestedAt: new Date(),
      },
    },
    { upsert: true },
  )
}

export async function listBangumiTrackRequesterIds(subjectId: number): Promise<number[]> {
  const rows = await BangumiTrackRequestModel.find({ subjectId }).select('telegramUserId')
  return rows.map(row => row.telegramUserId)
}
