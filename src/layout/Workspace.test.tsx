// @vitest-environment jsdom
import { ThemeProvider } from '@mui/material/styles'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useEffect } from 'react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { COARSE, theme } from '../theme'
import { DEFAULT_SIZES, maximize, minimize, parseLayout, reset, resize, restore, restoreMaximized, serialiseLayout, startLayout } from './panelLayout'
import { Workspace } from './Workspace'
import { setViewport } from '../test/viewport'
import { emittedCssFor, emittedInMedia } from '../test/emittedCss'

const unmounted = vi.hoisted(() => vi.fn())

/** jsdom has no layout: give every element a 1000 x 500 box so react-resizable-panels computes real sizes. */
function stubGeometry() {
  class NoopObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal('ResizeObserver', NoopObserver)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(1000)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(500)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 1000, height: 500, top: 0, left: 0, right: 1000, bottom: 500, x: 0, y: 0, toJSON: () => ({}) })
}

function Slot({ name }: { name: string }) {
  useEffect(() => () => unmounted(name), [name])
  return <div data-testid={`slot-${name}`}>{name} content</div>
}

function mount(sessionId = 'c1') {
  return render(
    <ThemeProvider theme={theme}>
      <Workspace sessionId={sessionId} progress={<Slot name="progress" />} chat={<Slot name="chat" />} />
    </ThemeProvider>,
  )
}

const grow = (id: string) => Number(screen.getByTestId(id).style.flexGrow)
const stored = (id = 'c1') => JSON.parse(localStorage.getItem(`orch:layout:${id}`) ?? 'null')
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const strip = (name: string) => screen.queryByTestId(`strip-${name}`)

beforeEach(() => {
  setViewport(1400)
  stubGeometry()
  localStorage.clear()
  unmounted.mockClear()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('panelLayout', () => {
  test('defaults and the rules', () => {
    const l = startLayout()
    expect(l.sizes).toEqual([30, 70])
    expect(DEFAULT_SIZES).toEqual([30, 70])
    expect(l.collapsed.size).toBe(0)
    const m = minimize(l, 'progress')
    expect([...m.collapsed]).toEqual(['progress'])
    expect(minimize(m, 'chat')).toBe(m)
    const x = maximize(l, 'chat')
    expect([...x.collapsed]).toEqual(['progress'])
    expect(restoreMaximized(x)).toEqual(l)
    expect(restore(x, 'progress').collapsed.has('progress')).toBe(false)
    expect(resize(l, [10, 90]).sizes).toEqual([10, 90])
    expect(reset()).toEqual(l)
  })

  test('serialise and parse round trip; invalid data falls back, an old three-panel value is ignored', () => {
    const l = minimize(resize(startLayout(), [20, 80]), 'progress')
    expect(parseLayout(JSON.parse(JSON.stringify(serialiseLayout(l))))).toEqual(l)
    for (const bad of [null, 7, 'x', {}, { sizes: [1], collapsed: [] }, { sizes: [30, 'a'], collapsed: [] }, { sizes: [30, 70], collapsed: ['progress', 'chat'] }, { sizes: [30, 70], collapsed: ['nope'] }, { sizes: [-1, 90], collapsed: [] }, { sizes: [25, 45, 30], collapsed: ['terminal'] }]) {
      expect(parseLayout(bad)).toEqual(startLayout())
    }
  })
})

describe('Workspace', () => {
  test('without a progress slot it is the chat alone', () => {
    render(
      <ThemeProvider theme={theme}>
        <Workspace sessionId="c1" chat={<Slot name="chat" />} />
      </ThemeProvider>,
    )
    expect(screen.getByTestId('slot-chat')).toBeTruthy()
    expect(screen.queryAllByRole('separator')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Minimize Chat' })).toBeNull()
  })

  test('renders two panels with headers and one separator', () => {
    mount()
    expect(screen.getAllByRole('separator')).toHaveLength(1)
    for (const name of ['Progress', 'Chat']) {
      expect(screen.getByRole('button', { name: `Minimize ${name}` })).toBeTruthy()
      expect(screen.getByRole('button', { name: `Maximize ${name}` })).toBeTruthy()
    }
    expect(screen.getByTestId('slot-progress')).toBeTruthy()
    expect(grow('progress')).toBe(30)
    expect(grow('chat')).toBe(70)
  })

  test('divider keeps a 2px line but a 16px hit area on coarse pointers', () => {
    mount()
    const sep = screen.getAllByRole('separator')[0]
    expect(emittedInMedia(sep, COARSE)).toContain('width:16px')
    const css = emittedCssFor(sep).replace(/\s*([:;{},])\s*/g, '$1')
    expect(css).toContain('flex:0 0 2px')
  })

  test('divider has a pixel flex-basis, not auto', () => {
    mount()
    for (const sep of screen.getAllByRole('separator')) expect((sep as HTMLElement).style.flexBasis).toMatch(/^\d+px$/)
  })

  test('at_most_one_minimized', () => {
    mount()
    click('Minimize Progress')
    expect(strip('progress')).toBeTruthy()
    const last = screen.getByRole('button', { name: 'Minimize Chat' }) as HTMLButtonElement
    expect(last.disabled).toBe(true)
    fireEvent.click(last)
    expect(strip('chat')).toBeNull()
    expect(stored().collapsed).toEqual(['progress'])
  })

  test('maximize_and_restore', () => {
    mount()
    click('Maximize Chat')
    expect(strip('progress')).toBeTruthy()
    expect(strip('chat')).toBeNull()
    expect(stored().collapsed).toEqual(['progress'])
    click('Restore Progress')
    expect(strip('progress')).toBeNull()
    expect(stored().collapsed).toEqual([])
  })

  test('minimized_strip_has_name_and_restore', () => {
    mount()
    click('Minimize Progress')
    const s = strip('progress')!
    expect(within(s).getByText('Progress')).toBeTruthy()
    expect(within(s).getByRole('button', { name: 'Restore Progress' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Minimize Progress' })).toBeNull()
    expect(screen.getByTestId('progress').getAttribute('data-collapsed')).toBe('true')
    fireEvent.click(within(s).getByRole('button', { name: 'Restore Progress' }))
    expect(strip('progress')).toBeNull()
    expect(screen.getByRole('button', { name: 'Minimize Progress' })).toBeTruthy()
  })

  test('separator_double_click_resets', () => {
    localStorage.setItem('orch:layout:c1', JSON.stringify({ sizes: [10, 90], collapsed: ['progress'] }))
    mount()
    expect(strip('progress')).toBeTruthy()
    fireEvent.doubleClick(screen.getAllByRole('separator')[0])
    expect(strip('progress')).toBeNull()
    expect([grow('progress'), grow('chat')]).toEqual([30, 70])
    expect(stored()).toEqual({ sizes: [30, 70], collapsed: [], before: null })
  })

  test('layout_persists_per_session', () => {
    const first = mount('c1')
    click('Minimize Progress')
    expect(stored('c1').collapsed).toEqual(['progress'])
    expect(localStorage.getItem('orch:layout:c2')).toBeNull()
    first.unmount()
    mount('c1')
    expect(strip('progress')).toBeTruthy()
    cleanup()
    mount('c2')
    expect(strip('progress')).toBeNull()
    expect(stored('c2').collapsed).toEqual([])
    cleanup()
    localStorage.setItem('orch:layout:c3', '{"sizes":"junk"')
    mount('c3')
    expect([grow('progress'), grow('chat')]).toEqual([30, 70])
    cleanup()
    localStorage.setItem('orch:layout:c4', JSON.stringify({ sizes: [25, 45, 30], collapsed: ['terminal'] }))
    mount('c4')
    expect(strip('progress')).toBeNull()
    expect([grow('progress'), grow('chat')]).toEqual([30, 70])
  })

  test('iPhone landscape shows one panel at a time', () => {
    setViewport(844, { coarse: true, height: 390 })
    mount()
    expect(screen.queryAllByRole('separator')).toHaveLength(0)
    expect(screen.getByRole('group', { name: 'Panel' })).toBeTruthy()
  })

  test('phone_two_way_switch', () => {
    setViewport(400)
    mount()
    expect(screen.queryAllByRole('separator')).toHaveLength(0)
    const group = screen.getByRole('group', { name: 'Panel' })
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['Progress', 'Chat'])
    expect(screen.getByRole('button', { name: 'Chat' }).getAttribute('aria-pressed')).toBe('true')
    const visible = () => ['progress', 'chat'].filter((n) => screen.getByTestId(`slot-${n}`).closest('[hidden]') === null)
    expect(visible()).toEqual(['chat'])
    fireEvent.click(screen.getByRole('button', { name: 'Progress' }))
    expect(visible()).toEqual(['progress'])
    fireEvent.click(screen.getByRole('button', { name: 'Progress' }))
    expect(visible()).toEqual(['progress'])
  })

  test('maximized_restore_returns_previous_layout', () => {
    localStorage.setItem('orch:layout:c1', JSON.stringify({ sizes: [20, 80], collapsed: [] }))
    mount()
    const before = [grow('progress'), grow('chat')]
    expect(before[0]).toBe(20)
    click('Maximize Chat')
    expect(strip('progress')).toBeTruthy()
    const chat = screen.getByTestId('chat')
    expect(within(chat).getAllByRole('button', { name: /^Restore/ })).toHaveLength(1)
    expect(within(chat).queryByRole('button', { name: 'Maximize Chat' })).toBeNull()
    fireEvent.click(within(chat).getByRole('button', { name: 'Restore Chat' }))
    expect(strip('progress')).toBeNull()
    expect(stored()).toEqual({ sizes: [20, 80], collapsed: [], before: null })
    expect([grow('progress'), grow('chat')]).toEqual(before)
  })

  test('restore_minimized_to_previous_size', () => {
    localStorage.setItem('orch:layout:c1', JSON.stringify({ sizes: [20, 80], collapsed: [] }))
    mount()
    expect([grow('progress'), grow('chat')]).toEqual([20, 80])
    click('Minimize Progress')
    expect(grow('progress')).toBeLessThan(5)
    click('Restore Progress')
    expect([grow('progress'), grow('chat')]).toEqual([20, 80])
    expect(stored().sizes).toEqual([20, 80])
  })

  test('minimized_panel_stays_mounted', () => {
    mount()
    click('Minimize Progress')
    const slot = screen.getByTestId('slot-progress')
    expect(slot.isConnected).toBe(true)
    expect(slot.closest('[hidden]')).not.toBeNull()
    expect(unmounted).not.toHaveBeenCalled()
    click('Restore Progress')
    expect(screen.getByTestId('slot-progress').closest('[hidden]')).toBeNull()
    expect(unmounted).not.toHaveBeenCalled()
  })

  test('keyboard_resize_adopts_and_persists_sizes', () => {
    mount()
    fireEvent.keyDown(screen.getAllByRole('separator')[0], { key: 'ArrowRight' })
    expect([grow('progress'), grow('chat')]).toEqual([35, 65])
    expect(stored().sizes).toEqual([35, 65])
    expect(stored().collapsed).toEqual([])
  })

  test('keyboard_resize_survives_remount', () => {
    const first = mount()
    fireEvent.keyDown(screen.getAllByRole('separator')[0], { key: 'ArrowRight' })
    first.unmount()
    mount()
    expect([grow('progress'), grow('chat')]).toEqual([35, 65])
  })

  test('drag_collapse_is_adopted_and_persisted', () => {
    mount()
    fireEvent.keyDown(screen.getAllByRole('separator')[0], { key: 'Home' })
    expect(strip('progress')).toBeTruthy()
    expect(stored().collapsed).toEqual(['progress'])
  })

  test('unmounting the workspace unmounts its slots', () => {
    const view = mount()
    act(() => view.unmount())
    expect(unmounted).toHaveBeenCalledTimes(2)
  })
})
