import { register } from 'node:module'

register('./resolve-ts.mjs', import.meta.url)

function ascii(value) {
  return typeof value === 'string' ? value.replace(/[^\t\n\r\x20-\x7E]/g, '?') : value
}

for (const method of ['log', 'info', 'debug', 'warn', 'error']) {
  const original = console[method].bind(console)
  console[method] = (...args) => {
    original(...args.map(ascii))
  }
}
