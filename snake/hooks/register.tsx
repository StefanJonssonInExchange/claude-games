import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { BoardProps } from '../types'

const HEIGHT_SHARE = 0.2
const isShown = atom({ plugin: 'snake', key: 'isShown' } as const, false)

const readBest = async ($: EngineInterface) => Number((await $.store.get('best')) ?? 0)

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'snake',
      description: 'Show or hide snake above the prompt',
    })

    return next(e)
  })

  on('command.run', { command: 'snake' }, async $ => {
    const willShow = !(await read($, isShown))
    await update($, isShown, () => willShow)

    return {
      text: willShow
        ? 'Snake is above the prompt. Click the board, then arrows/WASD. Esc hands the keys back; /snake hides it.'
        : 'Snake hidden.',
    }
  })

  on('ui.message', async ($, e, next) => {
    const data = e.data as { best?: unknown } | null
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
    const rows = Math.min(e.props.maxRows, Math.max(7, Math.round(terminalRows * HEIGHT_SHARE)))
    const props: BoardProps = { best: await readBest($), isClaudeBusy: e.props.isWorking }

    return <Client key="board" module="./board.tsx" props={props} width={e.props.bodyColumns} height={rows} />
  })
}
