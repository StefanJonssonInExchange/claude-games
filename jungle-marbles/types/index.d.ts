export type BoardProps = { best: number; isClaudeBusy: boolean }

declare module 'claude-code' {
  interface PluginState {
    'jungle-marbles': { isShown: boolean }
  }
}
