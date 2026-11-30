/** @param body a string or JSON value. @param max the longest text kept. @returns its text, cut at `max` characters with "...". */
export const preview = (body: unknown, max: number): string => {
  const text = typeof body === 'string' ? body : JSON.stringify(body) ?? ''
  return text.length > max ? `${text.slice(0, max)}...` : text
}
