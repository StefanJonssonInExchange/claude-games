export type BoardProps = { best: number; isClaudeBusy: boolean }

declare module 'claude-code' {
  interface PluginState {
    snake: { isShown: boolean }
  }
}
