/**
 * McpToolEditor — Sprint 61A T61A-3.
 * Inline editor for mcp_tool handler type: server, tool name, input JSON.
 */
import type { HookExtraFields } from './buildHookConfig'

export interface McpToolEditorProps {
  extra: HookExtraFields
  onChange: (partial: Partial<HookExtraFields>) => void
}

export function McpToolEditor({ extra, onChange }: McpToolEditorProps) {
  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '7px 10px',
    fontSize: '12.5px',
    fontFamily: 'var(--font-mono)',
    background: 'var(--bg-1)',
    border: '1px solid var(--border-strong)',
    borderRadius: 'var(--r-2)',
    color: 'var(--ink-0)',
    boxSizing: 'border-box',
  }

  return (
    <div
      data-testid="mcp-tool-editor"
      style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <label
          htmlFor="mcp-server-name"
          style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}
        >
          MCP server name <span style={{ color: 'var(--err)' }}>*</span>
        </label>
        <input
          id="mcp-server-name"
          data-testid="mcp-server-input"
          type="text"
          value={extra.mcpServer}
          onChange={(e) => onChange({ mcpServer: e.target.value })}
          placeholder="my-mcp-server"
          style={inputStyle}
        />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <label
          htmlFor="mcp-tool-name"
          style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}
        >
          Tool name <span style={{ color: 'var(--err)' }}>*</span>
        </label>
        <input
          id="mcp-tool-name"
          data-testid="mcp-tool-name-input"
          type="text"
          value={extra.mcpTool}
          onChange={(e) => onChange({ mcpTool: e.target.value })}
          placeholder="my_tool"
          style={inputStyle}
        />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <label
          htmlFor="mcp-tool-input"
          style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}
        >
          Input <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(JSON object)</span>
        </label>
        <textarea
          id="mcp-tool-input"
          data-testid="mcp-tool-input"
          value={extra.mcpInput}
          onChange={(e) => onChange({ mcpInput: e.target.value })}
          rows={4}
          placeholder="{}"
          style={{
            ...inputStyle,
            resize: 'vertical',
            fontSize: '12px',
          }}
        />
        <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
          Static JSON sent as tool input. Leave <code>{'{}'}</code> to send no input.
        </span>
      </div>
    </div>
  )
}
