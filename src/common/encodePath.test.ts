import { expect, test } from 'vitest'
import { encodePath } from './encodePath'

test('encodePath encodes each segment and keeps the slashes', () => {
  expect(encodePath('a b/c?d/e')).toBe('a%20b/c%3Fd/e')
})
