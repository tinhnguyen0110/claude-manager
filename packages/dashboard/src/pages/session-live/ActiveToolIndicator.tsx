/**
 * ActiveToolIndicator — badge showing the currently running tool call with elapsed time.
 */
import { useEffect, useState } from 'react'
import { Icon } from '../../Shell'

const TOOL_COLORS: Record<string, string> = {
  bash: 'var(--c-bash)',
  edit: 'var(--c-edit)',
  read: 'var(--c-read)',
  glob: 'var(--c-glob)',
  web: 'var(--c-web)',
}

export interface ActiveTool {
  toolName: string
  startedAt: number
  description?: string
}

export interface ActiveToolIndicatorProps {
  tool: ActiveTool | null
  'data-testid'?: string
}

export function ActiveToolIndicator({ tool, 'data-testid': testId }: ActiveToolIndicatorProps) {
  const [elapsedMs, setElapsedMs] = useState(0)

  useEffect(() => {
    if (tool == null) return
    const interval = setInterval(() => setElapsedMs(Date.now() - tool.startedAt), 100)
    return () => clearInterval(interval)
  }, [tool])

  if (tool == null) return null

  const color = TOOL_COLORS[tool.toolName.toLowerCase()] ?? 'var(--ink-2)'
  const elapsedS = (elapsedMs / 1000).toFixed(1)

  return (
    <div
      data-testid={testId}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '8px',
        padding: '4px 10px',
        background: 'var(--bg-3)',
        border: '1px solid var(--border-strong)',
        borderRadius: 'var(--r-2)',
        fontSize: '11.5px',
      }}
    >
      <span
        style={{
          width: '6px',
          height: '6px',
          borderRadius: '50%',
          background: color,
          flexShrink: 0,
          animation: 'ccm-pulse 1.6s infinite',
        }}
      />
      <Icon name="bolt" size={11} />
      <span style={{ fontFamily: 'var(--font-mono)', color }}>{tool.toolName}</span>
      {tool.description != null && (
        <span
          style={{
            color: 'var(--ink-2)',
            maxWidth: '200px',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {tool.description}
        </span>
      )}
      <span
        data-testid={testId != null ? `${testId}-elapsed` : 'tool-elapsed'}
        style={{ fontFamily: 'var(--font-mono)', fontSize: '10.5px', color: 'var(--ink-3)' }}
      >
        {elapsedS}s
      </span>
    </div>
  )
}
