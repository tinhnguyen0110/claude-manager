// Plugin skeleton — Sprint 5 / T26.
//
// Lays down `~/.ccm/plugin/` per spec §12 with placeholder content. Files
// that already exist are NEVER overwritten — the user may have edited the
// plugin and we must not stomp their changes (defensive case from the
// dispatch). Only missing files are created.
//
// File bodies are minimal stubs; richer agent / skill / hook content lands
// in later sprints (T29 hook scripts; future Sprint for agent / skill).

import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

interface SkeletonFile {
  /** Path relative to `~/.ccm/plugin/`. */
  relativePath: string
  /** Verbatim file body. */
  content: string
}

const SKELETON: readonly SkeletonFile[] = [
  {
    relativePath: '.claude-plugin/plugin.json',
    content:
      JSON.stringify(
        {
          name: 'ccm',
          version: '0.2.0-rc1',
          description:
            'Claude Code Manager — observability + control plane for Claude Code sessions',
          owner: 'ccm',
          agents: ['agents/ccm-assistant.md'],
          skills: ['skills/ccm-status/SKILL.md'],
          hooks: 'hooks/hooks.json',
        },
        null,
        2,
      ) + '\n',
  },
  {
    relativePath: 'agents/ccm-assistant.md',
    content:
      `---\n` +
      `name: ccm-assistant\n` +
      `description: |\n` +
      `  Helper agent installed by Claude Code Manager. Answers questions\n` +
      `  about the user's session history, hook configuration, and CCM\n` +
      `  features.\n` +
      `---\n` +
      `\n` +
      `# CCM assistant\n` +
      `\n` +
      `Stub agent. Real prompt + tools come in a future sprint.\n`,
  },
  {
    relativePath: 'skills/ccm-status/SKILL.md',
    content:
      `---\n` +
      `name: ccm-status\n` +
      `description: |\n` +
      `  Show a quick CCM server status — is it running? what's recent?\n` +
      `---\n` +
      `\n` +
      `# /ccm-status\n` +
      `\n` +
      `Stub skill. Real implementation queries the local CCM server.\n`,
  },
  {
    relativePath: 'hooks/hooks.json',
    content:
      JSON.stringify(
        {
          // Bridge between Claude Code's plugin-installed hooks and the CCM
          // server's HTTP receivers. Real hook script bodies are written
          // by T29 / `ccm init` to ~/.ccm/hooks/<event>.sh — this manifest
          // just declares which events the plugin participates in.
          // Sprint 8E: reduced to SessionStart only.
          // Tracing pipeline (JSONL + cold-start) handles PostToolUse etc.
          schemaVersion: 1,
          events: ['SessionStart'],
        },
        null,
        2,
      ) + '\n',
  },
]

export interface PluginSkeletonResult {
  pluginDir: string
  /** Absolute paths of files newly created by this run. */
  filesCreated: string[]
  /** Absolute paths of files that already existed and were left alone. */
  filesPreserved: string[]
}

/**
 * Materialise the plugin skeleton at `pluginDir`. Idempotent + non-destructive
 * — existing files are kept verbatim, missing files are created with stub
 * content. Caller should ensure `pluginDir` is the correct ~/.ccm/plugin path.
 */
export function ensurePluginSkeleton(pluginDir: string): PluginSkeletonResult {
  mkdirSync(pluginDir, { recursive: true, mode: 0o755 })
  const filesCreated: string[] = []
  const filesPreserved: string[] = []
  for (const file of SKELETON) {
    const absPath = join(pluginDir, file.relativePath)
    if (existsSync(absPath)) {
      filesPreserved.push(absPath)
      continue
    }
    mkdirSync(dirname(absPath), { recursive: true, mode: 0o755 })
    writeFileSync(absPath, file.content, { encoding: 'utf-8', mode: 0o644 })
    filesCreated.push(absPath)
  }
  return { pluginDir, filesCreated, filesPreserved }
}

export const PLUGIN_SKELETON_FILES: readonly string[] = SKELETON.map((s) => s.relativePath)
