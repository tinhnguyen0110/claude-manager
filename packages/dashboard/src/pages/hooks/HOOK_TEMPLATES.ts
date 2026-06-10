/**
 * Built-in hook library templates (Sprint 9 T9-2).
 *
 * These are FE-side constants — NOT fetched from the server.
 * Clicking "Install" sends a HookDefinitionCreate to POST /api/hooks.
 *
 * ⚠️ Sprint 25 enforcement note: These templates store configuration in
 * hook_definitions + settings.json, but Tier 1 execution (block/protect
 * decisions) is NOT active until Sprint 25 Rule Engine ships.
 * UI shows explicit "(Sprint 25 enforcement pending)" badge per plan.
 */
import type { HookDefinitionCreate } from '../../api/client'

export type HookBadge = 'Block/Protect' | 'Session Marker'

export interface HookTemplate {
  /** Unique template ID (FE-only, not sent to server) */
  id: string
  name: string
  description: string
  badge: HookBadge
  triggerEvent: string
  triggerMatcher: string
  /** Human-readable "what does this hook do?" */
  detail: string
  /** The body to send to POST /api/hooks */
  definitionCreate: HookDefinitionCreate
}

export const HOOK_TEMPLATES: HookTemplate[] = [
  {
    id: 'tpl_block_dangerous_bash',
    name: 'Block dangerous bash',
    description: 'Prevents rm -rf /, dd if=/dev/, and similar destructive commands.',
    badge: 'Block/Protect',
    triggerEvent: 'PreToolUse',
    triggerMatcher: 'Bash',
    detail: 'Blocks shell commands matching patterns: rm -rf /, dd if=/dev/, mkfs',
    definitionCreate: {
      name: 'block-dangerous-bash',
      description: 'Block destructive bash patterns (rm -rf /, dd if=/dev/)',
      triggerEvent: 'PreToolUse',
      triggerMatcher: 'Bash',
      executionType: 'script',
      actionType: 'block',
    },
  },
  {
    id: 'tpl_block_env_edits',
    name: 'Block .env edits',
    description: 'Prevents writes to .env and .env.* files.',
    badge: 'Block/Protect',
    triggerEvent: 'PreToolUse',
    triggerMatcher: 'Edit|Write',
    detail: 'Blocks Edit/Write calls where file_path matches \\.env',
    definitionCreate: {
      name: 'block-env-edits',
      description: 'Block edits to .env files containing secrets',
      triggerEvent: 'PreToolUse',
      triggerMatcher: 'Edit|Write',
      executionType: 'script',
      actionType: 'block',
    },
  },
  {
    id: 'tpl_block_production_paths',
    name: 'Block production paths',
    description: 'Prevents writes to /etc/, /var/, /usr/ system directories.',
    badge: 'Block/Protect',
    triggerEvent: 'PreToolUse',
    triggerMatcher: 'Bash',
    detail: 'Blocks commands targeting /etc/, /var/, /usr/ write paths',
    definitionCreate: {
      name: 'block-production-paths',
      description: 'Block writes to system directories (/etc, /var, /usr)',
      triggerEvent: 'PreToolUse',
      triggerMatcher: 'Bash',
      executionType: 'script',
      actionType: 'block',
    },
  },
  {
    id: 'tpl_permission_gate',
    name: 'Permission gate for sensitive ops',
    description: 'Logs all permission requests with context for audit trail.',
    badge: 'Block/Protect',
    triggerEvent: 'PermissionRequest',
    triggerMatcher: '.*',
    detail: 'Observes all PermissionRequest events; logs with session context',
    definitionCreate: {
      name: 'permission-gate-log',
      description: 'Log all permission requests for audit trail',
      triggerEvent: 'PermissionRequest',
      triggerMatcher: '.*',
      executionType: 'script',
      actionType: 'notify',
    },
  },
  {
    id: 'tpl_session_start_tracer',
    name: 'SessionStart tracer marker',
    description: 'Marks session start for JSONL tracer tier-1 promotion.',
    badge: 'Session Marker',
    triggerEvent: 'SessionStart',
    triggerMatcher: '.*',
    detail: 'No-op hook that signals tracer to promote session to Tier 1 tracking',
    definitionCreate: {
      name: 'session-start-tracer',
      description: 'SessionStart marker for JSONL tracer tier-1 promotion (Sprint 8D)',
      triggerEvent: 'SessionStart',
      triggerMatcher: '.*',
      executionType: 'script',
      actionType: 'observe',
    },
  },
]
