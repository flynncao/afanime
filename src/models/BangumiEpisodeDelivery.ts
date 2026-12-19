import { getModelForClass, index, prop } from '@typegoose/typegoose'

@index({ telegramUserId: 1, episodeId: 1 }, { unique: true })
export class BangumiEpisodeDelivery {
  @prop({ required: true, index: true })
  public telegramUserId!: number

  @prop({ required: true })
  public episodeId!: number

  @prop({ required: true })
  public subjectId!: number

  @prop({ required: true })
  public deliveredAt!: Date
}

export const BangumiEpisodeDeliveryModel = getModelForClass(BangumiEpisodeDelivery)

export async function hasBangumiEpisodeDelivery(telegramUserId: number, episodeId: number): Promise<boolean> {
  const row = await BangumiEpisodeDeliveryModel.exists({ telegramUserId, episodeId })
  return row !== null
}

export async function recordBangumiEpisodeDelivery(
  telegramUserId: number,
  episodeId: number,
  subjectId: number,
): Promise<void> {
  await BangumiEpisodeDeliveryModel.updateOne(
    { telegramUserId, episodeId },
    {
      $setOnInsert: {
        telegramUserId,
        episodeId,
        subjectId,
        deliveredAt: new Date(),
      },
    },
    { upsert: true },
  )
}
