import { expect, it } from 'vitest'
import type { UnifiedWorktreeRow } from '../workspace-attribution/resource-usage-merge-types'
import { sortWorktrees } from './resource-row-sort'

const MB = 1024 * 1024

function worktree(id: string, memory: number, cpu: number): UnifiedWorktreeRow {
  return {
    worktreeId: id,
    worktreeName: id,
    repoId: 'repo',
    repoName: 'repo',
    cpu,
    memory,
    history: [],
    browsers: [],
    chats: [
      { agentSessionId: `${id}-a`, agent: 'claude', name: 'beta', cpu: 0, memory: 90 * MB },
      { agentSessionId: `${id}-b`, agent: 'claude', name: 'alpha', cpu: 40, memory: 386 * MB },
      { agentSessionId: `${id}-c`, agent: 'codex', name: null, cpu: 3, memory: 164 * MB }
    ],
    sessions: [
      { sessionId: `${id}-s1`, label: 'zsh', cpu: 0, memory: 10 * MB },
      { sessionId: `${id}-s2`, label: 'dev', cpu: null, memory: null },
      { sessionId: `${id}-s3`, label: 'build', cpu: 9, memory: 50 * MB }
    ]
  } as unknown as UnifiedWorktreeRow
}

it('orders chats and terminals inside each workspace by the sorted column', () => {
  const [byMemory] = sortWorktrees([worktree('w', 1, 1)], 'memory')
  expect(byMemory.chats?.map((c) => c.name ?? c.agent)).toEqual(['alpha', 'codex', 'beta'])
  // Unsampled terminals stay last in descending metric sorts.
  expect(byMemory.sessions.map((s) => s.label)).toEqual(['build', 'zsh', 'dev'])

  const [byCpu] = sortWorktrees([worktree('w', 1, 1)], 'cpu')
  expect(byCpu.chats?.map((c) => c.name ?? c.agent)).toEqual(['alpha', 'codex', 'beta'])

  const [byName] = sortWorktrees([worktree('w', 1, 1)], 'name')
  expect(byName.chats?.map((c) => c.name ?? c.agent)).toEqual(['alpha', 'beta', 'codex'])
  expect(byName.sessions.map((s) => s.label)).toEqual(['build', 'dev', 'zsh'])
})

it("orders workspaces and reuses a workspace's sorted copy for the same sort", () => {
  const small = worktree('small', 1 * MB, 0)
  const large = worktree('large', 9 * MB, 0)
  const first = sortWorktrees([small, large], 'memory')
  expect(first.map((w) => w.worktreeId)).toEqual(['large', 'small'])
  expect(sortWorktrees([small, large], 'memory')[0]).toBe(first[0])
})
