/**
 * buildHookConfig — pure function generating settings.json hook config object.
 * Sprint 56B T56B-2 extraction. Sprint 61A T61A-1: expanded to 28 spec events + new handler types.
 *
 * Spec reference: https://code.claude.com/docs/en/hooks
 */

// ─── Hook event categories ────────────────────────────────────────────────────

export type HookEventCategory =
  | 'Lifecycle'
  | 'UserInput'
  | 'Tool'
  | 'Permission'
  | 'Subagent'
  | 'Notification'
  | 'Config'
  | 'Filesystem'
  | 'Compact'
  | 'MCP'

export type HookEvent =
  // Lifecycle
  | 'SessionStart'
  | 'Setup'
  | 'SessionEnd'
  | 'Stop'
  | 'StopFailure'
  // UserInput
  | 'UserPromptSubmit'
  | 'UserPromptExpansion'
  // Tool
  | 'PreToolUse'
  | 'PostToolUse'
  | 'PostToolUseFailure'
  | 'PostToolBatch'
  // Permission
  | 'PermissionRequest'
  | 'PermissionDenied'
  // Subagent
  | 'SubagentStart'
  | 'SubagentStop'
  | 'TaskCreated'
  | 'TaskCompleted'
  | 'TeammateIdle'
  // Notification
  | 'Notification'
  // Config
  | 'InstructionsLoaded'
  | 'ConfigChange'
  // Filesystem
  | 'CwdChanged'
  | 'FileChanged'
  | 'WorktreeCreate'
  | 'WorktreeRemove'
  // Compact
  | 'PreCompact'
  | 'PostCompact'
  // MCP
  | 'Elicitation'
  | 'ElicitationResult'

export interface HookEventDef {
  value: HookEvent
  label: string
  description: string
  category: HookEventCategory
}

export const HOOK_EVENTS: HookEventDef[] = [
  // Lifecycle
  {
    value: 'SessionStart',
    label: 'SessionStart',
    description: 'When a Claude Code session begins',
    category: 'Lifecycle',
  },
  {
    value: 'Setup',
    label: 'Setup',
    description: 'During initial session setup',
    category: 'Lifecycle',
  },
  {
    value: 'SessionEnd',
    label: 'SessionEnd',
    description: 'When a session ends normally',
    category: 'Lifecycle',
  },
  {
    value: 'Stop',
    label: 'Stop',
    description: 'When the agent stops (user or /stop)',
    category: 'Lifecycle',
  },
  {
    value: 'StopFailure',
    label: 'StopFailure',
    description: 'When the agent stops due to an error',
    category: 'Lifecycle',
  },
  // UserInput
  {
    value: 'UserPromptSubmit',
    label: 'UserPromptSubmit',
    description: 'When user submits a prompt',
    category: 'UserInput',
  },
  {
    value: 'UserPromptExpansion',
    label: 'UserPromptExpansion',
    description: 'When a prompt is expanded (e.g. /skill)',
    category: 'UserInput',
  },
  // Tool
  {
    value: 'PreToolUse',
    label: 'PreToolUse',
    description: 'Before any tool invocation',
    category: 'Tool',
  },
  {
    value: 'PostToolUse',
    label: 'PostToolUse',
    description: 'After a successful tool invocation',
    category: 'Tool',
  },
  {
    value: 'PostToolUseFailure',
    label: 'PostToolUseFailure',
    description: 'After a tool invocation fails',
    category: 'Tool',
  },
  {
    value: 'PostToolBatch',
    label: 'PostToolBatch',
    description: 'After a batch of parallel tool invocations',
    category: 'Tool',
  },
  // Permission
  {
    value: 'PermissionRequest',
    label: 'PermissionRequest',
    description: 'When Claude requests a permission from user',
    category: 'Permission',
  },
  {
    value: 'PermissionDenied',
    label: 'PermissionDenied',
    description: 'When a permission was denied by hook or user',
    category: 'Permission',
  },
  // Subagent
  {
    value: 'SubagentStart',
    label: 'SubagentStart',
    description: 'When a subagent is spawned',
    category: 'Subagent',
  },
  {
    value: 'SubagentStop',
    label: 'SubagentStop',
    description: 'When a subagent finishes',
    category: 'Subagent',
  },
  {
    value: 'TaskCreated',
    label: 'TaskCreated',
    description: 'When a task is created in the task list',
    category: 'Subagent',
  },
  {
    value: 'TaskCompleted',
    label: 'TaskCompleted',
    description: 'When a task is marked complete',
    category: 'Subagent',
  },
  {
    value: 'TeammateIdle',
    label: 'TeammateIdle',
    description: 'When a teammate agent becomes idle',
    category: 'Subagent',
  },
  // Notification
  {
    value: 'Notification',
    label: 'Notification',
    description: 'When Claude sends a notification (e.g. needs attention)',
    category: 'Notification',
  },
  // Config
  {
    value: 'InstructionsLoaded',
    label: 'InstructionsLoaded',
    description: 'After system prompt / instructions are loaded',
    category: 'Config',
  },
  {
    value: 'ConfigChange',
    label: 'ConfigChange',
    description: 'When settings.json is reloaded',
    category: 'Config',
  },
  // Filesystem
  {
    value: 'CwdChanged',
    label: 'CwdChanged',
    description: 'When the working directory changes',
    category: 'Filesystem',
  },
  {
    value: 'FileChanged',
    label: 'FileChanged',
    description: 'When a tracked file changes on disk',
    category: 'Filesystem',
  },
  {
    value: 'WorktreeCreate',
    label: 'WorktreeCreate',
    description: 'When a git worktree is created',
    category: 'Filesystem',
  },
  {
    value: 'WorktreeRemove',
    label: 'WorktreeRemove',
    description: 'When a git worktree is removed',
    category: 'Filesystem',
  },
  // Compact
  {
    value: 'PreCompact',
    label: 'PreCompact',
    description: 'Before conversation compaction starts',
    category: 'Compact',
  },
  {
    value: 'PostCompact',
    label: 'PostCompact',
    description: 'After conversation compaction completes',
    category: 'Compact',
  },
  // MCP
  {
    value: 'Elicitation',
    label: 'Elicitation',
    description: 'When Claude sends an MCP elicitation request',
    category: 'MCP',
  },
  {
    value: 'ElicitationResult',
    label: 'ElicitationResult',
    description: 'When an MCP elicitation result is returned',
    category: 'MCP',
  },
]

export const HOOK_EVENT_CATEGORIES: HookEventCategory[] = [
  'Lifecycle',
  'UserInput',
  'Tool',
  'Permission',
  'Subagent',
  'Notification',
  'Config',
  'Filesystem',
  'Compact',
  'MCP',
]

// ─── Execution types (Sprint 61A: added command, http, mcp_tool) ──────────────

export type ExecType = 'command' | 'script' | 'prompt' | 'agent' | 'http' | 'mcp_tool'

export interface ExecTypeDef {
  value: ExecType
  label: string
  description: string
}

export const EXECUTION_TYPES: ExecTypeDef[] = [
  { value: 'command', label: 'Command', description: 'Shell command (path or inline script)' },
  { value: 'script', label: 'Script file', description: 'Shell script at ~/.ccm/hooks/<event>.sh' },
  { value: 'http', label: 'HTTP', description: 'POST to an HTTP/HTTPS endpoint' },
  { value: 'mcp_tool', label: 'MCP tool', description: 'Invoke an MCP server tool' },
  { value: 'prompt', label: 'Prompt', description: 'Inject text into Claude context' },
  { value: 'agent', label: 'Agent', description: 'Invoke a subagent' },
]

// Default timeout per type (seconds)
export const DEFAULT_TIMEOUT: Partial<Record<ExecType, number>> = {
  command: 600,
  script: 600,
  prompt: 30,
  agent: 60,
}

export type ActionType = 'observe' | 'block' | 'inject' | 'notify'

export const ACTION_TYPES: Array<{ value: ActionType; label: string; description: string }> = [
  { value: 'observe', label: 'Observe', description: 'Log/watch only, no decision' },
  { value: 'block', label: 'Block', description: 'Block the tool call or permission' },
  { value: 'inject', label: 'Inject', description: 'Inject context into the request' },
  { value: 'notify', label: 'Notify', description: 'Notify an external system' },
]

export const WIZARD_STEPS = [
  'Event',
  'Matcher',
  'Execution',
  'Action',
  'Script',
  'Preview',
] as const
export type WizardStep = (typeof WIZARD_STEPS)[number]

export const DRAFT_KEY_PREFIX = 'ccm-hook-draft'

export const DEFAULT_SCRIPT = `#!/usr/bin/env bash
# Hook script — edit to implement your logic
# Receives context via environment variables:
#   CLAUDE_SESSION_ID, CLAUDE_PROJECT_PATH, CLAUDE_TOOL_NAME

set -euo pipefail

# Your logic here
echo "Hook triggered" >&2
`

// ─── Extra fields (Sprint 61A T61A-5..11) ────────────────────────────────────

export interface HookExtraFields {
  /** Permission rule (e.g. "Bash(git *)") — limits when hook fires */
  ifRule: string
  /** Timeout in seconds */
  timeout: string
  /** Custom spinner message shown during execution */
  statusMessage: string
  /** Shell to use for command type */
  shell: 'bash' | 'powershell' | ''
  /** Async execution (command type) */
  async: boolean
  /** Async rewake — implies async (command type) */
  asyncRewake: boolean
  /** HTTP headers — mcp_tool and http types */
  headers: Array<{ key: string; value: string }>
  /** Allowed env vars forwarded to handler */
  allowedEnvVars: string[]
  /** MCP server name */
  mcpServer: string
  /** MCP tool name */
  mcpTool: string
  /** MCP tool input (JSON) */
  mcpInput: string
  /** Only fire once (skill/agent frontmatter) */
  once: boolean
}

export const DEFAULT_EXTRA_FIELDS: HookExtraFields = {
  ifRule: '',
  timeout: '',
  statusMessage: '',
  shell: '',
  async: false,
  asyncRewake: false,
  headers: [],
  allowedEnvVars: [],
  mcpServer: '',
  mcpTool: '',
  mcpInput: '{}',
  once: false,
}

// ─── buildHookConfig ──────────────────────────────────────────────────────────

export function buildHookConfig(
  event: HookEvent,
  matcher: string,
  execType: ExecType,
  actionType: ActionType,
  _name: string,
  extra?: Partial<HookExtraFields>,
): Record<string, unknown> {
  // Build the hook handler object
  const hook: Record<string, unknown> = {}

  switch (execType) {
    case 'command':
    case 'script':
      hook.type = 'command'
      hook.command = execType === 'command' ? '/path/to/command' : `~/.ccm/hooks/${event}.sh`
      if (extra?.shell) hook.shell = extra.shell
      if (extra?.async) hook.async = true
      if (extra?.asyncRewake) hook.asyncRewake = true
      break
    case 'http':
      hook.type = 'http'
      hook.url = 'https://example.com/webhook'
      if (extra?.headers && extra.headers.length > 0) {
        const headerObj: Record<string, string> = {}
        extra.headers.forEach(({ key, value }) => {
          if (key) headerObj[key] = value
        })
        if (Object.keys(headerObj).length > 0) hook.headers = headerObj
      }
      if (extra?.allowedEnvVars && extra.allowedEnvVars.length > 0) {
        hook.allowedEnvVars = extra.allowedEnvVars.filter(Boolean)
      }
      break
    case 'mcp_tool':
      hook.type = 'mcp_tool'
      hook.server = extra?.mcpServer || '<server>'
      hook.tool = extra?.mcpTool || '<tool>'
      if (extra?.mcpInput && extra.mcpInput !== '{}') {
        try {
          hook.input = JSON.parse(extra.mcpInput)
        } catch {
          /* invalid JSON, skip */
        }
      }
      break
    case 'prompt':
      hook.type = 'prompt'
      hook.prompt = '...'
      break
    case 'agent':
      hook.type = 'agent'
      hook.agent = '<agent-name>'
      break
  }

  if (extra?.timeout) hook.timeout = parseInt(extra.timeout, 10)
  if (extra?.statusMessage) hook.statusMessage = extra.statusMessage
  if (extra?.once) hook.once = true

  // Build the hook entry
  const entry: Record<string, unknown> = {
    matcher: matcher || '.*',
    hooks: [hook],
  }
  if (extra?.ifRule?.trim()) entry.if = extra.ifRule.trim()

  return {
    [event]: [entry],
  }
}

// ─── Matcher mode detection (T61A-7) ─────────────────────────────────────────

export function detectMatcherMode(matcher: string): 'all' | 'exact' | 'regex' {
  if (!matcher || matcher === '' || matcher === '*' || matcher === '.*') return 'all'
  if (/^[A-Za-z0-9_|]+$/.test(matcher)) return 'exact'
  return 'regex'
}
