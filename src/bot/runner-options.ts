import type { RunOptions } from '@grammyjs/runner'
import type { Update } from 'grammy/types'

const allowedUpdates = [
  'message',
  'edited_message',
  'channel_post',
  'edited_channel_post',
  'callback_query',
] as const satisfies ReadonlyArray<Exclude<keyof Update, 'update_id'>>

export const runnerOptions = {
  runner: {
    fetch: {
      allowed_updates: allowedUpdates,
    },
  },
} as const satisfies RunOptions<Update>
