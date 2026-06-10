/**
 * ActiveToolPanel — Sprint 61D T61D-1.
 * Full panel showing current active tool: name, running duration, input JSON, output preview.
 * Replaces/augments ActiveToolIndicator with full input/output visibility.
 *
 * Rendered BETWEEN stat strip and main grid in SessionLive.
 * Only rendered when activeTool is non-null.
 */
import { useEffect, useState } from 'react'
import type { ActiveTool } from './ActiveToolIndicator'

const TOOL_COLORS: Record<string, string> = {
  bash: 'var(--c-bash)',
  edit: 'var(--c-edit)',
  read: 'var(--c-read)',
  glob: 'var(--c-glob)',
  web: 'var(--c-web)',
  task: 'var(--c-task)',
}

export interface ActiveToolPanelProps {
  tool: ActiveTool | null
  /** JSON-serializable input for the tool call */
  toolInput?: Record<string, unknown>
  /** Preview of output (first ~80 chars from outputPreview field) */
  outputPreview?: string
}

function formatJson(obj: Record<string, unknown> | undefined): string {
  if (obj == null) return '—'
  try {
    return JSON.stringify(obj, null, 2)
  } catch {
    return String(obj)
  }
}

export function ActiveToolPanel({ tool, toolInput, outputPreview }: ActiveToolPanelProps) {
  const [elapsedMs, setElapsedMs] = useState(0)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    if (tool == null) return
    setElapsedMs(0)
    setExpanded(false)
    const interval = setInterval(() => setElapsedMs(Date.now() - tool.startedAt), 100)
    return () => clearInterval(interval)
  }, [tool])

  if (tool == null) return null

  const color = TOOL_COLORS[tool.toolName.toLowerCase()] ?? 'var(--ink-2)'
  const elapsedS = (elapsedMs / 1000).toFixed(1)
  const inputJson = formatJson(toolInput)
  const isTruncated = outputPreview != null && outputPreview.length >= 78

  return (
    <div
      data-testid="active-tool-panel"
      style={{
        background: 'var(--bg-2)',
        border: `1px solid ${color}33`,
        borderLeft: `3px solid ${color}`,
        borderRadius: 'var(--r-3)',
        padding: '12px 16px',
        marginBottom: '12px',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
      }}
    >
      {/* Header row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <span
          style={{
            width: '7px',
            height: '7px',
            borderRadius: '50%',
            background: color,
            flexShrink: 0,
            animation: 'ccm-pulse 1.6s infinite',
          }}
        />
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontWeight: 700,
            fontSize: '13px',
            color,
          }}
        >
          {tool.toolName}
        </span>
        <span
          data-testid="active-tool-panel-elapsed"
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '11px',
            color: 'var(--ink-3)',
            marginLeft: 'auto',
          }}
        >
          {elapsedS}s running
        </span>
      </div>

      {/* Input section */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <div
          style={{
            fontSize: '10px',
            fontWeight: 700,
            color: 'var(--ink-3)',
            textTransform: 'uppercase',
            letterSpacing: '.06em',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>Input</span>
          {/* T61D-7: copy input JSON */}
          {toolInput != null && (
            <button
              data-testid="active-tool-copy-input"
              onClick={() => {
                void navigator.clipboard?.writeText(inputJson)
              }}
              style={{
                padding: '1px 6px',
                fontSize: '10px',
                background: 'transparent',
                color: 'var(--ink-3)',
                border: '1px solid transparent',
                borderRadius: 'var(--r-1)',
                cursor: 'pointer',
              }}
              title="Copy input JSON"
            >
              ⎘ Copy
            </button>
          )}
        </div>
        <pre
          data-testid="active-tool-input"
          style={{
            margin: 0,
            fontFamily: 'var(--font-mono)',
            fontSize: '11px',
            color: 'var(--ink-1)',
            background: 'var(--bg-1)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-2)',
            padding: '8px 10px',
            maxHeight: '120px',
            overflowY: 'auto',
            overflowX: 'auto',
            whiteSpace: 'pre',
          }}
        >
          {inputJson}
        </pre>
      </div>

      {/* Output preview section */}
      {outputPreview != null && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <div
            style={{
              fontSize: '10px',
              fontWeight: 700,
              color: 'var(--ink-3)',
              textTransform: 'uppercase',
              letterSpacing: '.06em',
            }}
          >
            Output
          </div>
          <div
            data-testid="active-tool-output"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              color: 'var(--ink-2)',
              background: 'var(--bg-1)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-2)',
              padding: '8px 10px',
              maxHeight: expanded ? '300px' : '60px',
              overflowY: 'auto',
              overflowX: 'auto',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              transition: 'max-height 200ms',
            }}
          >
            {outputPreview}
          </div>
          {/* T61D-4: Show full expand */}
          {isTruncated && (
            <button
              data-testid="active-tool-show-full"
              onClick={() => setExpanded((e) => !e)}
              style={{
                alignSelf: 'flex-start',
                padding: '2px 8px',
                fontSize: '10.5px',
                background: 'transparent',
                color: 'var(--accent)',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              {expanded ? '▲ Show less' : '▼ Show full output'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
