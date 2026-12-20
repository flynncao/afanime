// https://github.com/you-dont-need/You-Dont-Need-Lodash-Underscore
export function isEmpty(obj: unknown): boolean {
  const value = (obj || {}) as object
  return (value.constructor === Object || value.constructor === Array) && Object.entries(value).length === 0
}
