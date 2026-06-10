/**
 * Conversations page tests — Sprint 72 T72-8 pre-scaffold.
 *
 * Sprint 36B shipped Conversations (route /conversations) with no test coverage.
 * Sprint 72 refactors + polishes with 7 sub-components + search/loading/empty states.
 *
 * Pre-scaffolded 2026-05-07. FE implements T72-1..7 (refactor) + T72-8..13 (features).
 * All todos verified in T72-9 full verify.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { CommandRegistryProvider } from '../context/CommandRegistryContext'

// ─── Mock SSE ─────────────────────────────────────────────────────────────────
vi.mock('../hooks/useSSE', () => ({
  useSSE: () => ({ events: [], connected: 'connected', dropped: 0, lastEventId: null }),
}))

// ─── Utilities ────────────────────────────────────────────────────────────────

function makeQC() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } })
}

function Wrapper({ children, qc }: { children: React.ReactNode; qc: QueryClient }) {
  return (
    <QueryClientProvider client={qc}>
      <CommandRegistryProvider>
        <MemoryRouter>{children}</MemoryRouter>
      </CommandRegistryProvider>
    </QueryClientProvider>
  )
}

// ─── Sprint 72 — Conversations refactor regression guards (T72-1..7) ───────────

describe('Conversations refactor — Sprint 72 (T72-1..7)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('Conversations.tsx orchestrator < 150 LOC after refactor')
  // Acceptance: wc -l packages/.../Conversations.tsx ≤ 150
  // Was ~600+ LOC. Tester verifies with wc -l in T72-9 full verify.

  it.todo('ProjectPicker primitive in dedicated file')
  // Acceptance: pages/conversations/ProjectPicker.tsx exports ProjectPicker
  // Renders project tabs/dropdown from /api/projects/cwds
  // data-testid="project-picker" present

  it.todo('ConversationList primitive in dedicated file')
  // Acceptance: pages/conversations/ConversationList.tsx exports ConversationList
  // Renders list of ConversationRow items for selected project

  it.todo('ConversationRow primitive in dedicated file')
  // Acceptance: pages/conversations/ConversationRow.tsx exports ConversationRow
  // Renders data-testid="conversation-row-{id}" with messageCount + sizeBytes

  it.todo('TranscriptModal primitive in dedicated file')
  // Acceptance: pages/conversations/TranscriptModal.tsx exports TranscriptModal
  // Renders conversation messages with role-styled bubbles in a modal

  it.todo('conversation-format helpers in dedicated file')
  // Acceptance: pages/conversations/conversation-format.ts exports:
  //   formatBytes(bytes) → "2.1 KB", "7.9 MB"
  //   formatMessageCount(n) → "2,385 messages" or "2 messages"
  // Pure functions — no React deps

  it.todo('useConversationsList hook in dedicated file')
  // Acceptance: pages/conversations/useConversationsList.ts exports useConversationsList
  //   Returns { conversations, isLoading, error, search, setSearch }
  //   Filters by search term (conversation id prefix or filename match)
})

// ─── Sprint 72 — Conversations features (T72-8..13) ───────────────────────────

describe('Conversations features — Sprint 72 (T72-8..13)', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
  })
  afterEach(() => vi.restoreAllMocks())

  it.todo('ProjectPicker shows top 10 + searchable when 591 projects available')
  // Acceptance: when /api/projects/cwds returns 591 projects:
  //   ProjectPicker shows first 10 as tabs/chips by default
  //   A search input allows filtering to find specific projects
  //   data-testid="project-search" or similar
  //   Selecting a project updates the conversation list
  // Mock: /api/projects/cwds returns { items: Array(591) }

  it.todo('ConversationRow shows messageCount + sizeBytes formatted')
  // Acceptance: conversation-row-{id} shows:
  //   data-testid="conversation-message-count-{id}" with formatted count
  //   e.g. "2,385 messages" for 2385, "2 messages" for 2
  //   data-testid="conversation-size-{id}" with formatted bytes
  //   e.g. "7.9 MB" for 8290000 bytes, "2.1 KB" for 2100 bytes

  it.todo('Click row → TranscriptModal opens')
  // Acceptance: clicking conversation-row-{id} opens data-testid="transcript-modal"
  //   Modal shows conversation messages with role bubbles
  //   Close button or Escape key closes modal

  it.todo('Search input filters by id (debounced 300ms)')
  // Acceptance: data-testid="conversation-search" input filters ConversationRows
  //   typing first 8 chars of conversation id → only matching row visible
  //   debounced 300ms (use vi.useFakeTimers)

  it.todo('Loading skeleton renders during fetch')
  // Acceptance: while /api/conversations fetch is pending:
  //   data-testid="conversation-skeleton" renders (3+ skeleton rows)
  //   "Loading…" text NOT shown (shimmer only)

  it.todo('Empty state when no project selected / no conversations')
  // Acceptance (no project): data-testid="conversations-no-project" with
  //   "Select a project to view conversations" message
  // Acceptance (project selected, 0 results): data-testid="conversations-empty"
  //   "No conversations found for this project"
})
