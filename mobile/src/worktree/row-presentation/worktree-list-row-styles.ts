import { StyleSheet } from 'react-native'
import { feedback, radii, spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet } from '../../theme/themed-styles'
import { WORKTREE_ROW_LAYOUT } from './worktree-list-row-layout'

export const worktreeListRowStylesSheet = themedStyleSheet((colors) => ({
  worktreeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: spacing.md,
    // The accent bar takes its width out of the padding, so the status slot starts at 16 either way.
    paddingLeft: WORKTREE_ROW_LAYOUT.indicatorInset - WORKTREE_ROW_LAYOUT.accentWidth,
    paddingRight: spacing.lg,
    borderLeftWidth: WORKTREE_ROW_LAYOUT.accentWidth,
    borderLeftColor: 'transparent',
    // Opaque, so a swipe's action shows only where the row has moved off it.
    backgroundColor: colors.bgBase
  },
  // Offline, the page's rows stay readable from the last read, quieter than live ones.
  worktreeRowOffline: {
    opacity: 0.6
  },
  // The row press role: a translucent wash that reads over bgBase and the active row's bgPanel alike.
  worktreeRowPressed: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.translucentFill
  },
  // Match desktop focused-worktree card with raised fill and left accent.
  worktreeRowActive: {
    backgroundColor: colors.bgPanel,
    // Use desktop active-tab neutral accent, not blue.
    borderLeftColor: colors.textSecondary
  },
  // Centred on the title's line; the unread bell sits under it.
  indicatorCol: {
    width: WORKTREE_ROW_LAYOUT.indicatorWidth,
    alignItems: 'center',
    marginRight: spacing.md,
    gap: spacing.xs
  },
  indicatorLine: {
    height: type.rowTitle.lineHeight,
    justifyContent: 'center'
  },
  worktreeMain: {
    flex: 1,
    minWidth: 0
  },
  worktreeNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  worktreeName: {
    ...type.rowTitle,
    fontWeight: '500',
    color: colors.textPrimary,
    flexShrink: 1
  },
  worktreeNameUnread: {
    fontWeight: '600'
  },
  // Paused or read-only: quieter colours at full opacity, so the text keeps its contrast.
  worktreeNameQuiet: {
    color: colors.textSecondary
  },
  subtitleQuiet: {
    color: colors.textMuted
  },
  prBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.bgRaised,
    paddingHorizontal: spacing.xsm,
    borderRadius: radii.pill
  },
  prNumber: {
    ...type.meta,
    color: colors.textSecondary
  },
  // Why: matches the desktop's compact repo chip, a small framed icon ahead of the title.
  repoChip: {
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.mark,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgRaised
  },
  folderBadge: {
    backgroundColor: colors.bgRaised,
    paddingHorizontal: spacing.xsm,
    paddingVertical: 1,
    borderRadius: radii.pill
  },
  folderBadgeText: {
    ...type.badge,
    color: colors.textSecondary
  },
  worktreeMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.xxs,
    gap: spacing.xs
  },
  repoName: {
    ...type.rowSubtitle,
    color: colors.textSecondary,
    maxWidth: 100
  },
  branchName: {
    ...type.rowSubtitle,
    color: colors.textSecondary,
    // Why: path takes only leftover space so badges truncate last.
    flex: 1
  },
  childBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.bgRaised,
    paddingHorizontal: spacing.xsm,
    paddingVertical: 1,
    borderRadius: radii.pill
  },
  childBadgeText: {
    ...type.badge,
    color: colors.textMuted
  },
  // Why the cap is on the name, not the badge: a health word after a long name must stay readable.
  hostBadge: {
    flexShrink: 1
  },
  hostBadgeText: {
    flexShrink: 1,
    maxWidth: 100
  },
  hostHealthText: {
    flexShrink: 0
  },
  lineageToggle: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
    backgroundColor: colors.bgRaised,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.control
  },
  lineageTogglePressed: {
    opacity: feedback.pressedOpacity
  },
  lineageToggleText: {
    ...type.badge,
    color: colors.textSecondary
  },
  terminalCount: {
    ...type.meta,
    marginLeft: 'auto',
    color: colors.textMuted
  }
}))
