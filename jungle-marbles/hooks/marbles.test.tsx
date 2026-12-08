import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import { buildPath, fire, frameKey, matchAt, newGame, step } from './board'
import type { Game } from './board'

const BAND = {
  plugin: 'jungle-marbles',
  component: 'AbovePrompt',
  requestId: 'band',
  surface: 'terminal',
  viewport: { columns: 120, rows: 50 },
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: true,
    maxRows: 30,
    bodyColumns: 115,
    scroll: { offset: 0, bodyRows: 29 },
    view: {},
  },
} as const

const showBoard = (on: Parameters<TestBody>[1], best = 0) => {
  on('state.get', () => ({ value: { value: true, version: 1 } }))
  on('store.get', () => ({ value: best }))
}

const playing = (g: Game): Game => ({ ...g, phase: 'play' })

test('the path is one connected spiral of unique cells inside the board', async () => {
  const path = buildPath(56, 17)
  expect(path.length).toBeGreaterThan(200)
  const seen = new Set<string>()
  path.forEach((p, i) => {
    expect(p.x >= 0 && p.x < 56 && p.y >= 0 && p.y < 17).toBe(true)
    seen.add(`${p.x},${p.y}`)
    const prev = path[i - 1]
    if (prev) expect(Math.abs(prev.x - p.x) + Math.abs(prev.y - p.y)).toBe(1)
  })
  expect(seen.size).toBe(path.length)
  expect(buildPath(10, 5).length).toBe(0)
})

test('three of a colour clear, two do not', async () => {
  const run = [{ pos: 5, color: 1 }, { pos: 4, color: 0 }, { pos: 3, color: 0 }, { pos: 2, color: 0 }, { pos: 1, color: 2 }]
  expect(matchAt(run, 2)).toBe(3)
  expect(run.map(m => m.color)).toEqual([1, 2])

  const pair = [{ pos: 2, color: 0 }, { pos: 1, color: 0 }, { pos: 0, color: 1 }]
  expect(matchAt(pair, 0)).toBe(0)
  expect(pair.length).toBe(3)
})

test('a shot straight up joins the chain and clears a match', async () => {
  let g = playing(newGame(56, 17))
  const nearestAbove = Math.max(...g.path.filter(p => p.x === g.shooter.x && p.y < g.shooter.y).map(p => p.y))
  const above = g.path.findIndex(p => p.x === g.shooter.x && p.y === nearestAbove)
  expect(above).toBeGreaterThan(0)
  g = {
    ...g,
    isRushing: false,
    angle: -Math.PI / 2,
    current: 2,
    marbles: [
      { pos: above + 1, color: 2 },
      { pos: above, color: 2 },
      { pos: above - 1, color: 0 },
      { pos: above - 2, color: 1 },
    ],
  }
  g = fire(g)
  expect(g.shot).not.toBeNull()
  for (let i = 0; i < 10 && g.shot; i++) g = step(g)
  expect(g.shot).toBeNull()
  expect(g.score).toBe(30)
  expect(g.marbles.map(m => m.color)).toEqual([0, 1])
})

test('a gap closes when its ends match, for a combo', async () => {
  let g = playing(newGame(56, 17))
  g = {
    ...g,
    isRushing: false,
    marbles: [
      { pos: 40, color: 3 },
      { pos: 39, color: 3 },
      { pos: 35, color: 3 },
      { pos: 34, color: 1 },
    ],
  }
  for (let i = 0; i < 20 && g.marbles.length > 1; i++) g = step(g)
  expect(g.marbles.map(m => m.color)).toEqual([1])
  expect(g.combo).toBe(2)
  expect(g.score).toBe(60)
})

test('a tick that moves the chain within its cells draws nothing new', async () => {
  let g = playing(newGame(56, 17))
  g = { ...g, isRushing: false, current: 0, next: 1, marbles: [{ pos: 10.1, color: 0 }, { pos: 9.1, color: 1 }] }
  const before = frameKey(g)
  g = step(g)
  expect(frameKey(g)).toBe(before)
  for (let i = 0; i < 60; i++) g = step(g)
  expect(frameKey(g)).not.toBe(before)
})

test('a shot fired while one is in the air goes as soon as it lands', async () => {
  let g = playing(newGame(56, 17))
  g = { ...g, isRushing: false, angle: Math.PI / 2, marbles: [{ pos: 0, color: 0 }] }
  g = fire(g)
  g = fire(g)
  expect(g.isFireQueued).toBe(true)
  for (let i = 0; i < 30 && g.isFireQueued; i++) g = step(g)
  expect(g.isFireQueued).toBe(false)
  expect(g.shot).not.toBeNull()
})

test('every aim step moves the aim line', async () => {
  const g = playing(newGame(56, 17))
  const keys = new Set<string>()
  for (let i = 0; i < 48; i++) keys.add(frameKey({ ...g, isRushing: false, marbles: [], angle: (i * Math.PI) / 24 }))
  expect(keys.size).toBe(48)
})

test('the temple falls when the chain reaches the end of the path', async () => {
  let g = playing(newGame(56, 17))
  g = { ...g, isRushing: false, marbles: [{ pos: g.path.length - 1.01, color: 0 }] }
  g = step(g)
  expect(g.phase).toBe('over')
})

test('the band starts, shoots and pauses from the keyboard', async ($, on) => {
  showBoard(on)
  on('store.set', () => ({ value: undefined }))
  const ui = await $.ui.mount(BAND)
  await ui.resize({ columns: 115, rows: 20 })

  expect((await ui.find({ type: 'Text', text: /Score 0/, in: 'board' }))?.text).toContain('Best 0')
  expect(await ui.find({ type: 'Text', text: /click to start/, in: 'board' })).toBeDefined()

  await ui.key({ key: ' ' })
  await ui.advance(600)
  expect(await ui.find({ type: 'Text', text: /Space\/click shoot/, in: 'board' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /●/, in: 'board' })).toBeDefined()

  await ui.key({ key: 'p' })
  expect(await ui.find({ type: 'Text', text: /Paused/, in: 'board' })).toBeDefined()
  await ui.key({ key: 'p' })
  await ui.key({ key: 'left' })
  await ui.key({ key: ' ' })
  await ui.advance(600)
  expect(await ui.find({ type: 'Text', text: /Space\/click shoot/, in: 'board' })).toBeDefined()
  await ui.unmount()
})

test('the band is full width and 40% of the terminal height', async ($, on) => {
  showBoard(on)
  const ui = await $.ui.mount(BAND)

  const board = await ui.find({ type: 'Client' })
  expect(board?.props).toMatchObject({ width: 115, height: 20 })
  await ui.unmount()
})

test('a higher score is stored as the best', async ($, on) => {
  showBoard(on, 3)
  let stored: unknown
  on('store.set', (_, e) => ((stored = e.value), { value: undefined }))

  const ui = await $.ui.mount(BAND)
  await ui.post({ best: 50 })
  expect(stored).toBe(50)

  stored = undefined
  await ui.post({ best: 2 })
  expect(stored).toBeUndefined()
  await ui.unmount()
})
