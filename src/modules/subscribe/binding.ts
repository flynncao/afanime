export interface StoredBangumiBinding {
  telegramUserId: number
  telegramChatId: number
  bangumiUserId: number
  bangumiUsername: string
  accessToken: string
  boundAt: Date
}

export interface BindingStore {
  get: (telegramUserId: number) => Promise<StoredBangumiBinding | null>
  save: (binding: StoredBangumiBinding) => Promise<void>
  remove: (telegramUserId: number) => Promise<boolean>
}
