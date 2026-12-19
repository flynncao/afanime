export type ConversationTextDecision =
  | { kind: 'empty' }
  | { kind: 'exit' }
  | { kind: 'rejected-command' }
  | { kind: 'value', value: string }

export function classifyConversationText(text: string | undefined): ConversationTextDecision {
  if (!text)
    return { kind: 'empty' }
  if (text === '/exit')
    return { kind: 'exit' }
  if (text.startsWith('/'))
    return { kind: 'rejected-command' }
  return { kind: 'value', value: text }
}

export async function collectMenuTextInput(opts: {
  prompt: () => Promise<unknown>
  waitForText: () => Promise<string | undefined>
  reply: (message: string) => Promise<unknown>
}): Promise<string | null> {
  let msg: string | undefined = ''
  do {
    await opts.prompt()
    msg = await opts.waitForText()
    const decision = classifyConversationText(msg)
    if (decision.kind === 'empty') {
      await opts.reply('输入有误，请重新输入')
      msg = ''
    }
    else if (decision.kind === 'rejected-command') {
      await opts.reply('未接受该输入。请重新输入，或输入/exit退出')
      msg = ''
    }
    else if (decision.kind === 'exit') {
      await opts.reply('退出成功')
      return null
    }
    else {
      msg = decision.value
    }
  } while (!msg)
  return msg
}
