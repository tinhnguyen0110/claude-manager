/**
 * ProjectPicker — searchable project dropdown for 591 projects (Sprint 72 T72-4).
 * Shows top 10 by lastActivity by default; type to filter.
 * data-testid="conv-project-picker"
 */
import { useState, useDeferredValue } from 'react'
import { formatProjectName } from '../../lib/format'
import { encodeProjectPath } from './conversation-format'

interface CwdEntry {
  cwd: string
  taskCount: number
  lastActivity: number | null
}

export interface ProjectPickerProps {
  projects: CwdEntry[]
  selectedProject: string | null
  onSelect: (encodedProject: string) => void
}

export function ProjectPicker({ projects, selectedProject, onSelect }: ProjectPickerProps) {
  const [filterInput, setFilterInput] = useState('')
  const debouncedFilter = useDeferredValue(filterInput)

  // Sort by lastActivity desc, filter by input
  const sorted = [...projects].sort((a, b) => (b.lastActivity ?? 0) - (a.lastActivity ?? 0))
  const filtered = debouncedFilter
    ? sorted.filter((p) => {
        const q = debouncedFilter.toLowerCase()
        // Search both display name AND full path — catches /tmp, /var, other non-standard paths
        return formatProjectName(p.cwd).toLowerCase().includes(q) || p.cwd.toLowerCase().includes(q)
      })
    : sorted

  const visible = filtered.slice(0, 10)
  const selectedName = selectedProject
    ? formatProjectName(
        projects.find((p) => encodeProjectPath(p.cwd) === selectedProject)?.cwd ?? selectedProject,
      )
    : 'Select project…'

  return (
    <div
      data-testid="conv-project-picker"
      style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '14px' }}
    >
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <input
          data-testid="conv-project-search"
          type="search"
          value={filterInput}
          onChange={(e) => setFilterInput(e.target.value)}
          placeholder={`Filter projects… (${projects.length} total)`}
          aria-label="Filter projects"
          style={{
            flex: 1,
            padding: '6px 10px',
            fontSize: '12.5px',
            background: 'var(--bg-2)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-2)',
            color: 'var(--ink-1)',
            fontFamily: 'var(--font-mono)',
            boxSizing: 'border-box',
          }}
        />
        {selectedProject && (
          <span
            style={{
              fontSize: '11px',
              color: 'var(--accent)',
              fontFamily: 'var(--font-mono)',
              maxWidth: '200px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
            title={selectedName}
          >
            {selectedName}
          </span>
        )}
      </div>

      {/* Project buttons: show top 10 by activity */}
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {visible.map((p) => {
          const enc = encodeProjectPath(p.cwd)
          const isActive = enc === selectedProject
          return (
            <button
              key={p.cwd}
              onClick={() => onSelect(enc)}
              data-testid={`project-${enc}`}
              title={p.cwd}
              style={{
                padding: '4px 10px',
                fontSize: '11px',
                background: isActive ? 'var(--accent-soft)' : 'var(--bg-2)',
                color: isActive ? 'var(--accent)' : 'var(--ink-2)',
                border: `1px solid ${isActive ? 'var(--accent-line)' : 'var(--border)'}`,
                borderRadius: 'var(--r-2)',
                cursor: 'pointer',
                fontFamily: 'var(--font-mono)',
                maxWidth: '180px',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {formatProjectName(p.cwd)}
            </button>
          )
        })}
        {filtered.length > 10 && (
          <span style={{ fontSize: '11px', color: 'var(--ink-3)', alignSelf: 'center' }}>
            +{filtered.length - 10} more — type to filter
          </span>
        )}
      </div>
    </div>
  )
}
