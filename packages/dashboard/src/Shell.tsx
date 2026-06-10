import { NavLink } from 'react-router-dom'
import { lazy, Suspense, type ReactNode } from 'react'
import { usePaletteShortcut } from './hooks/usePaletteShortcut'
import { useShellStatus } from './lib/useShellStatus'

// Lazy-load the palette to keep initial bundle small
const CommandPalette = lazy(() =>
  import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette })),
)

// ─── Icon ────────────────────────────────────────────────────────────
interface IconProps {
  name: IconName
  size?: number
  className?: string
}

type IconName =
  | 'dashboard'
  | 'activity'
  | 'timeline'
  | 'board'
  | 'plan'
  | 'hook'
  | 'agent'
  | 'skill'
  | 'mcp'
  | 'settings'
  | 'chart'
  | 'server'
  | 'play'
  | 'pause'
  | 'plus'
  | 'search'
  | 'chev'
  | 'chevd'
  | 'dot'
  | 'refresh'
  | 'filter'
  | 'download'
  | 'edit'
  | 'trash'
  | 'copy'
  | 'bolt'
  | 'db'
  | 'folder'
  | 'terminal'
  | 'branch'
  | 'warn'
  | 'check'
  | 'x'
  | 'ext'
  | 'eye'
  | 'pin'
  | 'tag'
  | 'book'
  | 'globe'
  | 'shield'
  | 'spark'
  | 'clock'
  | 'git'
  | 'puzzle'
  | 'statusline'
  | 'bookmark'

export function Icon({ name, size = 14, className = '' }: IconProps) {
  const paths: Partial<Record<IconName, ReactNode>> = {
    dashboard: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="4" rx="1.5" />
        <rect x="14" y="11" width="7" height="10" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
      </>
    ),
    activity: <path d="M3 12h4l2-7 4 14 2-7h6" />,
    timeline: (
      <>
        <path d="M3 6h18" />
        <path d="M3 12h12" />
        <path d="M3 18h18" />
        <circle cx="6" cy="6" r="1.5" fill="currentColor" />
        <circle cx="13" cy="12" r="1.5" fill="currentColor" />
        <circle cx="17" cy="18" r="1.5" fill="currentColor" />
      </>
    ),
    board: (
      <>
        <rect x="3" y="4" width="5" height="16" rx="1" />
        <rect x="9.5" y="4" width="5" height="11" rx="1" />
        <rect x="16" y="4" width="5" height="14" rx="1" />
      </>
    ),
    plan: (
      <>
        <path d="M5 3h10l4 4v14H5z" />
        <path d="M15 3v4h4" />
        <path d="M9 12h7M9 16h7M9 8h3" />
      </>
    ),
    hook: (
      <>
        <path d="M12 3v8" />
        <path d="M12 11a4 4 0 1 1-4 4" />
        <circle cx="12" cy="3" r="1.5" fill="currentColor" />
      </>
    ),
    agent: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M5 21c0-3.5 3-6 7-6s7 2.5 7 6" />
      </>
    ),
    skill: (
      <>
        <path d="M12 3l2.5 5 5.5.8-4 3.9.9 5.5L12 15.7 7.1 18.2 8 12.7 4 8.8l5.5-.8z" />
      </>
    ),
    mcp: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3 9h18" />
        <circle cx="6" cy="7" r=".5" fill="currentColor" />
        <circle cx="8" cy="7" r=".5" fill="currentColor" />
      </>
    ),
    settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 9 4.7a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
      </>
    ),
    chart: (
      <>
        <path d="M3 3v18h18" />
        <path d="M7 14l4-4 3 3 5-7" />
      </>
    ),
    server: (
      <>
        <rect x="3" y="4" width="18" height="7" rx="1.5" />
        <rect x="3" y="13" width="18" height="7" rx="1.5" />
        <circle cx="7" cy="7.5" r=".8" fill="currentColor" />
        <circle cx="7" cy="16.5" r=".8" fill="currentColor" />
      </>
    ),
    play: <path d="M7 4l13 8-13 8z" fill="currentColor" />,
    pause: (
      <>
        <rect x="6" y="4" width="4" height="16" />
        <rect x="14" y="4" width="4" height="16" />
      </>
    ),
    plus: (
      <>
        <path d="M12 5v14M5 12h14" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="M21 21l-4-4" />
      </>
    ),
    chev: <path d="M9 6l6 6-6 6" />,
    chevd: <path d="M6 9l6 6 6-6" />,
    dot: <circle cx="12" cy="12" r="3" fill="currentColor" />,
    refresh: (
      <>
        <path d="M4 12a8 8 0 0 1 14-5.3L20 9" />
        <path d="M20 4v5h-5" />
        <path d="M20 12a8 8 0 0 1-14 5.3L4 15" />
        <path d="M4 20v-5h5" />
      </>
    ),
    filter: <path d="M3 5h18l-7 9v6l-4-2v-4z" />,
    download: (
      <>
        <path d="M12 4v12" />
        <path d="M7 11l5 5 5-5" />
        <path d="M5 20h14" />
      </>
    ),
    edit: (
      <>
        <path d="M14 4l6 6L10 20H4v-6z" />
      </>
    ),
    trash: (
      <>
        <path d="M4 7h16" />
        <path d="M9 7V4h6v3" />
        <path d="M6 7l1 13h10l1-13" />
      </>
    ),
    copy: (
      <>
        <rect x="8" y="8" width="12" height="12" rx="1.5" />
        <path d="M16 8V4H4v12h4" />
      </>
    ),
    bolt: <path d="M13 3L4 14h6l-1 7 9-11h-6z" />,
    db: (
      <>
        <ellipse cx="12" cy="5" rx="8" ry="3" />
        <path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5" />
        <path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
      </>
    ),
    folder: <path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
    terminal: (
      <>
        <rect x="3" y="4" width="18" height="16" rx="1.5" />
        <path d="M7 9l3 3-3 3M13 15h4" />
      </>
    ),
    branch: (
      <>
        <circle cx="6" cy="5" r="2" />
        <circle cx="18" cy="5" r="2" />
        <circle cx="6" cy="19" r="2" />
        <path d="M6 7v10" />
        <path d="M18 7v3a4 4 0 0 1-4 4H6" />
      </>
    ),
    warn: (
      <>
        <path d="M12 3l10 18H2z" />
        <path d="M12 10v5M12 18v.5" />
      </>
    ),
    check: <path d="M5 12l5 5L20 7" />,
    x: <path d="M6 6l12 12M18 6L6 18" />,
    ext: (
      <>
        <path d="M14 4h6v6" />
        <path d="M20 4l-9 9" />
        <path d="M19 13v6H5V5h6" />
      </>
    ),
    eye: (
      <>
        <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    pin: (
      <>
        <path d="M12 2v6l3 3v3H9v-3l3-3V2z" />
        <path d="M12 14v8" />
      </>
    ),
    tag: (
      <>
        <path d="M3 12V4h8l10 10-8 8z" />
        <circle cx="7.5" cy="7.5" r="1.5" />
      </>
    ),
    book: (
      <>
        <path d="M4 5a2 2 0 0 1 2-2h13v18H6a2 2 0 0 1-2-2z" />
        <path d="M4 17a2 2 0 0 1 2-2h13" />
      </>
    ),
    globe: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
      </>
    ),
    shield: <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />,
    spark: (
      <>
        <path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    git: (
      <>
        <circle cx="6" cy="5" r="2" />
        <circle cx="18" cy="5" r="2" />
        <circle cx="6" cy="19" r="2" />
        <path d="M6 7v10" />
        <path d="M18 7v3a4 4 0 0 1-4 4H6" />
      </>
    ),
    puzzle: (
      <>
        <path d="M14 4a2 2 0 1 0-4 0v3H7a2 2 0 0 0-2 2v3a2 2 0 1 0 0 4v3a2 2 0 0 0 2 2h3a2 2 0 1 1 4 0h3a2 2 0 0 0 2-2v-3a2 2 0 1 0 0-4V9a2 2 0 0 0-2-2h-3z" />
      </>
    ),
    statusline: (
      <>
        <rect x="3" y="14" width="18" height="5" rx="1" />
        <path d="M5 4h14M5 8h10M5 12h14" />
      </>
    ),
    bookmark: <path d="M6 3h12v18l-6-4-6 4z" />,
  }

  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={{ flex: 'none' }}
      aria-hidden="true"
    >
      {paths[name] ?? <circle cx="12" cy="12" r="6" />}
    </svg>
  )
}

// ─── NAV definition ──────────────────────────────────────────────────
interface NavSection {
  section: string
  id?: undefined
}

interface NavItem {
  id: string
  label: string
  icon: IconName
  path: string
  badge?: string
  live?: boolean
  section?: undefined
}

type NavEntry = NavSection | NavItem

export const NAV: NavEntry[] = [
  { section: 'Workspace' },
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard', path: '/' },
  // Sprint 8 / T_42 F2: badges are wired live in render via useShellStatus.
  // The static badge/live fields here are removed — they used to lie
  // ('3 active sessions' / 'live' even when no session existed).
  { id: 'sessions', label: 'Conversations', icon: 'activity', path: '/sessions' }, // T80-FE-1: renamed from "Sessions"
  { id: 'tasks', label: 'Tasks', icon: 'board', path: '/tasks' },
  { id: 'plans', label: 'Plans', icon: 'plan', path: '/plans' },
  { id: 'conversations', label: 'Conversations', icon: 'board', path: '/conversations' },
  { id: 'analytics', label: 'Analytics', icon: 'chart', path: '/analytics' },
  { section: 'Manager' },
  { id: 'hooks', label: 'Hooks', icon: 'hook', path: '/hooks' },
  { id: 'agents', label: 'Agents', icon: 'agent', path: '/agents' },
  { id: 'skills', label: 'Skills', icon: 'skill', path: '/skills' },
  { id: 'mcp', label: 'MCP Servers', icon: 'mcp', path: '/mcp' },
  { id: 'ccsettings', label: 'Claude Settings', icon: 'settings', path: '/cc-settings' },
  { id: 'providers', label: 'Providers', icon: 'globe', path: '/providers' },
  { id: 'plugins', label: 'Plugins', icon: 'puzzle', path: '/plugins' },
  { id: 'statusline', label: 'Status line', icon: 'statusline', path: '/status-line' },
  { section: 'System' },
  { id: 'ccm', label: 'CCM Config', icon: 'server', path: '/ccm-config' },
]

// ─── Shell ───────────────────────────────────────────────────────────
interface ShellProps {
  children: ReactNode
  statusRight?: ReactNode
  search?: string
}

/**
 * Format a token count for the footer: <1k as raw, otherwise e.g. "148.2k", "1.5M".
 * Sprint 8 / T_42 F2: replaces the hardcoded "148.2k" template constant.
 */
function formatTokenCount(n: number): string {
  if (n < 1_000) return String(n)
  if (n < 1_000_000) return `${(n / 1_000).toFixed(1)}k`
  return `${(n / 1_000_000).toFixed(1)}M`
}

export function Shell({ children, statusRight, search = '' }: ShellProps) {
  const { isOpen, open, close } = usePaletteShortcut()
  const status = useShellStatus()

  return (
    <>
      {/* ⌘K palette — portal-style, above all content */}
      <Suspense fallback={null}>
        <CommandPalette open={isOpen} onClose={close} />
      </Suspense>

      <div
        data-testid="app-shell"
        className="ccm-shell"
        style={{
          display: 'grid',
          gridTemplateColumns: '220px 1fr',
          gridTemplateRows: '40px 1fr 24px',
          gridTemplateAreas: `"title title" "nav main" "stat stat"`,
          height: '100%',
          background: 'var(--bg-1)',
          color: 'var(--ink-0)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-3)',
          overflow: 'hidden',
          fontFamily: 'var(--font-sans)',
          fontSize: '13px',
          lineHeight: '1.45',
          fontFeatureSettings: '"cv11", "ss01", "ss03"',
          WebkitFontSmoothing: 'antialiased',
        }}
      >
        {/* Titlebar */}
        <div
          style={{
            gridArea: 'title',
            display: 'flex',
            alignItems: 'center',
            padding: '0 12px',
            background: 'var(--bg-2)',
            borderBottom: '1px solid var(--border)',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', gap: '6px' }}>
            <span
              style={{
                width: 11,
                height: 11,
                borderRadius: '50%',
                background: 'var(--err)',
                display: 'inline-block',
              }}
            />
            <span
              style={{
                width: 11,
                height: 11,
                borderRadius: '50%',
                background: 'var(--warn)',
                display: 'inline-block',
              }}
            />
            <span
              style={{
                width: 11,
                height: 11,
                borderRadius: '50%',
                background: 'var(--ok)',
                display: 'inline-block',
              }}
            />
          </div>
          <div style={{ color: 'var(--ink-2)', fontSize: '11px', letterSpacing: '.04em' }}>
            <strong style={{ color: 'var(--ink-0)', fontWeight: 600 }}>CCM</strong>
            {' · Claude Code Manager'}
          </div>
          <div style={{ flex: 1 }} />
          <button
            data-testid="titlebar-search"
            onClick={open}
            aria-label="Open command palette (⌘K)"
            style={{
              background: 'var(--bg-1)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              padding: '4px 10px',
              fontSize: '11px',
              color: 'var(--ink-2)',
              fontFamily: 'var(--font-mono)',
              width: '280px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              cursor: 'pointer',
            }}
          >
            <Icon name="search" size={11} />
            <span>{search}</span>
            <span style={{ marginLeft: 'auto', fontSize: '10px', color: 'var(--ink-3)' }}>⌘K</span>
          </button>
        </div>

        {/* Nav */}
        <nav
          aria-label="Application navigation"
          style={{
            gridArea: 'nav',
            background: 'var(--bg-2)',
            borderRight: '1px solid var(--border)',
            padding: '10px 8px',
            display: 'flex',
            flexDirection: 'column',
            gap: '2px',
            overflow: 'auto',
          }}
        >
          {NAV.map((entry, i) => {
            if ('section' in entry && entry.section != null) {
              return (
                <div
                  key={i}
                  style={{
                    fontSize: '10px',
                    textTransform: 'uppercase',
                    letterSpacing: '.08em',
                    color: 'var(--ink-3)',
                    padding: '10px 10px 4px',
                  }}
                >
                  {entry.section}
                </div>
              )
            }

            const item = entry as NavItem
            return (
              <NavLink
                key={item.id}
                to={item.path}
                end={item.path === '/'}
                data-testid={`nav-item-${item.id}`}
                style={({ isActive }) => ({
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '6px 10px',
                  borderRadius: 'var(--r-2)',
                  color: isActive ? 'var(--ink-0)' : 'var(--ink-1)',
                  fontSize: '12.5px',
                  cursor: 'pointer',
                  position: 'relative',
                  background: isActive ? 'var(--bg-3)' : 'transparent',
                  textDecoration: 'none',
                })}
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span
                        style={{
                          position: 'absolute',
                          left: '-8px',
                          top: '6px',
                          bottom: '6px',
                          width: '2px',
                          background: 'var(--accent)',
                          borderRadius: '2px',
                        }}
                      />
                    )}
                    <Icon name={item.icon} size={14} className="nav-icon" />
                    <span>{item.label}</span>
                    {/* Sprint 8 / T_42 F2: live badges instead of static.
                        Sessions = pulse dot when active count > 0; otherwise nothing. */}
                    {item.id === 'sessions' && status.activeSessions > 0 ? (
                      <span
                        data-testid={`nav-live-${item.id}`}
                        title={`${status.activeSessions} active`}
                        style={{
                          marginLeft: 'auto',
                          fontSize: '10px',
                          padding: '1px 6px',
                          borderRadius: '999px',
                          background: 'var(--ok-soft)',
                          color: 'var(--ok)',
                          border: '1px solid #2a4a2c',
                          fontFamily: 'var(--font-mono)',
                        }}
                      >
                        {status.activeSessions}
                      </span>
                    ) : item.badge != null ? (
                      <span
                        style={{
                          marginLeft: 'auto',
                          fontSize: '10px',
                          padding: '1px 6px',
                          borderRadius: '999px',
                          background: 'var(--bg-4)',
                          color: 'var(--ink-2)',
                          fontFamily: 'var(--font-mono)',
                        }}
                      >
                        {item.badge}
                      </span>
                    ) : null}
                  </>
                )}
              </NavLink>
            )
          })}
        </nav>

        {/* Main content */}
        <main
          id="main-content"
          aria-label="Main content"
          style={{
            gridArea: 'main',
            overflow: 'auto',
            background: 'var(--bg-1)',
          }}
        >
          {children}
        </main>

        {/* Status bar */}
        <footer
          data-testid="statusbar"
          style={{
            gridArea: 'stat',
            display: 'flex',
            alignItems: 'center',
            fontFamily: 'var(--font-mono)',
            fontSize: '10.5px',
            background: 'var(--bg-2)',
            borderTop: '1px solid var(--border)',
            padding: '0 10px',
            color: 'var(--ink-3)',
            gap: '14px',
          }}
        >
          {/* Sprint 8 / T_42 F2: footer wired to live useShellStatus.
              Past template constants (`:7421`, `1.2 MB`, `3 active`,
              `148.2k`) removed. Offline state surfaced explicitly. */}
          <span
            data-testid="footer-server"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              color: status.isOffline ? 'var(--err)' : 'var(--ok)',
            }}
          >
            <span
              style={{
                display: 'inline-block',
                width: '6px',
                height: '6px',
                borderRadius: '50%',
                background: status.isOffline ? 'var(--err)' : 'var(--ok)',
                marginRight: '6px',
                animation: status.isOffline ? 'none' : 'ccm-pulse 1.6s infinite',
              }}
            />
            server{' '}
            <strong style={{ color: 'var(--ink-1)', fontWeight: 500 }}>
              {status.isOffline ? 'offline' : status.port != null ? `:${status.port}` : '…'}
            </strong>
          </span>
          <span style={{ flex: 1 }} />
          {statusRight ?? (
            <>
              <span data-testid="footer-active-sessions">
                {status.activeSessions} active{' '}
                {status.activeSessions === 1 ? 'session' : 'sessions'}
              </span>
              <span data-testid="footer-tokens-today">
                tokens today{' '}
                <strong style={{ color: 'var(--ink-1)', fontWeight: 500 }}>
                  {formatTokenCount(status.tokensToday)}
                </strong>
              </span>
              {status.version != null && (
                <span data-testid="footer-version">v{status.version}</span>
              )}
            </>
          )}
        </footer>
      </div>
    </>
  )
}
