/**
 * CCM API client — typed fetch wrapper covering the full §9 API surface.
 *
 * Sprint 2: client.health() stub.
 * Sprint 6 (T34): full expansion with bearer auth, structured errors, namespaced methods.
 * Sprint 8E (T8E-1): sessions.* rewired to /api/tracing/* (JSONL pipeline source).
 *   - list/get/tasks/timeline → /api/tracing/sessions/*
 *   - timeline → /api/tracing/sessions/:id/events + reshape adapter (TracingEventItem → TimelineEntry)
 *   - plans → CARVE-OUT: stays on /api/sessions/:id/plans (no tracing equivalent yet; BE T8E-2)
 *   - toolCalls → deleted (dead code — no dashboard consumer per Sprint 8E audit)
 *
 * Type safety: every method response typed via openapi-typescript generated schema.
 * No `any` leakage — all responses flow through typed envelope extraction.
 */

import type { components, operations } from '@ccm/contracts/generated/api-types'

// ─── Re-exported types ────────────────────────────────────────────────────────

export type Envelope = components['schemas']['Envelope']
export type ErrorDetails = components['schemas']['ErrorDetails']
export type HealthEnvelope = components['schemas']['HealthEnvelope']
export type HealthData = HealthEnvelope['data']

export type Session = components['schemas']['Session']

// Sprint 36B — Conversation viewer types (not yet in OpenAPI; BE-defined)
export interface ConversationSummary {
  project: string
  id: string
  startedAt: string
  lastActiveAt: string
  messageCount: number
  sizeBytes: number
}
export interface ConversationMessage {
  role: 'user' | 'assistant' | 'system' | 'tool' | 'unknown'
  content: string
  timestamp: string
  model?: string
  tokenInput?: number
  tokenOutput?: number
  tools?: string[]
}
export type Task = components['schemas']['Task']
export type Plan = components['schemas']['Plan']
export type ToolCall = components['schemas']['ToolCall']
export type TimelineEntry = components['schemas']['TimelineEntry']
export type HookDefinition = components['schemas']['HookDefinition']
export type HookInstance = components['schemas']['HookInstance']
export type HookDefinitionCreate = components['schemas']['HookDefinitionCreate']
export type HookUpdate = components['schemas']['HookUpdate']
export type SettingsPayload = components['schemas']['SettingsPayload']
export type SettingsUpdate = components['schemas']['SettingsUpdate']
export type SettingsScope = components['schemas']['SettingsScope']
export type ProviderProfile = components['schemas']['ProviderProfile']
export type ProviderProfileCreate = components['schemas']['ProviderProfileCreate']
export type ProviderProfileUpdate = components['schemas']['ProviderProfileUpdate']
export type ServerConfig = components['schemas']['ServerConfig']
export type ServerConfigUpdate = components['schemas']['ServerConfigUpdate']
export type AnalyticsSummary = components['schemas']['AnalyticsSummary']
export type Scope = components['schemas']['Scope']
export type ProviderScope = components['schemas']['ProviderScope']

// ─── Response type helpers ────────────────────────────────────────────────────

/** Convenience: envelope wrapping a typed data payload */
type EnvelopeOf<D> = Envelope & { data: D }

// ─── Sprint 9 hook drift/sync response types (not in OpenAPI contracts yet) ──

// ─── Sprint 24B agent usage type ─────────────────────────────────────────────

export interface AgentUsage {
  agentRole: string
  sessions: number
  tokensIn: number
  tokensOut: number
}

// ─── Sprint 25C rule engine types ────────────────────────────────────────────

export type ConditionKind = 'eq' | 'ne' | 'regex' | 'in' | 'contains' | 'and' | 'or' | 'not'
export type RuleAction = 'allow' | 'block' | 'warn'

export interface MatcherCondition {
  kind: 'eq' | 'ne' | 'regex' | 'in' | 'contains'
  field: string
  value?: string
  values?: string[]
  pattern?: string
}
export interface AndCondition {
  kind: 'and'
  children: RuleCondition[]
}
export interface OrCondition {
  kind: 'or'
  children: RuleCondition[]
}
export interface NotCondition {
  kind: 'not'
  child: RuleCondition
}
export type RuleCondition = MatcherCondition | AndCondition | OrCondition | NotCondition

export interface Rule {
  id: string
  condition: RuleCondition
  action: RuleAction
  reason?: string
}

export interface EvalResult {
  matched: boolean
  action: RuleAction
  reason?: string
}

// ─── Sprint 23 status line types ─────────────────────────────────────────────

export type StatusLineConfigType = 'command' | 'none'

export type StatusLineConfig =
  | { type: 'command'; command: string; padding?: number }
  | { type: 'none' }

export interface StatusLineResult {
  scope: string
  config: StatusLineConfig | null
}

// ─── Sprint 22 plugin/marketplace types ──────────────────────────────────────

export interface MarketplaceEntry {
  name: string
  scope: 'builtin' | 'user' | 'project'
  source: { type: 'github'; repo: string }
}

export interface PluginEntry {
  key: string // '<name>@<marketplace>'
  name: string
  marketplace: string
  scope: 'user' | 'project'
  enabled: boolean
}

// ─── Sprint 21 MCP server entry types ────────────────────────────────────────

export type McpServerType = 'stdio' | 'http' | 'sse'

export interface McpServerEntry {
  name: string
  type: McpServerType
  scope: 'user' | 'project'
  /** stdio only */
  command?: string
  args?: string[]
  env?: Record<string, string>
  /** http / sse only */
  url?: string
}

// ─── Sprint 61E MCP server status type ───────────────────────────────────────

export interface McpServerStatus {
  status: 'connected' | 'error' | 'disabled'
  toolsCount: number
  latencyMs: number | null
  errorMessage?: string
  checkedAt: number
}

// ─── Sprint 20 skill file types ──────────────────────────────────────────────

export interface SkillFile {
  name: string
  description: string
  supportingFiles?: string[]
  scope: 'project' | 'user'
  body?: string
  // Sprint 61B T61B-1: full spec fields
  when_to_use?: string
  'argument-hint'?: string
  arguments?: string
  'disable-model-invocation'?: boolean
  'user-invocable'?: boolean
  'allowed-tools'?: string[]
  model?: string
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max'
  context?: 'inline' | 'fork'
  agent?: string
  hooks?: string
  paths?: string[]
  shell?: string
}

// ─── Sprint 19 agent file types ──────────────────────────────────────────────

export interface AgentFile {
  name: string
  description: string
  model?: string
  memory?: string
  color?: string
  tools?: string[]
  permissionMode?: 'default' | 'acceptEdits' | 'auto' | 'dontAsk' | 'bypassPermissions' | 'plan'
  maxTurns?: number
  scope: 'project' | 'user'
  body?: string
  // Sprint 61C T61C-1: full spec fields
  disallowedTools?: string[]
  skills?: string[]
  mcpServers?: string[]
  background?: boolean
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max'
  isolation?: 'none' | 'worktree'
  initialPrompt?: string
}

// ─── Sprint 17 project-tasks types ───────────────────────────────────────────

export interface ProjectTask {
  id: string
  sessionId: string
  title: string
  description?: string
  status: 'pending' | 'in_progress' | 'done' | 'blocked' | 'deleted'
  startedAt?: number | null
  completedAt?: number | null
  toolCallCount: number
}

export interface ProjectTasksResult {
  items: ProjectTask[]
  total: number
  hasMore: boolean
}

export interface ProjectTasksParams {
  cwd: string
  status?: string
  from?: number
  to?: number
  limit?: number
  offset?: number
}

export interface HookDriftEntry {
  triggerEvent: string
  matcher: string
  command: string
}

export interface HookDriftResult {
  inSync: boolean
  inDb: HookInstance[]
  inFile: HookDriftEntry[]
  inBoth: { db: HookInstance; file: HookDriftEntry }[]
  onlyInDb: HookInstance[]
  onlyInFile: HookDriftEntry[]
}

export interface HookSyncResult {
  direction: 'db-to-file' | 'file-to-db'
  scope: 'global' | 'project'
  updated: number
  deleted: number
  settingsJsonPath: string
  backupPath?: string
}

export interface ValidateIssue {
  kind: 'syntax' | 'matcher' | 'security'
  severity: 'error' | 'warning'
  line?: number
  col?: number
  message: string
}

export interface HookValidateResult {
  ok: boolean
  issues: ValidateIssue[]
}

// ─── Internal tracing event shape (Sprint 8E reshape adapter) ────────────────

/** Raw tracing event as returned by GET /api/tracing/sessions/:id/events */
interface TracingEventItem {
  id: number
  sessionId: string
  eventType: string
  payload: unknown
  createdAt: number
  byteOffset: number
  sourceJsonlPath: string | null
}

// ─── Structured error types ───────────────────────────────────────────────────

export class CcmApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
    public readonly details?: ErrorDetails,
  ) {
    super(message)
    this.name = 'CcmApiError'
  }
}

export class CcmAuthError extends CcmApiError {
  constructor(details?: ErrorDetails) {
    super('CCM auth required — run `ccm init` to set a token', 401, 'unauthorized', details)
    this.name = 'CcmAuthError'
  }
}

export class CcmOfflineError extends Error {
  constructor() {
    super('CCM server is offline or unreachable')
    this.name = 'CcmOfflineError'
  }
}

export class CcmRateLimitError extends CcmApiError {
  constructor(
    public readonly retryAfterSeconds: number,
    details?: ErrorDetails,
  ) {
    super(`Rate limited — retry in ${retryAfterSeconds}s`, 429, 'rate_limited', details)
    this.name = 'CcmRateLimitError'
  }
}

// ─── Token management ─────────────────────────────────────────────────────────

let _authToken: string | null = null
// In-flight fetch of the bootstrap token from /api/_internal/auth-token.
// Cached as a Promise so concurrent first requests share one network call.
let _bootstrapTokenFetch: Promise<string | null> | null = null

export function setAuthToken(token: string): void {
  _authToken = token
}

export function clearAuthToken(): void {
  _authToken = null
  _bootstrapTokenFetch = null
}

export function getAuthToken(): string | null {
  return _authToken
}

interface BootstrapTokenEnvelope {
  success: boolean
  data?: { token: string }
}

async function fetchBootstrapToken(baseUrl: string): Promise<string | null> {
  if (_bootstrapTokenFetch != null) return _bootstrapTokenFetch
  _bootstrapTokenFetch = (async () => {
    try {
      const res = await fetch(`${baseUrl}/api/_internal/auth-token`, {
        headers: { Accept: 'application/json' },
      })
      if (!res.ok) return null
      const env = (await res.json()) as BootstrapTokenEnvelope
      const token = env.success && env.data?.token ? env.data.token : null
      if (token) _authToken = token
      return token
    } catch {
      return null
    }
  })()
  return _bootstrapTokenFetch
}

// ─── Internal request helper ──────────────────────────────────────────────────

type QueryParam = string | number | boolean

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'
  body?: unknown
  query?: Record<string, QueryParam | undefined>
  requiresAuth?: boolean
}

type ErrorEnvelope = Partial<{ success: false; error: ErrorDetails }>

async function request<T>(baseUrl: string, path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, query, requiresAuth = true } = opts

  // Build URL with query params
  let url = `${baseUrl}${path}`
  if (query != null) {
    const params = new URLSearchParams()
    for (const [key, val] of Object.entries(query)) {
      if (val !== undefined) params.set(key, String(val))
    }
    const qs = params.toString()
    if (qs) url += `?${qs}`
  }

  // Build headers
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body != null) headers['Content-Type'] = 'application/json'

  if (requiresAuth) {
    if (_authToken == null) {
      // First authed request after boot — fetch the loopback token from
      // /api/_internal/auth-token. Concurrent requests share one network
      // round-trip via the cached in-flight Promise.
      await fetchBootstrapToken(baseUrl)
    }
    if (_authToken == null) throw new CcmAuthError()
    headers['Authorization'] = `Bearer ${_authToken}`
  }

  // Make request (separate body property to avoid undefined vs null strictness)
  let res: Response
  try {
    res = await fetch(url, {
      method,
      headers,
      ...(body != null ? { body: JSON.stringify(body) } : {}),
    })
  } catch {
    throw new CcmOfflineError()
  }

  if (!res.ok) {
    let envelope: ErrorEnvelope = {}
    try {
      envelope = (await res.json()) as ErrorEnvelope
    } catch {
      // unparseable body — leave envelope empty
    }

    if (res.status === 401) throw new CcmAuthError(envelope.error)

    if (res.status === 429) {
      const retryAfter = parseInt(res.headers.get('Retry-After') ?? '60', 10)
      throw new CcmRateLimitError(retryAfter, envelope.error)
    }

    throw new CcmApiError(
      envelope.error?.message ?? `HTTP ${res.status}`,
      res.status,
      envelope.error?.code ?? 'unknown',
      envelope.error,
    )
  }

  return res.json() as Promise<T>
}

// ─── Client factory ───────────────────────────────────────────────────────────

export interface CcmClientOptions {
  baseUrl?: string
}

/**
 * Sprint 45A — auto-detect base URL based on deployment scenario.
 *
 * 1. **Production / Docker** (Sprint 45 single-port): page is served by Hono
 *    at the same origin as the API. Use relative path (`''`) so the browser
 *    routes via window.location.origin. Avoids:
 *    - CORS preflight overhead
 *    - Windows CORS issues (`localhost` ≠ `127.0.0.1` in some browsers)
 *    - Broken behaviour when user accesses via custom domain or remote IP
 *
 * 2. **Vite dev server** (port 5173): API is on a different port (3456).
 *    Vite's dev server proxies `/api/*` and `/health` to the API server (see
 *    vite.config.ts). With proxy, relative URL still works.
 *
 * 3. **Tests** (vitest happy-dom): tests pass explicit `baseUrl` to makeClient
 *    so this default never fires.
 *
 * 4. **Custom CCM_API_BASE env** (build-time): set via `VITE_CCM_API_BASE` to
 *    point FE at a remote CCM server. Defaults empty → same-origin.
 */
// Sprint 45A: pick base URL based on build mode.
//   - Vite PROD build (Docker single-port, source-built bundle): same-origin
//     ('' = relative path) so the browser uses window.location.origin. Avoids
//     CORS issues on Windows where localhost ≠ 127.0.0.1 in some browsers.
//   - Vite DEV mode + happy-dom test env: absolute fallback so tests with
//     mocked fetch can match URLs and Vite's :5173 dev server can reach
//     CCM API on :3456 (also covered by Sprint 45A vite proxy config).
//   - VITE_CCM_API_BASE override: explicit string for both modes.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const META_ENV = (typeof import.meta !== 'undefined' ? (import.meta as any).env : null) ?? {}
const VITE_API_BASE: string | undefined = META_ENV.VITE_CCM_API_BASE ?? undefined
const IS_PROD: boolean = META_ENV.PROD === true
const DEFAULT_BASE_URL: string = VITE_API_BASE ?? (IS_PROD ? '' : 'http://127.0.0.1:3456')

export function makeClient(options: CcmClientOptions = {}) {
  const baseUrl = options.baseUrl ?? DEFAULT_BASE_URL
  const req = <T>(path: string, opts?: RequestOptions) => request<T>(baseUrl, path, opts)

  return {
    setAuthToken,
    clearAuthToken,

    // ── Health (public) ───────────────────────────────────────────────────────
    async health(): Promise<HealthEnvelope> {
      return req<HealthEnvelope>('/health', { requiresAuth: false })
    },

    // ── Sessions ─────────────────────────────────────────────────────────────
    // Sprint 8E: rewired to /api/tracing/* (JSONL pipeline). See file JSDoc.
    sessions: {
      async list(
        params?: operations['listSessions']['parameters']['query'],
      ): Promise<EnvelopeOf<{ items: Session[]; total: number }>> {
        return req('/api/tracing/sessions', {
          query: params as Record<string, QueryParam | undefined>,
        })
      },
      async withPlans(): Promise<EnvelopeOf<{ items: (Session & { planCount: number })[] }>> {
        // Sprint 19C: dedicated endpoint that JOINs plans table to find ALL
        // sessions with at least one plan (not just latest 100).
        return req('/api/sessions/with-plans')
      },
      async get(id: string): Promise<EnvelopeOf<Session>> {
        return req(`/api/tracing/sessions/${encodeURIComponent(id)}`)
      },
      async tasks(
        id: string,
        params?: operations['listSessionTasks']['parameters']['query'],
      ): Promise<EnvelopeOf<Task[]>> {
        return req(
          `/api/tracing/sessions/${encodeURIComponent(id)}/tasks`,
          params != null ? { query: params as Record<string, QueryParam | undefined> } : undefined,
        )
      },
      async plans(
        id: string,
        params?: operations['listSessionPlans']['parameters']['query'],
      ): Promise<EnvelopeOf<Plan[]>> {
        // Sprint 18: route to /api/sessions/:id/plans (DB-backed).
        // Sprint 77: now captures ExitPlanMode plans (built-in Claude Code planning mode).
        // The /api/tracing/* variant does live JSONL parse — different semantic.
        return req(
          `/api/sessions/${encodeURIComponent(id)}/plans`,
          params != null ? { query: params as Record<string, QueryParam | undefined> } : undefined,
        )
      },
      // Sprint 53A T53A-6: toolCalls re-added — now consumed by TimelineToolBars.tsx.
      // Previously removed as dead code in Sprint 8E audit; now wired to tool-call timeline.
      async toolCalls(id: string): Promise<EnvelopeOf<{ items: ToolCall[]; total: number }>> {
        return req(`/api/tracing/sessions/${encodeURIComponent(id)}/tool-calls`)
      },
      /** T95-FE-1: fetch recent tool_calls from DB for LiveFeed backfill.
       *  Uses /api/sessions/:id/tool-calls (non-tracing, supports limit/offset). */
      async recentToolCalls(
        id: string,
        opts?: { limit?: number; offset?: number },
      ): Promise<EnvelopeOf<{ items: ToolCall[]; total: number }>> {
        const q: Record<string, QueryParam | undefined> = {}
        if (opts?.limit != null) q['limit'] = opts.limit
        if (opts?.offset != null) q['offset'] = opts.offset
        const hasQuery = Object.keys(q).length > 0
        return req(
          `/api/sessions/${encodeURIComponent(id)}/tool-calls`,
          ...(hasQuery ? [{ query: q }] : []),
        )
      },
      async timeline(id: string): Promise<EnvelopeOf<TimelineEntry[]>> {
        // Sprint 8E: cutover to /api/tracing/sessions/:id/events (paginated, 500 limit safe for v1).
        // Reshape: TracingEventItem → TimelineEntry for backward compatibility with Timeline.tsx.
        // TimelineEntry.ref is `unknown` in schema — safe to assign any object shape.
        // Sprint 9+: replace with infinite query when sessions exceed 500 events.
        const res = await req<EnvelopeOf<{ items: TracingEventItem[]; total: number }>>(
          `/api/tracing/sessions/${encodeURIComponent(id)}/events`,
          { query: { limit: 500 } },
        )
        const entries: TimelineEntry[] = res.data.items.map((e) => ({
          kind: 'event' as const,
          atMs: e.createdAt,
          sessionId: e.sessionId,
          ref: { id: e.id, eventType: e.eventType, payload: e.payload },
        }))
        return { ...res, data: entries }
      },
    },

    // ── Rules (Sprint 25C) ──────────────────────────────────────────────────
    rules: {
      async list(): Promise<EnvelopeOf<{ items: Rule[] }>> {
        return req('/api/rules')
      },
      async save(id: string, rule: Rule): Promise<EnvelopeOf<Rule>> {
        return req(`/api/rules/${encodeURIComponent(id)}`, { method: 'PUT', body: rule })
      },
      async delete(id: string): Promise<EnvelopeOf<{ deleted: boolean }>> {
        return req(`/api/rules/${encodeURIComponent(id)}`, { method: 'DELETE' })
      },
      async preview(rule: Rule): Promise<EnvelopeOf<{ bashScript: string }>> {
        return req('/api/rules/preview', { method: 'POST', body: rule })
      },
      async test(rule: Rule, payload: unknown): Promise<EnvelopeOf<EvalResult>> {
        return req('/api/rules/test', { method: 'POST', body: { rule, payload } })
      },
    },

    // ── Status line config (Sprint 23) ──────────────────────────────────────
    statusLine: {
      async get(scope?: 'user' | 'project'): Promise<EnvelopeOf<StatusLineResult>> {
        return req('/api/status-line', scope ? { query: { scope } } : undefined)
      },
      async save(
        scope: 'user' | 'project',
        config: StatusLineConfig,
      ): Promise<EnvelopeOf<StatusLineConfig>> {
        return req(`/api/status-line/${encodeURIComponent(scope)}`, { method: 'PUT', body: config })
      },
      async clear(scope: 'user' | 'project'): Promise<EnvelopeOf<{ cleared: boolean }>> {
        return req(`/api/status-line/${encodeURIComponent(scope)}`, { method: 'DELETE' })
      },
    },

    // ── Plugins + marketplaces (Sprint 22) ──────────────────────────────────
    plugins: {
      marketplaces: {
        async list(
          scope?: 'user' | 'project' | 'all',
        ): Promise<EnvelopeOf<{ items: MarketplaceEntry[] }>> {
          return req('/api/plugins/marketplaces', scope ? { query: { scope } } : undefined)
        },
        async save(
          scope: 'user' | 'project',
          name: string,
          data: Partial<MarketplaceEntry>,
        ): Promise<EnvelopeOf<MarketplaceEntry>> {
          return req(
            `/api/plugins/marketplaces/${encodeURIComponent(scope)}/${encodeURIComponent(name)}`,
            { method: 'PUT', body: data },
          )
        },
        async delete(
          scope: 'user' | 'project',
          name: string,
        ): Promise<EnvelopeOf<{ deleted: boolean }>> {
          return req(
            `/api/plugins/marketplaces/${encodeURIComponent(scope)}/${encodeURIComponent(name)}`,
            { method: 'DELETE' },
          )
        },
      },
      installed: {
        async list(
          scope?: 'user' | 'project' | 'all',
        ): Promise<EnvelopeOf<{ items: PluginEntry[] }>> {
          return req('/api/plugins/installed', scope ? { query: { scope } } : undefined)
        },
        async toggle(
          scope: 'user' | 'project',
          key: string,
          enabled: boolean,
        ): Promise<EnvelopeOf<PluginEntry>> {
          return req(
            `/api/plugins/installed/${encodeURIComponent(scope)}/${encodeURIComponent(key)}`,
            { method: 'PUT', body: { enabled } },
          )
        },
        async remove(
          scope: 'user' | 'project',
          key: string,
        ): Promise<EnvelopeOf<{ deleted: boolean }>> {
          return req(
            `/api/plugins/installed/${encodeURIComponent(scope)}/${encodeURIComponent(key)}`,
            { method: 'DELETE' },
          )
        },
      },
    },

    // ── MCP servers (Sprint 21) ──────────────────────────────────────────────
    mcp: {
      servers: {
        async list(
          scope?: 'user' | 'project' | 'all',
        ): Promise<EnvelopeOf<{ items: McpServerEntry[] }>> {
          return req('/api/mcp/servers', scope ? { query: { scope } } : undefined)
        },
        async get(scope: 'user' | 'project', name: string): Promise<EnvelopeOf<McpServerEntry>> {
          return req(`/api/mcp/servers/${encodeURIComponent(scope)}/${encodeURIComponent(name)}`)
        },
        async save(
          scope: 'user' | 'project',
          name: string,
          data: Partial<McpServerEntry>,
        ): Promise<EnvelopeOf<McpServerEntry>> {
          return req(`/api/mcp/servers/${encodeURIComponent(scope)}/${encodeURIComponent(name)}`, {
            method: 'PUT',
            body: data,
          })
        },
        async delete(
          scope: 'user' | 'project',
          name: string,
        ): Promise<EnvelopeOf<{ deleted: boolean }>> {
          return req(`/api/mcp/servers/${encodeURIComponent(scope)}/${encodeURIComponent(name)}`, {
            method: 'DELETE',
          })
        },
        async status(
          scope: 'user' | 'project',
          name: string,
        ): Promise<EnvelopeOf<McpServerStatus>> {
          return req(
            `/api/mcp/servers/${encodeURIComponent(scope)}/${encodeURIComponent(name)}/status`,
          )
        },
      },
    },

    // ── Skill files (Sprint 20) ──────────────────────────────────────────────
    skills: {
      files: {
        async list(
          scope?: 'project' | 'user' | 'all',
        ): Promise<EnvelopeOf<{ items: SkillFile[] }>> {
          return req('/api/skills/files', scope ? { query: { scope } } : undefined)
        },
        async get(scope: 'project' | 'user', name: string): Promise<EnvelopeOf<SkillFile>> {
          return req(`/api/skills/files/${encodeURIComponent(scope)}/${encodeURIComponent(name)}`)
        },
        async save(
          scope: 'project' | 'user',
          name: string,
          data: Partial<SkillFile>,
        ): Promise<EnvelopeOf<SkillFile>> {
          return req(`/api/skills/files/${encodeURIComponent(scope)}/${encodeURIComponent(name)}`, {
            method: 'PUT',
            body: data,
          })
        },
        async delete(
          scope: 'project' | 'user',
          name: string,
        ): Promise<EnvelopeOf<{ deleted: boolean }>> {
          return req(`/api/skills/files/${encodeURIComponent(scope)}/${encodeURIComponent(name)}`, {
            method: 'DELETE',
          })
        },
      },
    },

    // ── Agent files (Sprint 19) ──────────────────────────────────────────────
    agents: {
      files: {
        async list(
          scope?: 'project' | 'user' | 'all',
        ): Promise<EnvelopeOf<{ items: AgentFile[] }>> {
          return req('/api/agents/files', scope ? { query: { scope } } : undefined)
        },
        async get(scope: 'project' | 'user', name: string): Promise<EnvelopeOf<AgentFile>> {
          return req(`/api/agents/files/${encodeURIComponent(scope)}/${encodeURIComponent(name)}`)
        },
        async save(
          scope: 'project' | 'user',
          name: string,
          data: Partial<AgentFile>,
        ): Promise<EnvelopeOf<AgentFile>> {
          return req(`/api/agents/files/${encodeURIComponent(scope)}/${encodeURIComponent(name)}`, {
            method: 'PUT',
            body: data,
          })
        },
        async delete(
          scope: 'project' | 'user',
          name: string,
        ): Promise<EnvelopeOf<{ deleted: boolean }>> {
          return req(`/api/agents/files/${encodeURIComponent(scope)}/${encodeURIComponent(name)}`, {
            method: 'DELETE',
          })
        },
      },
    },

    // ── Projects (Sprint 17) ─────────────────────────────────────────────────
    projects: {
      async cwds(): Promise<
        EnvelopeOf<{
          items: Array<{ cwd: string; taskCount: number; lastActivity: number | null }>
        }>
      > {
        return req('/api/projects/cwds')
      },
      async tasks(params: ProjectTasksParams): Promise<EnvelopeOf<ProjectTasksResult>> {
        return req('/api/projects/tasks', {
          query: {
            cwd: params.cwd,
            ...(params.status ? { status: params.status } : {}),
            ...(params.from != null ? { from: params.from } : {}),
            ...(params.to != null ? { to: params.to } : {}),
            ...(params.limit != null ? { limit: params.limit } : {}),
            ...(params.offset != null ? { offset: params.offset } : {}),
          } as Record<string, QueryParam | undefined>,
        })
      },
    },

    // ── Hooks management ──────────────────────────────────────────────────────
    hooks: {
      async list(
        params?: operations['listHooks']['parameters']['query'],
      ): Promise<EnvelopeOf<{ definitions: HookDefinition[]; instances: HookInstance[] }>> {
        return req('/api/hooks', { query: params as Record<string, QueryParam | undefined> })
      },
      async create(body: HookDefinitionCreate): Promise<EnvelopeOf<HookDefinition>> {
        return req('/api/hooks', { method: 'POST', body })
      },
      async update(id: string, body: HookUpdate): Promise<EnvelopeOf<HookDefinition>> {
        return req(`/api/hooks/${encodeURIComponent(id)}`, { method: 'PUT', body })
      },
      async delete(id: string, kind: 'definition' | 'instance' = 'definition'): Promise<Envelope> {
        return req(`/api/hooks/${encodeURIComponent(id)}`, { method: 'DELETE', query: { kind } })
      },
      // Sprint 9 T9-1 — Drift detection: compare DB hook_instances vs settings.json.
      // scope: 'global' | 'project' (hook Scope, not SettingsScope)
      async drift(scope: 'global' | 'project' = 'global'): Promise<EnvelopeOf<HookDriftResult>> {
        return req('/api/hooks/drift', { query: { scope } })
      },
      // Sprint 9 T9-3 — Sync: reconcile DB ↔ settings.json.
      // direction: 'db-to-file' (write DB state to file) | 'file-to-db' (rebuild DB from file)
      async sync(body: {
        scope: 'global' | 'project'
        direction: 'db-to-file' | 'file-to-db'
      }): Promise<EnvelopeOf<HookSyncResult>> {
        return req('/api/hooks/sync', { method: 'POST', body })
      },
      // Sprint 10 T10-3 — Static validate: bash -n syntax + matcher regex (NO execution).
      async validate(body: {
        script?: string
        matcher?: string
        execType?: 'script' | 'prompt' | 'agent'
      }): Promise<EnvelopeOf<HookValidateResult>> {
        return req('/api/hooks/validate', { method: 'POST', body })
      },
    },

    // ── Settings ─────────────────────────────────────────────────────────────
    settings: {
      async get(scope: SettingsScope): Promise<EnvelopeOf<SettingsPayload>> {
        return req('/api/settings', { query: { scope } })
      },
      async put(scope: SettingsScope, body: SettingsUpdate): Promise<EnvelopeOf<SettingsPayload>> {
        return req('/api/settings', { method: 'PUT', query: { scope }, body })
      },
    },

    // ── Providers ─────────────────────────────────────────────────────────────
    providers: {
      async list(scope?: ProviderScope): Promise<EnvelopeOf<ProviderProfile[]>> {
        return req('/api/providers', scope != null ? { query: { scope } } : undefined)
      },
      async create(body: ProviderProfileCreate): Promise<EnvelopeOf<ProviderProfile>> {
        return req('/api/providers', { method: 'POST', body })
      },
      async update(id: string, body: ProviderProfileUpdate): Promise<EnvelopeOf<ProviderProfile>> {
        return req(`/api/providers/${encodeURIComponent(id)}`, { method: 'PUT', body })
      },
      async delete(id: string): Promise<Envelope> {
        return req(`/api/providers/${encodeURIComponent(id)}`, { method: 'DELETE' })
      },
      async activate(id: string): Promise<EnvelopeOf<ProviderProfile>> {
        return req(`/api/providers/${encodeURIComponent(id)}/activate`, { method: 'POST' })
      },
    },

    // ── Server config ─────────────────────────────────────────────────────────
    config: {
      async get(): Promise<EnvelopeOf<ServerConfig>> {
        return req('/api/config')
      },
      async put(body: ServerConfigUpdate): Promise<EnvelopeOf<ServerConfig>> {
        return req('/api/config', { method: 'PUT', body })
      },
    },

    // ── Conversations (Sprint 36 + 36B) ──────────────────────────────────────
    conversations: {
      async list(
        project: string,
        opts?: { limit?: number; offset?: number },
      ): Promise<EnvelopeOf<{ items: ConversationSummary[]; total: number }>> {
        const query: Record<string, QueryParam | undefined> = { project }
        if (opts?.limit != null) query.limit = opts.limit
        if (opts?.offset != null) query.offset = opts.offset
        return req('/api/conversations', { query })
      },
      async get(
        project: string,
        id: string,
      ): Promise<EnvelopeOf<{ summary: ConversationSummary; messages: ConversationMessage[] }>> {
        return req(
          `/api/conversations/${encodeURIComponent(project)}/${encodeURIComponent(id)}`,
          {},
        )
      },
    },

    // ── Analytics ─────────────────────────────────────────────────────────────
    analytics: {
      async get(
        params?: operations['getAnalytics']['parameters']['query'],
      ): Promise<EnvelopeOf<AnalyticsSummary>> {
        return req('/api/analytics', { query: params as Record<string, QueryParam | undefined> })
      },
      // Sprint 24B: agent usage breakdown
      async agentUsage(params?: {
        sinceMs?: number
        untilMs?: number
      }): Promise<EnvelopeOf<{ items: AgentUsage[] }>> {
        return req('/api/analytics/agent-usage', {
          query: params as Record<string, QueryParam | undefined>,
        })
      },
      // T76-FE-6: Project breakdown endpoint (Sprint 76)
      async projects(params?: { sinceMs?: number; untilMs?: number; limit?: number }): Promise<
        EnvelopeOf<{
          projects: Array<{ path: string; tokens: number; sessions: number; toolCalls: number }>
        }>
      > {
        return req('/api/analytics/projects', {
          query: params as Record<string, QueryParam | undefined>,
        })
      },
    },
  }
}

/** Singleton client for app-wide use. Override baseUrl via makeClient(). */
export const client = makeClient()
