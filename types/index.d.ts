export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'

export type Advice = {
  /** The effort the session was on when judged. */
  current: Effort
  /** The effort the brief seems to call for. */
  suggested: Effort
  /** One short line, in the user's language, saying why. */
  reason: string
  /** Who judged: the classifier model, or the keyword rules it falls back to. */
  source: 'haiku' | 'rules'
  /** The person pressed Keep or changed the effort: the band is gone. */
  isDismissed: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'effort-advisor': {
      advice: Shaped<Advice | null>
      /** True once the session's first brief was judged. */
      isJudged: boolean
      /** The level the main loop's last request was sent with. */
      seen: Effort | null
      /** A level pressed mid-turn, sent on the rest of that turn. */
      override: Effort | null
      /** True while the main loop's turn runs. */
      isRunning: boolean
    }
  }
}
