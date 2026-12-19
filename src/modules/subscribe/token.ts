const TOKEN_PATTERN = /^[\w.~+/=-]+$/

export function normalizeAccessToken(raw: string | undefined): string {
  if (!raw)
    return ''
  return raw.trim().replace(/^Bearer\s+/i, '').trim()
}

export function looksLikeAccessToken(raw: string | undefined): boolean {
  const token = normalizeAccessToken(raw)
  return token.length >= 20 && TOKEN_PATTERN.test(token)
}

export function redactSecret(text: string, secret: string | undefined): string {
  if (!secret)
    return text
  return text.split(secret).join('[redacted]')
}

export function safeErrorText(error: unknown, secret?: string): string {
  let text = 'unknown error'
  if (error && typeof error === 'object') {
    const description = (error as { description?: unknown }).description
    if (typeof description === 'string' && description) {
      text = description
    }
    else {
      const message = (error as { message?: unknown }).message
      if (typeof message === 'string' && message)
        text = message
    }
  }
  else if (typeof error === 'string' && error) {
    text = error
  }
  else {
    text = 'unknown error'
  }
  return redactSecret(text, secret)
}
