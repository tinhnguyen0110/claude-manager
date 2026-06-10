/**
 * flag-config.ts — Feature flag definitions for SettingsFeatureFlags (Sprint 62 T62-1).
 * Extracted from SettingsFeatureFlags.tsx (was inline SECTIONS array).
 * Sprint 62 spec additions: new env vars + settings.json fields from Claude Code docs.
 */

// ─── Types ────────────────────────────────────────────────────────────────────

export type Bucket = 'env' | 'known' | 'unknown'

export interface FlagField {
  key: string
  label: string
  desc: string
  type: 'toggle' | 'number' | 'text' | 'slider' | 'segmented' | 'radio'
  bucket: Bucket
  dangerous?: boolean
  beta?: boolean
  /** For number: [min, max] */
  range?: [number, number]
  /** For slider */
  sliderMarkers?: Array<{ value: number; label: string }>
  sliderMin?: number
  sliderMax?: number
  sliderStep?: number
  sliderUnit?: string
  /** For segmented/radio */
  options?: string[]
  /** Default value (for Reset) */
  defaultValue?: string | boolean | number
  hint?: string
}

export interface Section {
  id: string
  title: string
  fields: FlagField[]
  dangerZone?: boolean
}

// ─── Section definitions (Sprint 62: spec fields added) ───────────────────────

export const SECTIONS: Section[] = [
  {
    id: 'experimental',
    title: 'Experimental',
    fields: [
      {
        key: 'CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS',
        label: 'Agent Teams mode',
        beta: true,
        bucket: 'env',
        type: 'toggle',
        desc: 'Run multiple agents in parallel with shared context. Higher token cost; coordinator overhead.',
      },
      {
        key: 'CLAUDE_CODE_FORK_SUBAGENT',
        label: 'Fork subagent mode',
        beta: true,
        bucket: 'env',
        type: 'toggle',
        desc: 'Subagents inherit full parent context instead of starting fresh. Doubles per-step memory.',
      },
      {
        key: 'CLAUDE_AUTO_BACKGROUND_TASKS',
        label: 'Auto-background long tasks',
        beta: true,
        bucket: 'env',
        type: 'toggle',
        desc: 'Tasks running >60s auto-detach. Stream continues via SSE; user can prompt in foreground.',
      },
      {
        key: 'CLAUDE_CODE_ENABLE_TELEMETRY',
        label: 'OpenTelemetry tracing',
        beta: true,
        bucket: 'env',
        type: 'toggle',
        desc: 'Emit OTLP spans to configured collector. Useful for fleet observability.',
      },
    ],
  },
  {
    id: 'context',
    title: 'Context management',
    fields: [
      {
        key: 'CLAUDE_AUTOCOMPACT_PCT_OVERRIDE',
        label: 'Auto-compact threshold',
        bucket: 'env',
        type: 'slider',
        sliderMin: 1,
        sliderMax: 100,
        sliderStep: 1,
        sliderUnit: '%',
        defaultValue: 95,
        sliderMarkers: [
          { value: 1, label: '1%' },
          { value: 50, label: '50%' },
          { value: 95, label: 'default 95%' },
          { value: 100, label: '100%' },
        ],
        desc: 'Compact context when usage hits this percent of the window. Lower = more aggressive summarization.',
      },
      {
        key: 'CLAUDE_CODE_DISABLE_CONTEXT_PERSIST',
        label: 'Disable session persistence',
        bucket: 'env',
        type: 'toggle',
        desc: "Don't write session transcript to disk between turns. Faster but no /resume.",
      },
    ],
  },
  {
    id: 'bash',
    title: 'Bash & tools',
    fields: [
      {
        key: 'BASH_DEFAULT_TIMEOUT_MS',
        label: 'BASH_DEFAULT_TIMEOUT_MS',
        bucket: 'env',
        type: 'number',
        range: [1000, 3_600_000],
        defaultValue: 120000,
        hint: '2 min default',
        desc: 'Default timeout for bash commands.',
      },
      {
        key: 'BASH_MAX_TIMEOUT_MS',
        label: 'BASH_MAX_TIMEOUT_MS',
        bucket: 'env',
        type: 'number',
        range: [1000, 3_600_000],
        defaultValue: 600000,
        hint: '10 min ceiling',
        desc: 'Maximum allowed bash timeout.',
      },
      {
        key: 'BASH_MAX_OUTPUT_LENGTH',
        label: 'BASH_MAX_OUTPUT_LENGTH',
        bucket: 'env',
        type: 'number',
        range: [100, 1_000_000],
        defaultValue: 30000,
        hint: 'chars before truncation',
        desc: 'Max bash output length before truncation.',
      },
      {
        key: 'BASH_DEFAULT_CWD',
        label: 'BASH_DEFAULT_CWD',
        bucket: 'env',
        type: 'text',
        defaultValue: '',
        hint: 'blank = project root',
        desc: 'Default working directory for bash commands.',
      },
      {
        key: 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC',
        label: 'Block non-essential network',
        bucket: 'env',
        type: 'toggle',
        desc: 'Disable analytics, error reporting, font CDNs. Tool (WebFetch etc.) still works.',
      },
      // Sprint 62 spec additions
      {
        key: 'CLAUDE_CODE_USE_POWERSHELL_TOOL',
        label: 'Use PowerShell tool',
        bucket: 'env',
        type: 'toggle',
        desc: 'Use PowerShell instead of Bash for shell commands (Windows/cross-platform).',
      },
    ],
  },
  {
    id: 'ccm',
    title: 'CCM-specific',
    fields: [
      {
        key: 'CCM_AUTO_INSTALL_HOOKS',
        label: 'Auto-install hooks on new project',
        bucket: 'env',
        type: 'toggle',
        desc: 'Detect new working directory and offer to install tracing hooks.',
      },
      {
        key: 'CCM_REDACT_SECRETS',
        label: 'Aggressive secret redaction',
        bucket: 'env',
        type: 'toggle',
        desc: 'Pattern-match common token formats in tool I/O before storage. Slight overhead per event.',
      },
      {
        key: 'CCM_LOG_FULL_PAYLOADS',
        label: 'Full payload capture',
        bucket: 'env',
        type: 'toggle',
        dangerous: true,
        desc: 'Store complete tool inputs and outputs. ~10× storage; never logs API keys regardless.',
      },
    ],
  },
  {
    id: 'permission',
    title: 'Permission & safety',
    dangerZone: true,
    fields: [
      {
        key: 'skipDangerousModePermissionPrompt',
        label: 'Skip dangerous-mode prompt',
        bucket: 'unknown',
        type: 'toggle',
        dangerous: true,
        desc: 'Stop confirming before running destructive commands (rm -rf, force-push, drop table). Required for fully unattended runs.',
      },
      {
        key: 'skipAutoPermissionPrompt',
        label: 'Skip auto permission prompt',
        bucket: 'unknown',
        type: 'toggle',
        dangerous: true,
        desc: 'Auto-grant routine tool permissions without user confirmation. CCM still logs each grant.',
      },
      {
        key: 'agentPushNotifEnabled',
        label: 'Agent push notifications',
        bucket: 'unknown',
        type: 'toggle',
        defaultValue: false,
        desc: 'System notification when an agent finishes or asks for input. Useful for long jobs.',
      },
      // Sprint 62 spec additions (settings.json fields)
      {
        key: 'disableAllHooks',
        label: 'Disable ALL hooks',
        bucket: 'known',
        type: 'toggle',
        dangerous: true,
        desc: 'Kill switch — bypasses every PreToolUse/PostToolUse/UserPromptSubmit hook globally. Use only when debugging a hook itself.',
      },
      {
        key: 'disableAutoMode',
        label: 'Disable auto mode',
        bucket: 'known',
        type: 'toggle',
        desc: 'Disable automatic mode switching (e.g. agent auto-invocation).',
      },
      {
        key: 'disableRemoteControl',
        label: 'Disable remote control',
        bucket: 'known',
        type: 'toggle',
        desc: 'Block remote orchestration of this Claude Code instance via MCP.',
      },
      {
        key: 'disableSkillShellExecution',
        label: 'Disable skill shell execution',
        bucket: 'known',
        type: 'toggle',
        desc: 'Prevent skills from executing shell commands directly.',
      },
    ],
  },
  {
    id: 'ui',
    title: 'UI & display',
    fields: [
      {
        key: 'prefersReducedMotion',
        label: 'Reduce motion',
        bucket: 'known',
        type: 'toggle',
        desc: 'Disable timeline scrubber animation, sparkline tweens, panel transitions.',
      },
      {
        key: 'syntaxHighlightingDisabled',
        label: 'Disable syntax highlighting',
        bucket: 'known',
        type: 'toggle',
        desc: 'Render code blocks as plain mono. Faster on huge diffs.',
      },
      {
        key: 'terminalTitleFromRename',
        label: 'Sync terminal title from /rename',
        bucket: 'known',
        type: 'toggle',
        defaultValue: true,
        desc: 'Update OS terminal title when session is renamed.',
      },
      {
        key: 'spinnerTipsEnabled',
        label: 'Spinner tips',
        bucket: 'known',
        type: 'toggle',
        defaultValue: true,
        desc: 'Show rotating helpful tips in the loading spinner.',
      },
      {
        key: 'defaultShell',
        label: 'Default shell',
        bucket: 'known',
        type: 'segmented',
        options: ['bash', 'zsh', 'fish', 'auto'],
        defaultValue: 'auto',
        desc: 'Shell interpreter used for bash commands.',
      },
      // Sprint 62 spec additions
      {
        key: 'channelsEnabled',
        label: 'Channels',
        bucket: 'known',
        type: 'toggle',
        defaultValue: true,
        desc: 'Enable channel-based communication for agent coordination.',
      },
      {
        key: 'awaySummaryEnabled',
        label: 'Away summary',
        bucket: 'known',
        type: 'toggle',
        defaultValue: true,
        desc: 'Generate a session summary when you leave the terminal for a while.',
      },
      {
        key: 'CLAUDE_CODE_ENABLE_AWAY_SUMMARY',
        label: 'Away summary (env var override)',
        bucket: 'env',
        type: 'toggle',
        desc: 'Force-enable away summary generation regardless of settings.',
      },
    ],
  },
  {
    id: 'git',
    title: 'Git',
    fields: [
      {
        key: 'includeGitInstructions',
        label: 'Include git instructions in system prompt',
        bucket: 'known',
        type: 'toggle',
        defaultValue: true,
        desc: 'Inject branch/staged-files/dirty status into every turn. Costs ~120 tokens/turn.',
      },
      {
        key: 'respectGitignore',
        label: 'Respect .gitignore',
        bucket: 'known',
        type: 'toggle',
        defaultValue: true,
        desc: 'Skip ignored paths in Read/Glob/Grep tools. Recommended.',
      },
      // Sprint 62 spec
      {
        key: 'CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS',
        label: 'Disable git instructions (env var)',
        bucket: 'env',
        type: 'toggle',
        desc: 'Environment variable override to suppress git instructions from system prompt.',
      },
    ],
  },
  {
    id: 'updates',
    title: 'Updates',
    fields: [
      {
        key: 'autoUpdatesChannel',
        label: 'Update channel',
        bucket: 'known',
        type: 'segmented',
        options: ['stable', 'latest'],
        defaultValue: 'stable',
        hint: 'Stable releases ~weekly',
        desc: 'Which release channel to use for auto-updates.',
      },
      {
        key: 'minimumVersion',
        label: 'minimumVersion',
        bucket: 'known',
        type: 'text',
        defaultValue: '',
        hint: 'e.g. 2.4.0 — refuse to launch if older',
        desc: 'Refuse to launch if Claude Code version is below this.',
      },
      // Sprint 62 spec
      {
        key: 'autoMemoryEnabled',
        label: 'Auto memory',
        bucket: 'known',
        type: 'toggle',
        defaultValue: true,
        desc: 'Automatically save useful context to memory files between sessions.',
      },
      {
        key: 'autoInstallIdeExtension',
        label: 'Auto-install IDE extension',
        bucket: 'known',
        type: 'toggle',
        defaultValue: true,
        desc: 'Automatically install IDE extension when Claude Code starts.',
      },
      {
        key: 'CLAUDE_CODE_IDE_SKIP_AUTO_INSTALL',
        label: 'Skip IDE auto-install (env override)',
        bucket: 'env',
        type: 'toggle',
        desc: 'Prevent Claude Code from automatically installing IDE extensions.',
      },
      // Telemetry
      {
        key: 'OTEL_METRICS_EXPORTER',
        label: 'OTEL metrics exporter',
        bucket: 'env',
        type: 'text',
        defaultValue: '',
        hint: 'e.g. otlp',
        desc: 'OpenTelemetry metrics exporter endpoint name.',
      },
      {
        key: 'CLAUDE_CODE_SKIP_PROMPT_HISTORY',
        label: 'Skip prompt history',
        bucket: 'env',
        type: 'toggle',
        desc: 'Disable saving prompts to shell history.',
      },
    ],
  },
  {
    id: 'debug',
    title: 'Debug & misc',
    fields: [
      {
        key: 'feedbackSurveyRate',
        label: 'Feedback survey rate',
        bucket: 'known',
        type: 'slider',
        sliderMin: 0,
        sliderMax: 1,
        sliderStep: 0.05,
        sliderUnit: '',
        sliderMarkers: [
          { value: 0, label: '0' },
          { value: 0.5, label: '0.5' },
          { value: 1, label: '1' },
        ],
        defaultValue: 0.1,
        desc: 'Probability of showing survey prompt per session end.',
      },
    ],
  },
]

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** All flags flattened */
export const ALL_FLAGS: FlagField[] = SECTIONS.flatMap((s) => s.fields)

/** Total flag count */
export const TOTAL_FLAGS = ALL_FLAGS.length

/** Experimental (beta) flags */
export const EXPERIMENTAL_FLAGS = ALL_FLAGS.filter((f) => f.beta)
