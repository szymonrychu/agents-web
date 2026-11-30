/** A slash-separated name as a URL path: each segment percent-encoded on its own, the slashes kept. */
export const encodePath = (name: string): string => name.split('/').map(encodeURIComponent).join('/')
