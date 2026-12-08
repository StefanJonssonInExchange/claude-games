import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

const BAND = {
  plugin: 'snake',
  component: 'AbovePrompt',
  requestId: 'band',
  surface: 'terminal',
  viewport: { columns: 120, rows: 50 },
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: true,
    maxRows: 20,
    bodyColumns: 115,
    scroll: { offset: 0, bodyRows: 19 },
    view: {},
  },
} as const

const showBoard = (on: Parameters<TestBody>[1], best = 0) => {
  on('state.get', () => ({ value: { value: true, version: 1 } }))
  on('store.get', () => ({ value: best }))
}

test('the board plays, pauses on space, dies at the wall and restarts', async ($, on) => {
  showBoard(on)
  on('store.set', () => ({ value: undefined }))
  const ui = await $.ui.mount(BAND)
  await ui.resize({ columns: 115, rows: 10 })

  expect((await ui.find({ type: 'Text', text: /Score 0/, in: 'board' }))?.text).toContain('Best 0')
  expect(await ui.find({ type: 'Text', text: /working/, in: 'board' })).toBeDefined()

  await ui.key({ key: 'up' })
  await ui.advance(110)
  expect(await ui.find({ type: 'Text', text: /Space pause/, in: 'board' })).toBeDefined()

  for (const space of [' ', 'space']) {
    await ui.key({ key: space })
    expect(await ui.find({ type: 'Text', text: /Paused/, in: 'board' })).toBeDefined()
    await ui.key({ key: space })
    expect(await ui.find({ type: 'Text', text: /Space pause/, in: 'board' })).toBeDefined()
  }

  await ui.advance(110 * 20)
  expect(await ui.find({ type: 'Text', text: /Game over/, in: 'board' })).toBeDefined()

  await ui.key({ key: 'r' })
  expect(await ui.find({ type: 'Text', text: /Space pause/, in: 'board' })).toBeDefined()
  await ui.unmount()
})

test('the band takes the full width and a fifth of the terminal height', async ($, on) => {
  showBoard(on)
  const ui = await $.ui.mount(BAND)

  const board = await ui.find({ type: 'Client' })
  expect(board?.props).toMatchObject({ width: 115, height: 10 })
  await ui.unmount()
})

test('a higher score is stored as the best', async ($, on) => {
  showBoard(on, 3)
  let stored: unknown
  on('store.set', (_, e) => ((stored = e.value), { value: undefined }))

  const ui = await $.ui.mount(BAND)
  await ui.post({ best: 5 })
  expect(stored).toBe(5)

  stored = undefined
  await ui.post({ best: 2 })
  expect(stored).toBeUndefined()
  await ui.unmount()
})
