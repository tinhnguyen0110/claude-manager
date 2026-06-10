/**
 * mcp-format.tsx — helpers for McpServerManager (Sprint 59 T59-2 extraction).
 */
import type { McpServerEntry, McpServerType } from '../../api/client'

export const RESERVED_SERVERS = new Set(['ccm'])

/**
 * Generate JSON preview for settings.json mcpServers format.
 * Key delta vs agents/skills: JSON (not YAML), type-conditional fields.
 */
export function generateJsonPreview(data: Partial<McpServerEntry>): string {
  const obj: Record<string, unknown> = { type: data.type ?? 'stdio' }
  if (data.type === 'stdio' || !data.type) {
    if (data.command) obj.command = data.command
    if (data.args && data.args.length > 0) obj.args = data.args
    if (data.env && Object.keys(data.env).length > 0) obj.env = data.env
  } else {
    if (data.url) obj.url = data.url
  }
  return JSON.stringify(obj, null, 2)
}

/**
 * Validate the env JSON field.
 * Returns error string if invalid JSON, null if ok.
 * Only blocks on parse errors — warnings don't block save.
 */
export function validateEnvJson(envRaw: string): string | null {
  if (!envRaw.trim() || envRaw.trim() === '{}') return null
  try {
    const parsed = JSON.parse(envRaw)
    if (typeof parsed !== 'object' || Array.isArray(parsed)) {
      return 'env must be a JSON object {key: value}'
    }
    return null
  } catch {
    return 'env is not valid JSON'
  }
}

/** TypeBadge for MCP server type */
export function TypeBadge({ type }: { type: McpServerType }): React.ReactElement {
  const colors: Record<McpServerType, { bg: string; border: string; text: string }> = {
    stdio: { bg: 'var(--bg-3)', border: 'var(--border)', text: 'var(--ink-2)' },
    http: { bg: '#1a2a1a', border: '#2a4a2c', text: 'var(--ok)' },
    sse: { bg: '#1a1a2a', border: '#2a2a4a', text: 'var(--info, var(--ink-2))' },
  }
  const c = colors[type]
  return (
    <span
      style={{
        padding: '1px 7px',
        fontSize: '10.5px',
        fontFamily: 'var(--font-mono)',
        background: c.bg,
        border: `1px solid ${c.border}`,
        borderRadius: '999px',
        color: c.text,
      }}
    >
      {type}
    </span>
  )
}
