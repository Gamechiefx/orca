import { spacing } from '../../theme/mobile-theme'

const ROW_ACCENT_WIDTH = 2
// The bot rows' avatar width, so workspace text starts where theirs does.
const INDICATOR_WIDTH = spacing.xxl

/** The workspace row's horizontal grid; section headers and separators line up with it. */
export const WORKTREE_ROW_LAYOUT = {
  accentWidth: ROW_ACCENT_WIDTH,
  /** Left edge of the status-dot column; the accent bar sits inside the row's padding. */
  indicatorInset: spacing.lg,
  indicatorWidth: INDICATOR_WIDTH,
  /** Where the row's text starts: x=60, as the bot rows above it. */
  textInset: spacing.lg + INDICATOR_WIDTH + spacing.md
} as const
