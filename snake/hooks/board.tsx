import type { ClientModule, ClientKeyEvent } from 'claude-code'

import type { BoardProps } from '../types'

// JSX compiles to the global `h`: no binding in this module may be named `h`.

type Point = { x: number; y: number }
type Dir = 'up' | 'down' | 'left' | 'right'
type Phase = 'ready' | 'play' | 'paused' | 'over'
type Game = {
  cols: number
  lines: number
  snake: Point[]
  dir: Dir
  queued: Dir[]
  food: Point
  score: number
  phase: Phase
}

const TICK_MS = 110
const DELTA: Record<Dir, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
}
const OPPOSITE: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' }
const KEY_DIR: Record<string, Dir> = {
  up: 'up', w: 'up', k: 'up',
  down: 'down', s: 'down', j: 'down',
  left: 'left', a: 'left', h: 'left',
  right: 'right', d: 'right', l: 'right',
}

const isAt = (p: Point, x: number, y: number) => p.x === x && p.y === y

const placeFood = (cols: number, lines: number, snake: Point[]): Point => {
  const free: Point[] = []
  for (let y = 0; y < lines; y++)
    for (let x = 0; x < cols; x++)
      if (!snake.some(p => isAt(p, x, y))) free.push({ x, y })

  return free[Math.floor(Math.random() * free.length)] ?? { x: 0, y: 0 }
}

export const newGame = (cols: number, lines: number): Game => {
  const cx = Math.floor(cols / 2)
  const cy = Math.floor(lines / 2)
  const snake = [{ x: cx, y: cy }, { x: cx - 1, y: cy }, { x: cx - 2, y: cy }]

  return { cols, lines, snake, dir: 'right', queued: [], food: placeFood(cols, lines, snake), score: 0, phase: 'ready' }
}

export const step = (g: Game): Game => {
  const [dir = g.dir, ...queued] = g.queued
  const d = DELTA[dir]
  const [first = { x: 0, y: 0 }] = g.snake
  const head = { x: first.x + d.x, y: first.y + d.y }
  const isEating = isAt(g.food, head.x, head.y)
  const body = isEating ? g.snake : g.snake.slice(0, -1)
  const isDead =
    head.x < 0 || head.y < 0 || head.x >= g.cols || head.y >= g.lines ||
    body.some(p => isAt(p, head.x, head.y))
  if (isDead) return { ...g, dir, queued: [], phase: 'over' }

  const snake = [head, ...body]

  return {
    ...g,
    dir,
    queued,
    snake,
    score: isEating ? g.score + 1 : g.score,
    food: isEating ? placeFood(g.cols, g.lines, snake) : g.food,
  }
}

const Board: ClientModule<BoardProps, Game> = (props, surface) => {
  const { Box, Text } = surface.elements
  const cols = Math.max(8, Math.floor((surface.columns - 2) / 2))
  const lines = Math.max(4, surface.rows - 3)
  let game = surface.state

  if (game === undefined || ((game.cols !== cols || game.lines !== lines) && game.phase !== 'play')) {
    const isFirst = game === undefined
    game = newGame(cols, lines)
    surface.setState(game)
    if (isFirst) {
      surface.every(TICK_MS, () => {
        const g = surface.state
        if (!g || g.phase !== 'play') return
        if (!surface.isWindowFocused) return surface.setState({ ...g, phase: 'paused' })
        const next = step(g)
        surface.setState(next)
        if (next.phase === 'over') surface.post({ best: next.score })
      })
      surface.onKey((k: ClientKeyEvent) => {
        const g = surface.state
        if (!g) return
        const key = k.key.toLowerCase()
        const dir = KEY_DIR[key]
        if (dir && g.phase !== 'over') {
          const last = g.queued[g.queued.length - 1] ?? g.dir
          if (dir === last || dir === OPPOSITE[last] || g.queued.length >= 2)
            return g.phase === 'ready' ? surface.setState({ ...g, phase: 'play' }) : undefined
          return surface.setState({ ...g, queued: [...g.queued, dir], phase: 'play' })
        }
        if ((key === ' ' || key === 'space' || key === 'p') && g.phase !== 'over')
          return surface.setState({ ...g, phase: g.phase === 'play' ? 'paused' : 'play' })
        if (key === 'r' || key === 'return')
          return surface.setState({ ...newGame(g.cols, g.lines), phase: 'play' })
      })
    }
  }

  const grid: string[] = []
  for (let y = 0; y < game.lines; y++) {
    let line = ''
    for (let x = 0; x < game.cols; x++) {
      const at = game.snake.findIndex(p => isAt(p, x, y))
      line += at === 0 ? '██' : at > 0 ? '▓▓' : isAt(game.food, x, y) ? '◆ ' : ' ·'
    }
    grid.push(line)
  }

  const best = Math.max(props.best, game.score)
  const hint =
    game.phase === 'ready' ? 'Arrows / WASD / hjkl to start' :
    game.phase === 'paused' ? 'Paused · Space to resume' :
    game.phase === 'over' ? 'Game over · R to restart' :
    'Space pause · R restart · Esc back to prompt'

  return (
    <Box flexDirection="column">
      <Box justifyContent="space-between">
        <Text bold>Score {game.score}  Best {best}</Text>
        <Text dimColor>{hint}</Text>
        <Text color={props.isClaudeBusy ? 'yellow' : 'green'}>
          {props.isClaudeBusy ? 'Claude is working…' : 'Claude is done: your turn'}
        </Text>
      </Box>
      <Box borderStyle="round" flexDirection="column">
        {grid.map(line => (
          <Text color={game.phase === 'over' ? 'red' : 'green'}>{line}</Text>
        ))}
      </Box>
    </Box>
  )
}

export default Board
