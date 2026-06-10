/**
 * markdown-renderer.tsx — XSS-safe token-based markdown → React elements (Sprint 55 T55-2).
 * Sprint 77 T77-FE-7: added tables, links, blockquotes, strikethrough,
 *   ordered list numbering, nested list support.
 *
 * SECURITY: NEVER use dangerouslySetInnerHTML.
 * Tokens are converted directly to React elements — no HTML string is produced.
 * Links: only http://, https://, mailto: schemes allowed; javascript: → rejected, rendered as text.
 *
 * The XSS gate: <script>...</script> in plan content becomes plain paragraph text
 * because the tokenizer does not match HTML tags. React auto-escapes the chars.
 */

type ListToken =
  | { type: 'listitem'; text: string; ordered: false; indent: number }
  | { type: 'ordereditem'; text: string; ordered: true; number: number; indent: number }

type ColAlign = 'left' | 'center' | 'right'

type Token =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; text: string }
  | { type: 'codeblock'; lang: string; code: string }
  | ListToken
  | { type: 'table'; headers: string[]; aligns: ColAlign[]; rows: string[][] }
  | { type: 'blockquote'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'hr' }
  | { type: 'empty' }

// ─── URL safety ───────────────────────────────────────────────────────────────

const SAFE_URL_RE = /^(https?:|mailto:)/i

function sanitizeUrl(url: string): string | null {
  try {
    const trimmed = url.trim()
    // Allow relative paths and safe schemes only
    if (SAFE_URL_RE.test(trimmed)) return trimmed
    // Reject javascript:, data:, vbscript:, etc.
    return null
  } catch {
    return null
  }
}

// ─── Tokenizer ────────────────────────────────────────────────────────────────

function isTableSeparator(line: string): boolean {
  // A table separator line consists only of |, -, :, and spaces
  return /^\|?[\s:-]*[-]+[\s:-]*\|/.test(line) && /^[\s|:\-]+$/.test(line)
}

function parseTableRow(line: string): string[] {
  return line
    .replace(/^\||\|$/g, '') // strip leading/trailing |
    .split('|')
    .map((cell) => cell.trim())
}

/** Parse GFM column alignment from separator cell like `---`, `:---`, `:---:`, `---:` */
function parseAlign(sep: string): ColAlign {
  const s = sep.trim()
  const left = s.startsWith(':')
  const right = s.endsWith(':')
  if (left && right) return 'center'
  if (right) return 'right'
  return 'left'
}

/** Pad row to width, filling missing cells with empty string */
function padRow(row: string[], width: number): string[] {
  if (row.length >= width) return row.slice(0, width)
  return [...row, ...Array(width - row.length).fill('')]
}

function tokenize(md: string): Token[] {
  const tokens: Token[] = []
  const lines = md.split('\n')
  let i = 0

  while (i < lines.length) {
    const line = lines[i] ?? ''

    // Code block
    if (line.startsWith('```')) {
      const lang = line.slice(3).trim()
      const codeLines: string[] = []
      i++
      while (i < lines.length && !(lines[i] ?? '').startsWith('```')) {
        codeLines.push(lines[i] ?? '')
        i++
      }
      tokens.push({ type: 'codeblock', lang, code: codeLines.join('\n') })
      i++
      continue
    }

    // Table: detect pipe row followed by separator row
    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1] ?? '')) {
      const headers = parseTableRow(line)
      const sepCells = parseTableRow(lines[i + 1] ?? '')
      const aligns: ColAlign[] = sepCells.map(parseAlign)
      i += 2 // skip header + separator
      const rows: string[][] = []
      while (i < lines.length && (lines[i] ?? '').includes('|')) {
        // Pad ragged rows to header width
        rows.push(padRow(parseTableRow(lines[i] ?? ''), headers.length))
        i++
      }
      tokens.push({ type: 'table', headers, aligns, rows })
      continue
    }

    // Heading
    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/)
    if (headingMatch) {
      const level = Math.min(headingMatch[1]!.length, 6) as 1 | 2 | 3 | 4 | 5 | 6
      tokens.push({ type: 'heading', level, text: headingMatch[2]! })
      i++
      continue
    }

    // HR
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      tokens.push({ type: 'hr' })
      i++
      continue
    }

    // Blockquote (line starts with "> ")
    if (/^>\s?/.test(line)) {
      const bqLines = [line.replace(/^>\s?/, '')]
      i++
      while (i < lines.length && /^>\s?/.test(lines[i] ?? '')) {
        bqLines.push((lines[i] ?? '').replace(/^>\s?/, ''))
        i++
      }
      tokens.push({ type: 'blockquote', text: bqLines.join(' ') })
      continue
    }

    // Ordered list item (with indentation)
    const orderedMatch = line.match(/^(\s*)(\d+)\.\s(.+)$/)
    if (orderedMatch) {
      const indent = orderedMatch[1]!.length
      const number = parseInt(orderedMatch[2]!, 10)
      tokens.push({ type: 'ordereditem', text: orderedMatch[3]!, ordered: true, number, indent })
      i++
      continue
    }

    // Unordered list item (with indentation)
    const unorderedMatch = line.match(/^(\s*)[-*+]\s(.+)$/)
    if (unorderedMatch) {
      const indent = unorderedMatch[1]!.length
      tokens.push({ type: 'listitem', text: unorderedMatch[2]!, ordered: false, indent })
      i++
      continue
    }

    // Empty line
    if (line.trim() === '') {
      tokens.push({ type: 'empty' })
      i++
      continue
    }

    // Paragraph — accumulate until blank or special line
    const paraLines = [line]
    i++
    while (
      i < lines.length &&
      (lines[i] ?? '').trim() !== '' &&
      !/^#{1,6}\s/.test(lines[i] ?? '') &&
      !/^```/.test(lines[i] ?? '') &&
      !/^[-*+]\s/.test(lines[i] ?? '') &&
      !/^\d+\.\s/.test(lines[i] ?? '') &&
      !/^>\s?/.test(lines[i] ?? '') &&
      !(lines[i] ?? '').includes('|')
    ) {
      paraLines.push(lines[i] ?? '')
      i++
    }
    tokens.push({ type: 'paragraph', text: paraLines.join(' ') })
  }

  return tokens
}

// ─── Inline renderer ──────────────────────────────────────────────────────────

/** Render inline spans: **bold**, _italic_, `code`, ~~strike~~, [link](url). Returns array of React nodes. */
function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = []
  // Pattern: bold, italic, code, strikethrough, links
  const RE = /(\*\*|__)(.*?)\1|(\*|_)(.*?)\3|`([^`]+)`|~~(.*?)~~|\[([^\]]+)\]\(([^)]+)\)/g
  let last = 0
  let match: RegExpExecArray | null
  let idx = 0

  while ((match = RE.exec(text)) !== null) {
    if (match.index > last) {
      parts.push(text.slice(last, match.index))
    }
    if (match[1]) {
      // Bold (**text** or __text__)
      parts.push(<strong key={idx++}>{match[2]}</strong>)
    } else if (match[3]) {
      // Italic (*text* or _text_)
      parts.push(<em key={idx++}>{match[4]}</em>)
    } else if (match[5] != null) {
      // Inline code
      parts.push(
        <code
          key={idx++}
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '0.9em',
            background: 'var(--bg-3)',
            padding: '1px 4px',
            borderRadius: '3px',
          }}
        >
          {match[5]}
        </code>,
      )
    } else if (match[6] != null) {
      // Strikethrough ~~text~~
      parts.push(<del key={idx++}>{match[6]}</del>)
    } else if (match[7] != null && match[8] != null) {
      // Link [text](url) — XSS: only allow safe schemes
      const safeUrl = sanitizeUrl(match[8])
      if (safeUrl) {
        parts.push(
          <a
            key={idx++}
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--accent)', textDecoration: 'underline' }}
          >
            {match[7]}
          </a>,
        )
      } else {
        // Unsafe URL → render link text as plain text (XSS safe)
        parts.push(match[7])
      }
    }
    last = RE.lastIndex
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}

// ─── Nested list builder ──────────────────────────────────────────────────────

interface ListNode {
  text: string
  ordered: boolean
  number: number | null
  children: ListNode[]
}

function buildNestedList(items: ListToken[]): ListNode[] {
  const roots: ListNode[] = []
  const stack: { indent: number; node: ListNode }[] = []

  for (const item of items) {
    const node: ListNode = {
      text: item.text,
      ordered: item.ordered,
      number: item.ordered ? item.number : null,
      children: [],
    }

    // Pop stack items with indent >= current (find parent)
    while (stack.length > 0 && stack[stack.length - 1]!.indent >= item.indent) {
      stack.pop()
    }

    if (stack.length === 0) {
      roots.push(node)
    } else {
      stack[stack.length - 1]!.node.children.push(node)
    }

    stack.push({ indent: item.indent, node })
  }

  return roots
}

function renderListNodes(nodes: ListNode[], key: number): React.ReactNode {
  if (nodes.length === 0) return null
  const isOrdered = nodes[0]!.ordered
  const Tag = isOrdered ? 'ol' : 'ul'
  return (
    <Tag
      key={key}
      style={{
        margin: '4px 0',
        paddingLeft: '20px',
        display: 'flex',
        flexDirection: 'column',
        gap: '2px',
      }}
    >
      {nodes.map((node, j) => (
        <li
          key={j}
          style={{
            fontSize: '13px',
            color: 'var(--ink-1)',
            lineHeight: 1.5,
            listStyleType: isOrdered ? 'decimal' : 'disc',
          }}
        >
          {renderInline(node.text)}
          {node.children.length > 0 && renderListNodes(node.children, j * 1000)}
        </li>
      ))}
    </Tag>
  )
}

// ─── MarkdownRenderer ─────────────────────────────────────────────────────────

export function MarkdownRenderer({
  content,
  'data-testid': testId,
}: {
  content: string | null | undefined
  'data-testid'?: string
}) {
  if (!content?.trim()) {
    return (
      <p data-testid={testId} style={{ color: 'var(--ink-3)', fontStyle: 'italic' }}>
        (empty plan)
      </p>
    )
  }

  const tokens = tokenize(content ?? '')
  const HEADING_SIZE = { 1: '20px', 2: '17px', 3: '15px', 4: '13.5px', 5: '12.5px', 6: '12px' }

  // Group consecutive list items (ordered + unordered together as a block)
  const elements: React.ReactNode[] = []
  let i = 0

  while (i < tokens.length) {
    const token = tokens[i]!

    if (token.type === 'listitem' || token.type === 'ordereditem') {
      const listTokens: ListToken[] = [token as ListToken]
      while (
        i + 1 < tokens.length &&
        (tokens[i + 1]!.type === 'listitem' || tokens[i + 1]!.type === 'ordereditem')
      ) {
        i++
        listTokens.push(tokens[i] as ListToken)
      }
      const nodes = buildNestedList(listTokens)
      elements.push(renderListNodes(nodes, i))
    } else if (token.type === 'heading') {
      const Tag = `h${token.level}` as keyof JSX.IntrinsicElements
      elements.push(
        <Tag
          key={i}
          style={{
            margin: '12px 0 4px',
            fontSize: HEADING_SIZE[token.level],
            fontWeight: 600,
            color: 'var(--ink-0)',
            lineHeight: 1.3,
          }}
        >
          {renderInline(token.text)}
        </Tag>,
      )
    } else if (token.type === 'paragraph') {
      elements.push(
        <p
          key={i}
          style={{ margin: '6px 0', fontSize: '13px', color: 'var(--ink-1)', lineHeight: 1.6 }}
        >
          {renderInline(token.text)}
        </p>,
      )
    } else if (token.type === 'codeblock') {
      elements.push(
        <pre
          key={i}
          style={{
            margin: '10px 0',
            padding: '10px 12px',
            background: 'var(--bg-0)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-2)',
            fontFamily: 'var(--font-mono)',
            fontSize: '12px',
            color: 'var(--ink-1)',
            overflowX: 'auto',
            whiteSpace: 'pre',
          }}
        >
          <code>{token.code}</code>
        </pre>,
      )
    } else if (token.type === 'table') {
      elements.push(
        <div key={i} style={{ overflowX: 'auto', margin: '12px 0' }} data-testid="md-table">
          <table
            data-testid="plan-table"
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: '12.5px',
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-2)',
              overflow: 'hidden',
            }}
          >
            <thead style={{ background: 'var(--bg-3)' }}>
              <tr>
                {token.headers.map((h, j) => (
                  <th
                    key={j}
                    style={{
                      padding: '8px 10px',
                      textAlign: token.aligns[j] ?? 'left',
                      fontWeight: 600,
                      color: 'var(--ink-0)',
                      borderBottom: '1px solid var(--border-strong)',
                      borderRight:
                        j < token.headers.length - 1 ? '1px solid var(--border)' : 'none',
                    }}
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {token.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={token.headers.length}
                    style={{
                      padding: '10px',
                      textAlign: 'center',
                      color: 'var(--ink-3)',
                      fontStyle: 'italic',
                    }}
                  >
                    (no data)
                  </td>
                </tr>
              ) : (
                token.rows.map((row, ri) => (
                  <tr key={ri} style={{ background: ri % 2 === 0 ? 'transparent' : 'var(--bg-2)' }}>
                    {row.map((cell, ci) => (
                      <td
                        key={ci}
                        style={{
                          padding: '6px 10px',
                          textAlign: token.aligns[ci] ?? 'left',
                          color: 'var(--ink-1)',
                          borderTop: ri > 0 ? '1px solid var(--border)' : 'none',
                          borderRight: ci < row.length - 1 ? '1px solid var(--border)' : 'none',
                          verticalAlign: 'top',
                        }}
                      >
                        {renderInline(cell)}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>,
      )
    } else if (token.type === 'blockquote') {
      elements.push(
        <blockquote
          key={i}
          data-testid="md-blockquote"
          style={{
            margin: '8px 0',
            paddingLeft: '12px',
            borderLeft: '3px solid var(--accent-line)',
            color: 'var(--ink-2)',
            fontStyle: 'italic',
          }}
        >
          <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.6 }}>{renderInline(token.text)}</p>
        </blockquote>,
      )
    } else if (token.type === 'hr') {
      elements.push(
        <hr
          key={i}
          style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '14px 0' }}
        />,
      )
    }
    // 'empty' → skip
    i++
  }

  return (
    <div data-testid={testId} style={{ lineHeight: 1.6 }}>
      {elements}
    </div>
  )
}
