import { existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const srcRoot = new URL('../src/', import.meta.url)

function rewrite(specifier, parentURL) {
  if (specifier.startsWith('#root/') || specifier.startsWith('@/')) {
    const rest = specifier.slice(specifier.indexOf('/') + 1).replace(/\.js$/, '.ts')
    const file = new URL(rest, srcRoot)
    if (existsSync(fileURLToPath(file)))
      return file.href
  }
  if (parentURL && specifier.startsWith('.') && specifier.endsWith('.js')) {
    const file = new URL(`${specifier.slice(0, -3)}.ts`, parentURL)
    if (existsSync(fileURLToPath(file)))
      return file.href
  }
  return null
}

export async function resolve(specifier, context, nextResolve) {
  const redirected = rewrite(specifier, context.parentURL)
  if (redirected)
    return nextResolve(redirected, context)
  return nextResolve(specifier, context)
}

export const testRoot = pathToFileURL(fileURLToPath(srcRoot)).href
