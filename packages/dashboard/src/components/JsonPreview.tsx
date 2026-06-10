/**
 * JsonPreview — read-only JSON view with syntax highlighting.
 *
 * Uses CCM design tokens for syntax colors (matched to tokens.css tool colors).
 * Handles:
 * - Large JSON (>maxLines): truncated + "show full" button (avoids DOM lock)
 * - Circular references: replaced with "[Circular]" string during stringify
 * - Invalid input: displayed as plain pre-formatted text
 *
 * No external highlighting library — token-matched CSS colors applied inline.
 */

import { useCallback, useMemo, useState } from 'react'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface JsonPreviewProps {
  value: unknown
  /** Max lines before truncation. Default: 100 */
  maxLines?: number
  /** Indent size. Default: 2 */
  indent?: number
  /** Title shown above the preview */
  title?: string
  'data-testid'?: string
}

// ─── Circular-safe stringify ──────────────────────────────────────────────────

function safeStringify(value: unknown, indent: number): string {
  const seen = new WeakSet()
  try {
    return (
      JSON.stringify(
        value,
        (_key, val) => {
          if (typeof val === 'object' && val !== null) {
            if (seen.has(val)) return '[Circular]'
            seen.add(val)
          }
          return val as unknown
        },
        indent,
      ) ?? 'null'
    )
  } catch {
    return String(value)
  }
}

// ─── Simple token-based highlighter ──────────────────────────────────────────

interface Token {
  type: 'key' | 'string' | 'number' | 'boolean' | 'null' | 'punctuation' | 'other'
  value: string
}

function tokenize(json: string): Token[] {
  const tokens: Token[] = []
  let i = 0

  while (i < json.length) {
    // Skip whitespace
    if (/\s/.test(json[i] ?? '')) {
      const start = i
      while (i < json.length && /\s/.test(json[i] ?? '')) i++
      tokens.push({ type: 'other', value: json.slice(start, i) })
      continue
    }

    // String — could be key or value
    if (json[i] === '"') {
      let str = '"'
      i++
      while (i < json.length && json[i] !== '"') {
        if (json[i] === '\\') {
          str += json[i]
          i++
        }
        str += json[i] ?? ''
        i++
      }
      str += '"'
      i++

      // Check if followed by ':' (it's a key)
      let j = i
      while (j < json.length && /\s/.test(json[j] ?? '')) j++
      const isKey = json[j] === ':'
      tokens.push({ type: isKey ? 'key' : 'string', value: str })
      continue
    }

    // Number
    if (/[-0-9]/.test(json[i] ?? '')) {
      const start = i
      while (i < json.length && /[0-9.eE+\-]/.test(json[i] ?? '')) i++
      tokens.push({ type: 'number', value: json.slice(start, i) })
      continue
    }

    // Boolean / null
    if (json.slice(i, i + 4) === 'true') {
      tokens.push({ type: 'boolean', value: 'true' })
      i += 4
      continue
    }
    if (json.slice(i, i + 5) === 'false') {
      tokens.push({ type: 'boolean', value: 'false' })
      i += 5
      continue
    }
    if (json.slice(i, i + 4) === 'null') {
      tokens.push({ type: 'null', value: 'null' })
      i += 4
      continue
    }

    // Punctuation
    if (/[{}[\]:,]/.test(json[i] ?? '')) {
      tokens.push({ type: 'punctuation', value: json[i] ?? '' })
      i++
      continue
    }

    // Fallback
    tokens.push({ type: 'other', value: json[i] ?? '' })
    i++
  }

  return tokens
}

const TOKEN_COLORS: Record<Token['type'], string> = {
  key: 'var(--c-edit)', // blue — key names
  string: 'var(--c-read)', // green — string values
  number: 'var(--c-task)', // amber — numbers
  boolean: 'var(--c-bash)', // purple — booleans
  null: 'var(--ink-3)', // muted — null
  punctuation: 'var(--ink-2)', // label — brackets/commas
  other: 'var(--ink-1)', // secondary — whitespace etc.
}

// ─── Component ────────────────────────────────────────────────────────────────

const DEFAULT_MAX_LINES = 100

export function JsonPreview({
  value,
  maxLines = DEFAULT_MAX_LINES,
  indent = 2,
  title,
  'data-testid': testId,
}: JsonPreviewProps) {
  const [showFull, setShowFull] = useState(false)

  const jsonString = useMemo(() => safeStringify(value, indent), [value, indent])

  const lines = useMemo(() => jsonString.split('\n'), [jsonString])
  const isTruncated = !showFull && lines.length > maxLines
  const visibleJson = isTruncated ? lines.slice(0, maxLines).join('\n') : jsonString

  const tokens = useMemo(() => tokenize(visibleJson), [visibleJson])

  const handleShowFull = useCallback(() => setShowFull(true), [])

  return (
    <div data-testid={testId} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      {title != null && (
        <div
          style={{
            fontSize: '11px',
            color: 'var(--ink-2)',
            fontWeight: 500,
            letterSpacing: '.01em',
          }}
        >
          {title}
        </div>
      )}

      <pre
        data-testid={testId != null ? `${testId}-code` : 'json-preview-code'}
        aria-label={title != null ? `${title} JSON preview` : 'JSON preview'}
        role="region"
        style={{
          background: 'var(--bg-0)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-2)',
          padding: '10px 12px',
          fontFamily: 'var(--font-mono)',
          fontSize: '11.5px',
          color: 'var(--ink-1)',
          lineHeight: '1.55',
          overflowX: 'auto',
          margin: 0,
          maxHeight: showFull ? 'none' : '400px',
          overflowY: showFull ? 'auto' : 'hidden',
          whiteSpace: 'pre',
        }}
      >
        {tokens.map((token, i) => (
          <span key={i} style={{ color: TOKEN_COLORS[token.type] }}>
            {token.value}
          </span>
        ))}
        {isTruncated && (
          <span style={{ color: 'var(--ink-3)' }}>
            {'\n'}… ({lines.length - maxLines} more lines)
          </span>
        )}
      </pre>

      {isTruncated && (
        <button
          data-testid={testId != null ? `${testId}-show-full` : 'json-preview-show-full'}
          onClick={handleShowFull}
          style={{
            alignSelf: 'flex-start',
            padding: '3px 8px',
            fontSize: '11px',
            background: 'var(--bg-3)',
            color: 'var(--ink-1)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            cursor: 'pointer',
          }}
        >
          Show full ({lines.length.toLocaleString()} lines)
        </button>
      )}
    </div>
  )
}
