/**
 * Sprint 72 tests — Conversations polish.
 * T72-2: subcomponents exist (ProjectPicker, ConversationRow, ConversationList, TranscriptModal)
 * T72-4: conv-project-picker testid + searchable
 * T72-5: conv-row-{id} testid with metadata
 * T72-6: conv-search-input
 * T72-7: loading skeleton + empty states
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { ProjectPicker } from './conversations/ProjectPicker'
import { ConversationRow } from './conversations/ConversationRow'
import { ConversationList } from './conversations/ConversationList'
import {
  encodeProjectPath,
  formatBytes,
  formatRelTime,
  ROLE_COLORS,
} from './conversations/conversation-format'
import type { ConversationSummary } from '../api/client'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeQC() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } })
}

function Wrapper({ children }: { children: React.ReactNode }) {
  return (
    <MemoryRouter>
      <QueryClientProvider client={makeQC()}>{children}</QueryClientProvider>
    </MemoryRouter>
  )
}

function makeConv(partial?: Partial<ConversationSummary>): ConversationSummary {
  return {
    id: 'test-conv-id-1234',
    project: 'my-project',
    startedAt: '2026-05-01T10:00:00Z',
    lastActiveAt: '2026-05-01T11:00:00Z',
    messageCount: 42,
    sizeBytes: 1536,
    ...partial,
  }
}

const MOCK_PROJECTS = [
  { cwd: '/home/user/project-a', taskCount: 5, lastActivity: Date.now() - 1000 },
  { cwd: '/home/user/project-b', taskCount: 2, lastActivity: Date.now() - 2000 },
]

// ─── T72-2: conversation-format.ts ────────────────────────────────────────────

describe('conversation-format — T72-2', () => {
  it('encodeProjectPath converts slashes to dashes', () => {
    expect(encodeProjectPath('/home/user/project')).toBe('-home-user-project')
  })

  it('formatBytes formats correctly', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2.0 KB')
    expect(formatBytes(1536000)).toContain('MB')
  })

  it('formatRelTime returns "just now" for recent timestamps', () => {
    const recent = new Date(Date.now() - 30000).toISOString()
    expect(formatRelTime(recent)).toBe('just now')
  })

  it('formatRelTime returns "—" for invalid date', () => {
    expect(formatRelTime('')).toBe('—')
  })

  it('ROLE_COLORS has entries for common roles', () => {
    expect(ROLE_COLORS['user']).toBeTruthy()
    expect(ROLE_COLORS['assistant']).toBeTruthy()
    expect(ROLE_COLORS['system']).toBeTruthy()
  })
})

// ─── T72-4: ProjectPicker ─────────────────────────────────────────────────────

describe('ProjectPicker — T72-4', () => {
  it('renders conv-project-picker testid', () => {
    render(<ProjectPicker projects={MOCK_PROJECTS} selectedProject={null} onSelect={() => {}} />, {
      wrapper: Wrapper,
    })
    expect(screen.getByTestId('conv-project-picker')).toBeInTheDocument()
  })

  it('renders project filter input', () => {
    render(<ProjectPicker projects={MOCK_PROJECTS} selectedProject={null} onSelect={() => {}} />, {
      wrapper: Wrapper,
    })
    expect(screen.getByTestId('conv-project-search')).toBeInTheDocument()
  })

  it('shows top 10 projects (limited)', () => {
    const manyProjects = Array.from({ length: 15 }, (_, i) => ({
      cwd: `/home/user/project-${i}`,
      taskCount: i,
      lastActivity: Date.now() - i * 1000,
    }))
    render(<ProjectPicker projects={manyProjects} selectedProject={null} onSelect={() => {}} />, {
      wrapper: Wrapper,
    })
    // Only 10 shown + overflow message
    expect(screen.getByText(/\+5 more/)).toBeInTheDocument()
  })

  it('calls onSelect when project clicked', async () => {
    const onSelect = vi.fn()
    render(<ProjectPicker projects={MOCK_PROJECTS} selectedProject={null} onSelect={onSelect} />, {
      wrapper: Wrapper,
    })
    const enc = encodeProjectPath(MOCK_PROJECTS[0]!.cwd)
    await userEvent.click(screen.getByTestId(`project-${enc}`))
    expect(onSelect).toHaveBeenCalledWith(enc)
  })

  it('filters by search input', async () => {
    render(<ProjectPicker projects={MOCK_PROJECTS} selectedProject={null} onSelect={() => {}} />, {
      wrapper: Wrapper,
    })
    await userEvent.type(screen.getByTestId('conv-project-search'), 'project-a')
    // Should only show project-a
    expect(
      screen.getByTestId(`project-${encodeProjectPath('/home/user/project-a')}`),
    ).toBeInTheDocument()
    expect(
      screen.queryByTestId(`project-${encodeProjectPath('/home/user/project-b')}`),
    ).not.toBeInTheDocument()
  })
})

// ─── T72-5: ConversationRow ───────────────────────────────────────────────────

describe('ConversationRow — T72-5', () => {
  function renderRow(conv = makeConv()) {
    render(
      <table>
        <tbody>
          <ConversationRow conv={conv} onClick={() => {}} isFirst={true} />
        </tbody>
      </table>,
      { wrapper: Wrapper },
    )
  }

  it('renders conv-row-{id} testid', () => {
    const conv = makeConv()
    renderRow(conv)
    expect(screen.getByTestId(`conv-row-${conv.id}`)).toBeInTheDocument()
  })

  it('shows short id', () => {
    const conv = makeConv({ id: 'abcdef1234567890' })
    renderRow(conv)
    expect(screen.getByTestId(`conv-row-${conv.id}`).textContent).toContain('abcdef12345678')
  })

  it('shows message count', () => {
    renderRow(makeConv({ messageCount: 42 }))
    expect(screen.getByTestId('conv-row-test-conv-id-1234').textContent).toContain('42')
  })

  it('shows formatted size', () => {
    renderRow(makeConv({ sizeBytes: 2048 }))
    expect(screen.getByTestId('conv-row-test-conv-id-1234').textContent).toContain('KB')
  })

  it('calls onClick when row clicked', async () => {
    const onClick = vi.fn()
    render(
      <table>
        <tbody>
          <ConversationRow conv={makeConv()} onClick={onClick} isFirst={true} />
        </tbody>
      </table>,
      { wrapper: Wrapper },
    )
    await userEvent.click(screen.getByTestId('conv-row-test-conv-id-1234'))
    expect(onClick).toHaveBeenCalled()
  })
})

// ─── T72-6/7: ConversationList ────────────────────────────────────────────────

describe('ConversationList — T72-6/7', () => {
  it('shows conv-search-input when project selected', () => {
    render(
      <ConversationList
        conversations={[makeConv()]}
        isLoading={false}
        onSelect={() => {}}
        noProjectSelected={false}
      />,
      { wrapper: Wrapper },
    )
    expect(screen.getByTestId('conv-search-input')).toBeInTheDocument()
  })

  it('shows conv-no-project when no project selected', () => {
    render(
      <ConversationList
        conversations={[]}
        isLoading={false}
        onSelect={() => {}}
        noProjectSelected={true}
      />,
      { wrapper: Wrapper },
    )
    expect(screen.getByTestId('conv-no-project')).toBeInTheDocument()
  })

  it('shows conv-empty when no conversations', () => {
    render(
      <ConversationList
        conversations={[]}
        isLoading={false}
        onSelect={() => {}}
        noProjectSelected={false}
      />,
      { wrapper: Wrapper },
    )
    expect(screen.getByTestId('conv-empty')).toBeInTheDocument()
  })

  it('renders conversations-table with rows', () => {
    render(
      <ConversationList
        conversations={[makeConv()]}
        isLoading={false}
        onSelect={() => {}}
        noProjectSelected={false}
      />,
      { wrapper: Wrapper },
    )
    expect(screen.getByTestId('conversations-table')).toBeInTheDocument()
    expect(screen.getByTestId(`conv-row-${makeConv().id}`)).toBeInTheDocument()
  })

  it('filters conversations by search query', async () => {
    const convs = [
      makeConv({ id: 'match-conv-1234567890' }),
      makeConv({ id: 'other-conv-0987654321' }),
    ]
    render(
      <ConversationList
        conversations={convs}
        isLoading={false}
        onSelect={() => {}}
        noProjectSelected={false}
      />,
      { wrapper: Wrapper },
    )
    await userEvent.type(screen.getByTestId('conv-search-input'), 'match')
    expect(screen.getByTestId('conv-row-match-conv-1234567890')).toBeInTheDocument()
    expect(screen.queryByTestId('conv-row-other-conv-0987654321')).not.toBeInTheDocument()
  })
})
