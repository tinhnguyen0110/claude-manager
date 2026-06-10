/**
 * statusline-presets.ts — preset command list for status line (Sprint 64 T64-4).
 * Each preset has a machine-safe name (for data-testid), a display label,
 * the shell command, and a description shown to users.
 */

export interface StatusLinePreset {
  /** machine-safe name for data-testid="statusline-preset-{name}" */
  name: string
  label: string
  command: string
  description: string
}

export const STATUSLINE_PRESETS: StatusLinePreset[] = [
  {
    name: 'recommended',
    label: 'ccstatusline (recommended)',
    command: 'npx -y ccstatusline@latest',
    description: 'Full-featured status line with model, tokens, cost and branch info.',
  },
  {
    name: 'git-branch',
    label: 'Git branch',
    command: 'echo "$(git branch --show-current 2>/dev/null || echo -)"',
    description: 'Shows the current git branch name.',
  },
  {
    name: 'time-branch',
    label: 'Time + branch',
    command: 'echo "$(git branch --show-current 2>/dev/null) · $(date +%H:%M)"',
    description: 'Branch name and current local time.',
  },
  {
    name: 'model-context',
    label: 'Model + context %',
    command: `jq -r '"[\\(.model.display_name // "claude")] \\(.context_window.used_percentage // 0)% ctx"'`,
    description: 'Current model name and context window usage percent (requires jq).',
  },
  {
    name: 'cost-session',
    label: 'Session cost',
    command: `jq -r '"💰 $\\(.cost // 0 | . * 1000 | floor / 1000)"'`,
    description: 'Running session cost formatted to 3 decimal places (requires jq).',
  },
  {
    name: 'minimal',
    label: 'Minimal (branch only)',
    command: 'git branch --show-current 2>/dev/null',
    description: 'Minimal: just the branch name, no decorations.',
  },
]

/** Mock stdin JSON passed to status line commands — matches Claude Code spec */
export const MOCK_STDIN_JSON = {
  model: {
    id: 'claude-sonnet-4-6-20251022',
    display_name: 'claude-sonnet-4-6',
  },
  cwd: '/home/user/projects/my-app',
  workspace: {
    current_dir: '/home/user/projects/my-app',
    project_dir: '/home/user/projects/my-app',
  },
  context_window: {
    used_percentage: 23,
  },
  cost: 0.042,
  session_id: 'abc1234-example-5678',
}

/** Stdin fields description for inline help */
export const STDIN_FIELDS: Array<{
  field: string
  type: string
  example: string
  description: string
}> = [
  {
    field: 'model.id',
    type: 'string',
    example: '"claude-sonnet-4-6-20251022"',
    description: 'Full model identifier',
  },
  {
    field: 'model.display_name',
    type: 'string',
    example: '"claude-sonnet-4-6"',
    description: 'Short display name',
  },
  {
    field: 'cwd',
    type: 'string',
    example: '"/home/user/project"',
    description: 'Current working directory',
  },
  {
    field: 'workspace.project_dir',
    type: 'string',
    example: '"/home/user/project"',
    description: 'Project root directory',
  },
  {
    field: 'context_window.used_percentage',
    type: 'number',
    example: '23',
    description: 'Context window usage 0–100',
  },
  { field: 'cost', type: 'number', example: '0.042', description: 'Session cost in USD so far' },
  {
    field: 'session_id',
    type: 'string',
    example: '"abc1234..."',
    description: 'Unique session identifier',
  },
]
