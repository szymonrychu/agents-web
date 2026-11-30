/**
 * Deep link, reload and Back/Forward for the routed sections (sessions, specs, approvals, vault), against the mocked
 * backends of fixtures.ts. Each section names one list, one item (opened from the list, so the open is a push) and one
 * unknown item; the same three behaviours run for every section.
 */
import { expect, test, type Page } from '@playwright/test'
import { mockApi } from './mockApi'

interface Section {
  name: string
  list: string
  item: string
  /** Opens the item from the list (a navigation that pushes). */
  open: (page: Page) => Promise<void>
  /** What the list shows. */
  onList: (page: Page) => Promise<void>
  /** What the item shows. */
  onItem: (page: Page) => Promise<void>
  unknown: string
  /** What the unknown item shows. */
  onUnknown: (page: Page) => Promise<void>
}

const notFound = (page: Page) => expect(page.getByTestId('not-found')).toBeVisible()

const SECTIONS: Section[] = [
  {
    name: 'sessions',
    list: '/sessions',
    item: '/sessions/alpha-session',
    // Phone layout: rows are cards whose actions sit behind a menu button.
    open: async (page) => {
      await page.getByRole('button', { name: 'Actions for Session alpha-session' }).click()
      await page.getByRole('menuitem', { name: 'Open alpha-session' }).click()
    },
    onList: (page) => expect(page.getByRole('button', { name: 'Actions for Session alpha-session' })).toBeVisible(),
    onItem: (page) => expect(page.getByTestId('workspace')).toHaveAttribute('data-session', 's1'),
    unknown: '/sessions/nope',
    onUnknown: notFound,
  },
  {
    name: 'specs',
    list: '/specs',
    item: '/specs/S-1',
    open: (page) => page.getByRole('link', { name: 'S-1', exact: true }).first().click(),
    onList: (page) => expect(page.getByTestId('specs-list-route')).toBeVisible(),
    onItem: (page) => expect(page.getByRole('heading', { name: 'Phone layout' })).toBeVisible(),
    unknown: '/specs/S-9',
    onUnknown: (page) => expect(page.getByText('Spec S-9 not found')).toBeVisible(),
  },
  {
    name: 'approvals',
    list: '/approvals',
    item: '/approvals/1',
    open: (page) => page.getByRole('link', { name: 'Open D-1' }).click(),
    onList: (page) => expect(page.getByTestId('approvals-route')).toBeVisible(),
    onItem: async (page) => {
      await expect(page.getByRole('heading', { name: 'D-1' })).toBeVisible()
      // The heading renders before the lookup resolves; the question only appears once the approval is found.
      await expect(page.getByText('Ship the phone layout?')).toBeVisible()
    },
    unknown: '/approvals/99',
    onUnknown: notFound,
  },
  {
    name: 'vault',
    list: '/settings/vault',
    item: '/settings/vault/e1',
    open: (page) => page.getByRole('button', { name: 'Details' }).first().click(),
    onList: (page) => expect(page.getByRole('button', { name: 'New entry' })).toBeVisible(),
    onItem: (page) => expect(page.getByRole('region', { name: 'Entry detail' })).toContainText('example-token'),
    unknown: '/settings/vault/nope',
    onUnknown: notFound,
  },
]

const path = (page: Page) => new URL(page.url()).pathname

let unmatched: string[] = []

test.beforeEach(async ({ page }) => {
  unmatched = await mockApi(page)
})

for (const s of SECTIONS) {
  test.describe(s.name, () => {
    test('deep link shows the item', async ({ page }) => {
      await page.goto(s.item)
      await s.onItem(page)
      await page.waitForLoadState('networkidle')
      expect(unmatched, `requests without a fixture:\n${unmatched.join('\n')}`).toEqual([])
    })

    test('reload keeps the item', async ({ page }) => {
      await page.goto(s.item)
      await s.onItem(page)
      await page.reload()
      expect(path(page)).toBe(s.item)
      await s.onItem(page)
    })

    test('Back returns to the list and Forward to the item', async ({ page }) => {
      await page.goto(s.list)
      await s.onList(page)
      await s.open(page)
      await page.waitForURL((url) => url.pathname === s.item)
      await s.onItem(page)

      await page.goBack()
      await page.waitForURL((url) => url.pathname === s.list)
      await s.onList(page)

      await page.goForward()
      await page.waitForURL((url) => url.pathname === s.item)
      await s.onItem(page)
    })

    test('an unknown item shows not found', async ({ page }) => {
      await page.goto(s.unknown)
      await s.onUnknown(page)
    })
  })
}
