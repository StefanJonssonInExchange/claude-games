import type { ClientKeyEvent, ClientModule, ClientPointerEvent } from 'claude-code'

import type { BoardProps } from '../types'

// JSX compiles to the global `h`: no binding in this module may be named `h`.

type Point = { x: number; y: number }
type Marble = { pos: number; color: number }
type Shot = { x: number; y: number; dx: number; dy: number; color: number }
type Phase = 'ready' | 'play' | 'paused' | 'over' | 'cleared' | 'cramped'
export type Game = {
  cols: number
  lines: number
  path: Point[]
  shooter: Point
  marbles: Marble[]
  angle: number
  current: number
  next: number
  shot: Shot | null
  score: number
  level: number
  combo: number
  flash: string
  flashTicks: number
  isRushing: boolean
  isFireQueued: boolean
  phase: Phase
}
type Cell = { text: string; color?: string; isDim?: boolean; isBold?: boolean }

export const TICK_MS = 30
export const MAX_COLS = 60
export const MAX_LINES = 22
const PER_TICK = TICK_MS / 1000
export const COLORS = ['red', 'yellow', 'blue', 'magenta', 'cyan', 'white']
const RING_GAP_X = 3
const RING_GAP_Y = 2
const MIN_HOLE_ROWS = 5
const MIN_HOLE_COLS = 14
const RUSH_SPEED = 12 * PER_TICK
const RUSH_UNTIL = 0.25
const RETRACT_SPEED = 8 * PER_TICK
const SHOT_SUBSTEPS = 4
const SHOT_STEP = 0.25
const HIT_RADIUS = 0.8
const AIM_STEP = Math.PI / 24
const MAX_AIM_DOTS = 14
const EPS = 1e-6

const speedFor = (level: number) => (0.8 + 0.25 * level) * PER_TICK
const colorCountFor = (level: number) => Math.min(COLORS.length, 3 + level)
const quotaFor = (pathLength: number, level: number) => Math.round(pathLength * 0.18) + level * 6
const cellOf = (path: Point[], pos: number) => path[Math.min(path.length - 1, Math.floor(pos + EPS))] ?? { x: 0, y: 0 }
const isTouching = (front: Marble, back: Marble) => front.pos - back.pos <= 1 + EPS

export const buildPath = (cols: number, lines: number): Point[] => {
  const rect = (k: number) => ({
    l: RING_GAP_X * k,
    r: cols - 1 - RING_GAP_X * k,
    t: RING_GAP_Y * k,
    b: lines - 1 - RING_GAP_Y * k,
  })
  const fits = (k: number) => {
    const { l, r, t, b } = rect(k)
    return b - t - 1 >= MIN_HOLE_ROWS && r - l - 1 >= MIN_HOLE_COLS
  }
  let rings = 0
  while (fits(rings)) rings++

  const path: Point[] = []
  let x = 0
  for (let k = 0; k < rings; k++) {
    const { l, r, t, b } = rect(k)
    for (; x <= r; x++) path.push({ x, y: t })
    for (let y = t + 1; y <= b; y++) path.push({ x: r, y })
    for (let xx = r - 1; xx >= l; xx--) path.push({ x: xx, y: b })
    for (let y = b - 1; y >= t + RING_GAP_Y; y--) path.push({ x: l, y })
    x = l + 1
  }

  return path
}

const presentColors = (marbles: Marble[], fallback: number) => {
  const seen = [...new Set(marbles.filter(m => m.pos >= 0).map(m => m.color))]
  return seen.length > 0 ? seen : [...new Set(marbles.map(m => m.color))].slice(0, fallback)
}

const pick = (colors: number[]) => colors[Math.floor(Math.random() * colors.length)] ?? 0

export const newGame = (cols: number, lines: number, level = 1, score = 0): Game => {
  const path = buildPath(cols, lines)
  const shooter = { x: Math.floor((cols - 1) / 2), y: Math.floor((lines - 1) / 2) }
  const colorCount = colorCountFor(level)
  const marbles: Marble[] = []
  let previous = -1
  for (let i = 0; i < quotaFor(path.length, level); i++) {
    const color = previous >= 0 && Math.random() < 0.35 ? previous : Math.floor(Math.random() * colorCount)
    marbles.push({ pos: -i, color })
    previous = color
  }
  const colors = [...Array(colorCount).keys()]

  return {
    cols,
    lines,
    path,
    shooter,
    marbles,
    angle: -Math.PI / 2,
    current: pick(colors),
    next: pick(colors),
    shot: null,
    score,
    level,
    combo: 1,
    flash: '',
    flashTicks: 0,
    isRushing: true,
    isFireQueued: false,
    phase: path.length === 0 ? 'cramped' : 'ready',
  }
}

const pushForward = (marbles: Marble[], from: number) => {
  for (let j = from; j >= 0; j--) {
    const front = marbles[j]
    const back = marbles[j + 1]
    if (front && back && front.pos < back.pos + 1) front.pos = back.pos + 1
  }
}

export const matchAt = (marbles: Marble[], i: number): number => {
  const hit = marbles[i]
  if (!hit) return 0
  let a = i
  let z = i
  while (a > 0 && marbles[a - 1]!.color === hit.color && isTouching(marbles[a - 1]!, marbles[a]!)) a--
  while (
    z < marbles.length - 1 &&
    marbles[z + 1]!.color === hit.color &&
    marbles[z + 1]!.pos >= 0 &&
    isTouching(marbles[z]!, marbles[z + 1]!)
  ) z++
  const count = z - a + 1
  if (count < 3) return 0
  marbles.splice(a, count)

  return count
}

const withFlash = (g: Game, flash: string): Game => ({ ...g, flash, flashTicks: 25 })

const insertShot = (g: Game, marbles: Marble[], i: number, shot: Shot): Game => {
  const hit = marbles[i]!
  const ahead = cellOf(g.path, hit.pos + 1)
  const behind = cellOf(g.path, hit.pos - 1)
  const isAhead = Math.hypot(ahead.x - shot.x, ahead.y - shot.y) < Math.hypot(behind.x - shot.x, behind.y - shot.y)
  const index = isAhead ? i : i + 1
  marbles.splice(index, 0, { pos: isAhead ? hit.pos + 1 : hit.pos, color: shot.color })
  pushForward(marbles, index - 1)
  const cleared = matchAt(marbles, index)
  if (cleared === 0) return { ...g, marbles, shot: null, combo: 1 }

  return withFlash({ ...g, marbles, shot: null, combo: 1, score: g.score + cleared * 10 }, `+${cleared * 10}`)
}

const moveShot = (g: Game, marbles: Marble[]): Game => {
  let shot = g.shot
  for (let s = 0; s < SHOT_SUBSTEPS && shot; s++) {
    shot = { ...shot, x: shot.x + shot.dx * SHOT_STEP, y: shot.y + shot.dy * SHOT_STEP }
    if (shot.x < -1 || shot.y < -1 || shot.x > g.cols || shot.y > g.lines) return { ...g, marbles, shot: null }
    const { x, y } = shot
    const hit = marbles.findIndex(m => {
      if (m.pos < 0) return false
      const c = cellOf(g.path, m.pos)
      return Math.hypot(c.x - x, c.y - y) < HIT_RADIUS
    })
    if (hit >= 0) return insertShot(g, marbles, hit, shot)
  }

  return { ...g, marbles, shot }
}

const retract = (g: Game, marbles: Marble[]): Game => {
  for (let i = 0; i < marbles.length - 1; i++) {
    const front = marbles[i]!
    const back = marbles[i + 1]!
    if (isTouching(front, back) || front.color !== back.color || back.pos < 0) continue
    let k = i
    while (k > 0 && isTouching(marbles[k - 1]!, marbles[k]!)) k--
    const gap = front.pos - back.pos
    const move = Math.min(RETRACT_SPEED, gap - 1)
    for (let j = k; j <= i; j++) marbles[j]!.pos -= move
    if (gap - move > 1 + EPS) continue

    for (let j = i; j >= k; j--) marbles[j]!.pos = marbles[j + 1]!.pos + 1
    const cleared = matchAt(marbles, i)
    if (cleared === 0) continue
    const combo = g.combo + 1
    const points = cleared * 10 * combo

    return withFlash({ ...g, marbles, combo, score: g.score + points }, `Combo x${combo}! +${points}`)
  }

  return { ...g, marbles }
}

const refreshColors = (g: Game): Game => {
  const colors = presentColors(g.marbles, colorCountFor(g.level))
  if (colors.length === 0) return g
  return {
    ...g,
    current: colors.includes(g.current) ? g.current : pick(colors),
    next: colors.includes(g.next) ? g.next : pick(colors),
  }
}

export const step = (g: Game): Game => {
  if (g.phase !== 'play') return g
  let game = retract(g, g.marbles.map(m => ({ ...m })))
  const marbles = game.marbles
  const isRushing = game.isRushing && (marbles[0]?.pos ?? 0) < g.path.length * RUSH_UNTIL
  const rear = marbles[marbles.length - 1]
  if (rear) rear.pos += isRushing ? RUSH_SPEED : speedFor(g.level)
  pushForward(marbles, marbles.length - 2)
  game = moveShot({ ...game, isRushing }, marbles)
  game = { ...game, flashTicks: Math.max(0, game.flashTicks - 1) }
  if (!game.shot && game.isFireQueued) game = fire({ ...game, isFireQueued: false })

  if ((game.marbles[0]?.pos ?? 0) >= g.path.length - 1) return { ...game, phase: 'over' }
  if (game.marbles.length === 0 && !game.shot)
    return withFlash({ ...game, phase: 'cleared', score: game.score + 100 * g.level }, `Level ${g.level} cleared! +${100 * g.level}`)

  return refreshColors(game)
}

export const fire = (g: Game): Game => {
  if (g.phase !== 'play') return g
  if (g.shot) return { ...g, isFireQueued: true }
  const colors = presentColors(g.marbles, colorCountFor(g.level))
  const shot = { x: g.shooter.x, y: g.shooter.y, dx: Math.cos(g.angle), dy: Math.sin(g.angle), color: g.current }

  return { ...g, shot, current: g.next, next: pick(colors), combo: 1 }
}

const decoration = (x: number, y: number): Cell => {
  const n = ((x * 73856093) ^ (y * 19349663)) >>> 0
  const roll = n % 100
  if (roll < 5) return { text: ', ', color: 'green', isDim: true }
  if (roll < 8) return { text: '" ', color: 'green', isDim: true }
  return { text: '  ', color: 'green', isDim: true }
}

const aimDots = (g: Game): Point[] => {
  const occupied = new Set<number>()
  for (const m of g.marbles) {
    if (m.pos < 0) continue
    const c = cellOf(g.path, m.pos)
    occupied.add(c.y * g.cols + c.x)
  }
  const dots: Point[] = []
  for (let d = 1.5; dots.length < MAX_AIM_DOTS; d += 1) {
    const x = Math.round(g.shooter.x + Math.cos(g.angle) * d)
    const y = Math.round(g.shooter.y + Math.sin(g.angle) * d)
    if (x < 0 || y < 0 || x > g.cols - 1 || y > g.lines - 1 || occupied.has(y * g.cols + x)) break
    dots.push({ x, y })
  }
  return dots
}

export const frameKey = (g: Game) =>
  [
    g.phase,
    g.score,
    g.level,
    g.current,
    g.next,
    g.flashTicks > 0 ? g.flash : '',
    aimDots(g).map(p => `${p.x},${p.y}`).join(' '),
    g.shot ? `${Math.round(g.shot.x)},${Math.round(g.shot.y)}` : '',
    g.marbles.filter(m => m.pos >= 0).map(m => `${Math.floor(m.pos + EPS)}:${m.color}`).join(' '),
  ].join('|')

const background = { key: '', cells: [] as Cell[][], runs: [] as Cell[][] }

const backgroundFor = (g: Game) => {
  const key = `${g.cols}x${g.lines}`
  if (background.key === key) return background
  const cells: Cell[][] = []
  for (let y = 0; y < g.lines; y++) {
    const row: Cell[] = []
    for (let x = 0; x < g.cols; x++) row.push(decoration(x, y))
    cells.push(row)
  }
  for (const p of g.path) {
    const row = cells[p.y]
    if (row) row[p.x] = { text: '· ', color: 'green', isDim: true }
  }
  const end = g.path[g.path.length - 1]
  if (end) cells[end.y]![end.x] = { text: '▓▓', color: 'yellow', isBold: true }

  return Object.assign(background, { key, cells, runs: cells.map(toRuns) })
}

export const drawRuns = (g: Game): Cell[][] => {
  const base = backgroundFor(g)
  const overlay = new Map<number, Map<number, Cell>>()
  const put = (p: Point, cell: Cell) => {
    const x = Math.round(p.x)
    const y = Math.round(p.y)
    if (x < 0 || x >= g.cols || y < 0 || y >= g.lines) return
    let row = overlay.get(y)
    if (!row) overlay.set(y, (row = new Map()))
    row.set(x, cell)
  }

  for (const p of aimDots(g)) put(p, { text: '· ', color: COLORS[g.current] })
  for (const m of g.marbles) if (m.pos >= 0) put(cellOf(g.path, m.pos), { text: '● ', color: COLORS[m.color] })
  put(g.shooter, { text: '◆ ', color: COLORS[g.current], isBold: true })
  if (g.shot) put(g.shot, { text: '● ', color: COLORS[g.shot.color], isBold: true })

  return base.cells.map((row, y) => {
    const cells = overlay.get(y)
    if (!cells) return base.runs[y]!
    const copy = row.slice()
    for (const [x, cell] of cells) copy[x] = cell
    return toRuns(copy)
  })
}

const hintFor = (g: Game) =>
  g.phase === 'ready' ? 'Space or click to start' :
  g.phase === 'paused' ? 'Paused · P to resume' :
  g.phase === 'over' ? 'The temple fell · R to restart' :
  g.phase === 'cleared' ? `Space for level ${g.level + 1}` :
  g.phase === 'cramped' ? 'Too small · give the terminal more room' :
  '←/→/mouse aim · Space/click shoot · ↓ swap · P pause'

const FLASH_WIDTH = 20

const toRuns = (row: Cell[]): Cell[] => {
  const runs: Cell[] = []
  for (const cell of row) {
    const last = runs[runs.length - 1]
    if (last && last.color === cell.color && last.isDim === cell.isDim && last.isBold === cell.isBold)
      last.text += cell.text
    else runs.push({ ...cell })
  }
  return runs
}

// The tick advances `live` every frame but redraws only when the picture changes.
const session: { live?: Game; key: string } = { key: '' }

const PROBE_WINDOW_MS = 3000
const probe = { since: 0, lastTick: 0, ticks: 0, tickGapMax: 0, sets: 0, renders: 0, renderMs: 0, renderMsMax: 0, pendingAt: 0, delayMs: 0, delayMax: 0, delayed: 0, keys: 0, pointers: 0 }
const resetProbe = (now: number) => Object.assign(probe, { since: now, ticks: 0, tickGapMax: 0, sets: 0, renders: 0, renderMs: 0, renderMsMax: 0, delayMs: 0, delayMax: 0, delayed: 0, keys: 0, pointers: 0 })

const Board: ClientModule<BoardProps, Game> = (props, surface) => {
  const { Box, Text } = surface.elements
  const renderStart = Date.now()
  if (probe.pendingAt) {
    const delay = renderStart - probe.pendingAt
    probe.delayMs += delay
    probe.delayMax = Math.max(probe.delayMax, delay)
    probe.delayed++
    probe.pendingAt = 0
  }
  const cols = Math.min(MAX_COLS, Math.max(8, Math.floor((surface.columns - 2) / 2)))
  const lines = Math.min(MAX_LINES, Math.max(4, surface.rows - 3))
  let game = surface.state

  const commit = (g: Game) => {
    session.live = g
    const key = frameKey(g)
    if (key === session.key) return
    session.key = key
    probe.sets++
    if (!probe.pendingAt) probe.pendingAt = Date.now()
    surface.setState(g)
  }

  if (game === undefined || ((game.cols !== cols || game.lines !== lines) && game.phase !== 'play')) {
    const isFirst = game === undefined
    game = newGame(cols, lines)
    session.live = game
    session.key = frameKey(game)
    surface.setState(game)
    if (isFirst) {
      const start = (g: Game) => commit({ ...g, phase: 'play' })
      const nextLevel = (g: Game) => commit({ ...newGame(g.cols, g.lines, g.level + 1, g.score), phase: 'play' })
      const restart = (g: Game) => commit({ ...newGame(g.cols, g.lines), phase: 'play' })
      surface.every(TICK_MS, () => {
        const now = Date.now()
        if (probe.lastTick) probe.tickGapMax = Math.max(probe.tickGapMax, now - probe.lastTick)
        probe.lastTick = now
        probe.ticks++
        if (!probe.since) resetProbe(now)
        if (now - probe.since >= PROBE_WINDOW_MS) {
          surface.post({ perf: { ...probe, at: now, windowMs: now - probe.since, columns: surface.columns, rows: surface.rows } })
          resetProbe(now)
        }
        const g = session.live
        if (!g || g.phase !== 'play') return
        if (!surface.isWindowFocused) return commit({ ...g, phase: 'paused' })
        const next = step(g)
        commit(next)
        if (next.phase === 'over' || next.phase === 'cleared') surface.post({ best: next.score })
      })
      surface.onPointer((e: ClientPointerEvent) => {
        probe.pointers++
        const g = session.live
        if (!g || (e.type !== 'move' && e.type !== 'down')) return
        const tx = ((e.fine?.x ?? e.x + 0.5) - 2) / 2
        const ty = (e.fine?.y ?? e.y + 0.5) - 2.5
        const angle = Math.atan2(ty - g.shooter.y, tx - g.shooter.x)
        if (e.type === 'move') return g.phase === 'play' ? commit({ ...g, angle }) : undefined
        if (g.phase === 'ready' || g.phase === 'paused') return start({ ...g, angle })
        if (g.phase === 'cleared') return nextLevel(g)
        if (g.phase === 'over') return restart(g)
        commit(fire({ ...g, angle }))
      })
      surface.onKey((k: ClientKeyEvent) => {
        probe.keys++
        const g = session.live
        if (!g) return
        const key = k.key.toLowerCase()
        const isFire = key === ' ' || key === 'space' || key === 'up' || key === 'w' || key === 'return'
        if (g.phase === 'cleared' && isFire) return nextLevel(g)
        if (key === 'r') return restart(g)
        if (g.phase === 'over' || g.phase === 'cramped') return
        if (key === 'p') return commit({ ...g, phase: g.phase === 'play' ? 'paused' : 'play' })
        if (g.phase !== 'play') return isFire ? start(g) : undefined
        if (key === 'left' || key === 'a') return commit({ ...g, angle: g.angle - AIM_STEP })
        if (key === 'right' || key === 'd') return commit({ ...g, angle: g.angle + AIM_STEP })
        if (key === 'down' || key === 's') return commit({ ...g, current: g.next, next: g.current })
        if (isFire) return commit(fire(g))
      })
    }
  }

  const g = game
  const best = Math.max(props.best, g.score)
  const flash = (g.flashTicks > 0 ? g.flash : '').padEnd(FLASH_WIDTH)

  const tree = (
    <Box flexDirection="column">
      <Box justifyContent="space-between">
        <Text>
          <Text bold>Level {g.level}  Score {g.score}  Best {best}  Next </Text>
          <Text color={COLORS[g.next]}>●</Text>
          <Text color="green" bold>{'  ' + flash}</Text>
        </Text>
        <Text>
          <Text dimColor>{hintFor(g)}  </Text>
          <Text color={props.isClaudeBusy ? 'yellow' : 'green'}>
            {props.isClaudeBusy ? 'Claude working…' : 'Claude done'}
          </Text>
        </Text>
      </Box>
      <Box borderStyle="round" borderColor={g.phase === 'over' ? 'red' : 'green'} flexDirection="column">
        {drawRuns(g).map(runs => (
          <Text>
            {runs.map(run => (
              <Text color={run.color} dimColor={run.isDim} bold={run.isBold}>{run.text}</Text>
            ))}
          </Text>
        ))}
      </Box>
    </Box>
  )
  const renderMs = Date.now() - renderStart
  probe.renders++
  probe.renderMs += renderMs
  probe.renderMsMax = Math.max(probe.renderMsMax, renderMs)

  return tree
}

export default Board
