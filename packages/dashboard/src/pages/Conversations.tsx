/**
 * Conversations — Sprint 36B FE for Sprint 36 BE conversation history.
 * Route: /conversations
 * Sprint 72 T72-3: refactored to <150 LOC orchestrator.
 * Sprint 86 T86-FE-2: ?open=<sessionId> + ?project=<encoded> auto-opens TranscriptModal.
 *
 * Sub-components: pages/conversations/
 *   ProjectPicker.tsx, ConversationList.tsx, ConversationRow.tsx,
 *   TranscriptModal.tsx, conversation-format.ts, useConversationsList.ts
 */
import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useConversationsList } from './conversations/useConversationsList'
import { ProjectPicker } from './conversations/ProjectPicker'
import { ConversationList } from './conversations/ConversationList'
import { TranscriptModal } from './conversations/TranscriptModal'

export function Conversations() {
  const [searchParams] = useSearchParams()
  // T86-FE-2: deeplink support — ?open=<sessionId>&project=<encodedProject>
  const openSessionId = searchParams.get('open') ?? null
  const openProject = searchParams.get('project') ?? null

  const {
    cwds,
    activeProject,
    setSelectedProject,
    conversations,
    total,
    isLoading,
    selectedConv,
    setSelectedConv,
  } = useConversationsList()

  // T86-FE-2: When ?project= param is set, select that project
  useEffect(() => {
    if (openProject != null) {
      setSelectedProject(openProject)
    }
    // Only fire once on mount (openProject is from URL, stable)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // T86-FE-2: When ?open= param is set and conversations loaded, auto-open matching conv
  useEffect(() => {
    if (openSessionId == null || selectedConv != null) return
    const match = conversations.find((c) => c.id === openSessionId)
    if (match != null) {
      setSelectedConv(match)
    }
  }, [openSessionId, conversations, selectedConv, setSelectedConv])

  return (
    <div data-testid="screen-conversations" style={{ padding: '18px 22px 28px' }}>
      {/* Header */}
      <div
        style={{
          paddingBottom: '14px',
          marginBottom: '14px',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '11px',
            color: 'var(--ink-3)',
            marginBottom: '4px',
          }}
        >
          workspace / <span style={{ color: 'var(--ink-2)' }}>conversations</span>
        </div>
        <h1 style={{ fontSize: '18px', fontWeight: 600, margin: 0, letterSpacing: '-.01em' }}>
          Conversations
        </h1>
        <p style={{ margin: '4px 0 0', color: 'var(--ink-2)', fontSize: '12.5px' }}>
          Browse past Claude Code session transcripts (~/.claude/projects/)
          {total > 0 && ` · ${total} in this project`}
          {openSessionId != null &&
            conversations.find((c) => c.id === openSessionId) == null &&
            !isLoading && (
              <span style={{ color: 'var(--warn)', marginLeft: '8px' }}>
                · Conversation not available
              </span>
            )}
        </p>
      </div>

      {/* T72-4: Searchable project picker (591 projects — old segmented won't scale) */}
      <ProjectPicker
        projects={cwds}
        selectedProject={activeProject}
        onSelect={setSelectedProject}
      />

      {/* T72-5/6/7: Conversation list with search + skeletons */}
      <ConversationList
        conversations={conversations}
        isLoading={isLoading}
        onSelect={setSelectedConv}
        noProjectSelected={activeProject == null}
      />

      {/* Transcript modal */}
      {selectedConv != null && activeProject != null && (
        <TranscriptModal
          project={activeProject}
          summary={selectedConv}
          onClose={() => setSelectedConv(null)}
        />
      )}
    </div>
  )
}
