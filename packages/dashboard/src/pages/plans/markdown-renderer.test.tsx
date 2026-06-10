/**
 * markdown-renderer tests — Sprint 77 T77-FE-7.
 * Tests: tables, links, blockquotes, strikethrough, ordered lists, nested lists, XSS.
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { MarkdownRenderer } from './markdown-renderer'

function Wrapper({ children }: { children: React.ReactNode }) {
  return <MemoryRouter>{children}</MemoryRouter>
}

// ─── Tables ───────────────────────────────────────────────────────────────────

describe('MarkdownRenderer — tables (priority feature)', () => {
  const tableContent = `| Task | Owner | Status |
|------|-------|--------|
| T1   | FE    | Done   |
| T2   | BE    | Pending |`

  it('renders plan-table testid (CEO spec)', () => {
    render(<MarkdownRenderer content={tableContent} />, { wrapper: Wrapper })
    expect(screen.getByTestId('plan-table')).toBeInTheDocument()
  })

  it('renders md-table wrapper testid', () => {
    render(<MarkdownRenderer content={tableContent} />, { wrapper: Wrapper })
    expect(screen.getByTestId('md-table')).toBeInTheDocument()
  })

  it('renders 3 table headers', () => {
    const { container } = render(<MarkdownRenderer content={tableContent} />, { wrapper: Wrapper })
    const ths = container.querySelectorAll('th')
    expect(ths.length).toBe(3)
    expect(ths[0]!.textContent).toContain('Task')
    expect(ths[1]!.textContent).toContain('Owner')
    expect(ths[2]!.textContent).toContain('Status')
  })

  it('renders 2 data rows × 3 cols = 6 tds', () => {
    const { container } = render(<MarkdownRenderer content={tableContent} />, { wrapper: Wrapper })
    const tds = container.querySelectorAll('td')
    expect(tds.length).toBe(6)
    expect(tds[0]!.textContent).toContain('T1')
  })

  it('column alignment: :---: results in text-align center on th + td', () => {
    const alignTable = `| Left | Center | Right |
|:-----|:------:|------:|
| a    | b      | c     |`
    const { container } = render(<MarkdownRenderer content={alignTable} />, { wrapper: Wrapper })
    const ths = container.querySelectorAll('th')
    expect((ths[0] as HTMLElement).style.textAlign).toBe('left')
    expect((ths[1] as HTMLElement).style.textAlign).toBe('center')
    expect((ths[2] as HTMLElement).style.textAlign).toBe('right')
  })

  it('ragged row padded to header width', () => {
    const raggedTable = `| A | B | C |
|---|---|---|
| x | y |` // only 2 cells, missing 3rd
    const { container } = render(<MarkdownRenderer content={raggedTable} />, { wrapper: Wrapper })
    const tds = container.querySelectorAll('td')
    expect(tds.length).toBe(3) // padded to 3
  })

  it('empty table (header only) renders "(no data)" placeholder', () => {
    const emptyTable = `| Col A | Col B |
|-------|-------|`
    render(<MarkdownRenderer content={emptyTable} />, { wrapper: Wrapper })
    expect(screen.getByText('(no data)')).toBeInTheDocument()
  })

  it('table cells go through renderInline (bold works)', () => {
    const boldTable = `| Name | Value |
|------|-------|
| **key** | val |`
    const { container } = render(<MarkdownRenderer content={boldTable} />, { wrapper: Wrapper })
    expect(container.querySelector('strong')).toBeInTheDocument()
  })

  it('🔐 XSS: <script> in table cell renders as plain text, no script element', () => {
    const xssTable = `| Code |
|------|
| <script>alert(1)</script> |`
    const { container } = render(<MarkdownRenderer content={xssTable} />, { wrapper: Wrapper })
    expect(container.querySelector('script')).not.toBeInTheDocument()
    expect(container.textContent).toContain('<script>')
  })
})

// ─── Links ────────────────────────────────────────────────────────────────────

describe('MarkdownRenderer — links', () => {
  it('renders https link as <a>', () => {
    const { container } = render(<MarkdownRenderer content="[Click](https://example.com)" />, {
      wrapper: Wrapper,
    })
    const a = container.querySelector('a')
    expect(a).toBeInTheDocument()
    expect(a!.href).toContain('example.com')
    expect(a!.target).toBe('_blank')
    expect(a!.rel).toBe('noopener noreferrer')
    expect(a!.textContent).toBe('Click')
  })

  it('renders mailto link', () => {
    const { container } = render(<MarkdownRenderer content="[email](mailto:test@test.com)" />, {
      wrapper: Wrapper,
    })
    const a = container.querySelector('a')
    expect(a).toBeInTheDocument()
    expect(a!.href).toContain('mailto:')
  })

  it('🔐 XSS: javascript: URL renders link text as plain text, no <a>', () => {
    const { container } = render(<MarkdownRenderer content="[click](javascript:alert(1))" />, {
      wrapper: Wrapper,
    })
    expect(container.querySelector('a')).not.toBeInTheDocument()
    expect(container.textContent).toContain('click')
  })

  it('🔐 XSS: data: URL renders link text as plain text', () => {
    const { container } = render(
      <MarkdownRenderer content="[x](data:text/html,<script>alert(1)</script>)" />,
      { wrapper: Wrapper },
    )
    expect(container.querySelector('a')).not.toBeInTheDocument()
  })
})

// ─── Blockquotes ──────────────────────────────────────────────────────────────

describe('MarkdownRenderer — blockquotes', () => {
  it('renders blockquote for > prefixed line', () => {
    render(<MarkdownRenderer content="> This is a quote" />, { wrapper: Wrapper })
    expect(screen.getByTestId('md-blockquote')).toBeInTheDocument()
  })

  it('blockquote text content preserved', () => {
    const { container } = render(<MarkdownRenderer content="> Hello world" />, { wrapper: Wrapper })
    expect(container.querySelector('blockquote')!.textContent).toContain('Hello world')
  })

  it('blockquote goes through renderInline (bold works inside)', () => {
    const { container } = render(<MarkdownRenderer content="> **bold** text" />, {
      wrapper: Wrapper,
    })
    expect(container.querySelector('blockquote strong')).toBeInTheDocument()
  })
})

// ─── Strikethrough ────────────────────────────────────────────────────────────

describe('MarkdownRenderer — strikethrough', () => {
  it('renders ~~text~~ as <del>', () => {
    const { container } = render(<MarkdownRenderer content="~~old task~~" />, { wrapper: Wrapper })
    expect(container.querySelector('del')).toBeInTheDocument()
    expect(container.querySelector('del')!.textContent).toBe('old task')
  })
})

// ─── Ordered lists ────────────────────────────────────────────────────────────

describe('MarkdownRenderer — ordered lists', () => {
  it('renders numbered list as <ol>', () => {
    const { container } = render(<MarkdownRenderer content={'1. First\n2. Second\n3. Third'} />, {
      wrapper: Wrapper,
    })
    expect(container.querySelector('ol')).toBeInTheDocument()
    const items = container.querySelectorAll('ol li')
    expect(items.length).toBe(3)
  })

  it('ordered list does NOT render as <ul>', () => {
    const { container } = render(<MarkdownRenderer content={'1. Item one\n2. Item two'} />, {
      wrapper: Wrapper,
    })
    // Should be ol not ul
    expect(container.querySelector('ol')).toBeInTheDocument()
  })
})

// ─── Nested lists ─────────────────────────────────────────────────────────────

describe('MarkdownRenderer — nested lists', () => {
  it('renders nested subitem', () => {
    const content = `- Parent
  - Child
- Another`
    const { container } = render(<MarkdownRenderer content={content} />, { wrapper: Wrapper })
    const uls = container.querySelectorAll('ul')
    expect(uls.length).toBeGreaterThanOrEqual(2) // outer + inner
  })
})

// ─── XSS hard gate ───────────────────────────────────────────────────────────

describe('MarkdownRenderer — XSS hard gate (T77-FE-7 extension)', () => {
  it('🔐 script tag in table cell does NOT execute and is not a <script> element', () => {
    const xssTable = `| Code |
|------|
| <script>alert(1)</script> |`
    const { container } = render(<MarkdownRenderer content={xssTable} />, { wrapper: Wrapper })
    expect(container.querySelector('script')).not.toBeInTheDocument()
    // Content appears as text
    expect(container.textContent).toContain('<script>')
  })

  it('🔐 javascript: in blockquote text renders safely', () => {
    const { container } = render(<MarkdownRenderer content="> [bad](javascript:evil())" />, {
      wrapper: Wrapper,
    })
    // Should render blockquote but no clickable js link
    expect(container.querySelector('a')).not.toBeInTheDocument()
    expect(container.querySelector('blockquote')).toBeInTheDocument()
  })
})
