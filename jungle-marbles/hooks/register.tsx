import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { BoardProps } from '../types'

const HEIGHT_SHARE = 0.4
const MIN_ROWS = 14
const MAX_ROWS = 25
const MAX_WIDTH = 124
const isShown = atom({ plugin: 'jungle-marbles', key: 'isShown' } as const, false)

const readBest = async ($: EngineInterface) => Number((await $.store.get('best')) ?? 0)

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'marbles',
      description: 'Show or hide jungle marble blast above the prompt',
    })

    return next(e)
  })

  on('command.run', { command: 'marbles' }, async $ => {
    const willShow = !(await read($, isShown))
    await update($, isShown, () => willShow)

    return {
      text: willShow
        ? 'Jungle marbles is above the prompt. Click the board, aim with ←/→ or the mouse, Space/click to shoot. Esc hands the keys back; /marbles hides it.'
        : 'Jungle marbles hidden.',
    }
  })

  on('ui.message', async ($, e, next) => {
    const data = e.data as { best?: unknown; perf?: unknown } | null
    if (data?.perf) {
      const history = ((await $.store.get('perf')) ?? []) as unknown[]
      await $.store.set('perf', [...history, data.perf].slice(-20))
      return next(e)
    }
    const score = typeof data?.best === 'number' ? data.best : 0
    if (score <= (await readBest($))) return next(e)

    await $.store.set('best', score)

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || !(await read($, isShown))) return next(e)

    const elements = $.ui.resolve(e)
    if (!('Client' in elements)) return next(e)

    const { Client } = elements
    const terminalRows = e.viewport?.rows ?? 40
    const rows = Math.min(e.props.maxRows, MAX_ROWS, Math.max(MIN_ROWS, Math.round(terminalRows * HEIGHT_SHARE)))
    const props: BoardProps = { best: await readBest($), isClaudeBusy: e.props.isWorking }

    return <Client key="board" module="./board.tsx" props={props} width={Math.min(e.props.bodyColumns, MAX_WIDTH)} height={rows} />
  })
}
