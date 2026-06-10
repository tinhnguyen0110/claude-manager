/**
 * Sprint 35E — Eager extractor backfill.
 *
 * Boot-time pass that reads every entity (agents/skills/mcp/plugins/status-line/rules)
 * and runs its extractor → populates `references` table. Required because
 * Sprint 35 schema-MVP shipped lazy-on-write semantics: extractors only fire
 * when an entity is created/edited via the manager UI. For sessions where the
 * user installed entities BEFORE Sprint 35 ships, the table stays empty.
 *
 * Design:
 * - Idempotent: safe to run on every boot (replaceRefsForEntity is delete+insert)
 * - Non-fatal per entity: one bad agent doesn't block the rest
 * - Logs aggregate counts only — doesn't spam per-entity
 * - Synchronous structure where possible (avoids large concurrent file reads)
 */
import type { CcmDb } from '../db/index.js'
import type { CcmLogger } from '../logging.js'
import { listAgents } from '../agents/file-io.js'
import { listSkills } from '../skills/file-io.js'
import { listMcpServers } from '../mcp-config/manager.js'
import { listInstalledPlugins } from '../plugins/manager.js'
import { getStatusLine } from '../status-line/manager.js'
import { listRules } from '../rules/store.js'
import {
  extractAgentRefs,
  extractSkillRefs,
  extractMcpRefs,
  extractPluginRefs,
  extractStatusLineRefs,
  extractRuleRefs,
} from './extractors.js'
import { replaceRefsForEntity } from './store.js'

export interface BackfillOpts {
  home?: string
  cwd?: string
}

export interface BackfillResult {
  agents: number
  skills: number
  mcps: number
  plugins: number
  statusLines: number
  rules: number
  totalRefs: number
  durationMs: number
}

export async function backfillReferences(
  db: CcmDb,
  opts: BackfillOpts,
  logger: CcmLogger,
): Promise<BackfillResult> {
  const start = Date.now()
  const result: BackfillResult = {
    agents: 0,
    skills: 0,
    mcps: 0,
    plugins: 0,
    statusLines: 0,
    rules: 0,
    totalRefs: 0,
    durationMs: 0,
  }

  // Spread only defined keys to satisfy exactOptionalPropertyTypes
  const pathOpts: { home?: string; cwd?: string } = {}
  if (opts.home !== undefined) pathOpts.home = opts.home
  if (opts.cwd !== undefined) pathOpts.cwd = opts.cwd

  // ── Agents ──────────────────────────────────────────────────────────────
  try {
    const agents = listAgents('all', pathOpts)
    for (const agent of agents) {
      try {
        const refs = extractAgentRefs({
          name: agent.name,
          ...(agent.tools ? { tools: agent.tools } : {}),
          ...(agent.body ? { body: agent.body } : {}),
          ...(agent.description ? { description: agent.description } : {}),
        })
        replaceRefsForEntity(db, 'agent', agent.name, refs)
        result.agents++
        result.totalRefs += refs.length
      } catch (err) {
        logger.warn({ err, agent: agent.name }, 'T35E: agent extractor failed — skip')
      }
    }
  } catch (err) {
    logger.warn({ err }, 'T35E: listAgents failed — skip section')
  }

  // ── Skills ──────────────────────────────────────────────────────────────
  try {
    const skills = listSkills('all', pathOpts)
    for (const skill of skills) {
      try {
        const refs = extractSkillRefs({
          name: skill.name,
          ...(skill.body ? { body: skill.body } : {}),
        })
        replaceRefsForEntity(db, 'skill', skill.name, refs)
        result.skills++
        result.totalRefs += refs.length
      } catch (err) {
        logger.warn({ err, skill: skill.name }, 'T35E: skill extractor failed — skip')
      }
    }
  } catch (err) {
    logger.warn({ err }, 'T35E: listSkills failed — skip section')
  }

  // ── MCP servers ─────────────────────────────────────────────────────────
  try {
    const mcps = await listMcpServers('all', pathOpts)
    for (const mcp of mcps) {
      try {
        const refs = extractMcpRefs({ name: mcp.name })
        replaceRefsForEntity(db, 'mcp', mcp.name, refs)
        result.mcps++
        result.totalRefs += refs.length
      } catch (err) {
        logger.warn({ err, mcp: mcp.name }, 'T35E: mcp extractor failed — skip')
      }
    }
  } catch (err) {
    logger.warn({ err }, 'T35E: listMcpServers failed — skip section')
  }

  // ── Plugins (installed) ─────────────────────────────────────────────────
  try {
    const plugins = await listInstalledPlugins('all', pathOpts)
    for (const plugin of plugins) {
      try {
        const refs = extractPluginRefs({
          name: plugin.name,
        })
        replaceRefsForEntity(db, 'plugin', plugin.name, refs)
        result.plugins++
        result.totalRefs += refs.length
      } catch (err) {
        logger.warn({ err, plugin: plugin.name }, 'T35E: plugin extractor failed — skip')
      }
    }
  } catch (err) {
    logger.warn({ err }, 'T35E: listInstalledPlugins failed — skip section')
  }

  // ── Status line (per-scope) ─────────────────────────────────────────────
  for (const scope of ['user', 'project'] as const) {
    try {
      const sl = await getStatusLine(scope, pathOpts)
      if (sl != null) {
        const refs = extractStatusLineRefs(sl, scope)
        replaceRefsForEntity(db, 'status-line', scope, refs)
        result.statusLines++
        result.totalRefs += refs.length
      }
    } catch (err) {
      logger.warn({ err, scope }, 'T35E: status-line extractor failed — skip')
    }
  }

  // ── Rules (leaf-node — always returns []) ───────────────────────────────
  try {
    const rules = listRules(db)
    for (const rule of rules) {
      try {
        const refs = extractRuleRefs({ id: rule.id })
        replaceRefsForEntity(db, 'rule', rule.id, refs)
        result.rules++
        result.totalRefs += refs.length
      } catch (err) {
        logger.warn({ err, rule: rule.id }, 'T35E: rule extractor failed — skip')
      }
    }
  } catch (err) {
    logger.warn({ err }, 'T35E: listRules failed — skip section')
  }

  result.durationMs = Date.now() - start
  return result
}
