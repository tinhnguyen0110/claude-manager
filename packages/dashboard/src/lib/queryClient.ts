/**
 * Singleton React Query client.
 *
 * Defaults:
 * - staleTime: 5s — we rely on SSE for real-time freshness, not polling
 * - refetchOnWindowFocus: false — SSE handles live updates
 * - retry: 1 — one retry on failure (SSE disconnects handle reconnect)
 * - gcTime: 5 min (default) — cache retained for back-nav
 */
import { QueryClient } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5_000, // 5 seconds
      refetchOnWindowFocus: false, // SSE handles freshness
      retry: 1,
      throwOnError: false, // components handle errors via isError
    },
    mutations: {
      retry: 0,
    },
  },
})

/** Query key factories for consistent cache key namespacing. */
export const qk = {
  sessions: {
    list: (opts?: Record<string, unknown>) => ['sessions', 'list', opts] as const,
    detail: (id: string) => ['sessions', 'detail', id] as const,
    tasks: (id: string) => ['sessions', id, 'tasks'] as const,
    plans: (id: string) => ['sessions', id, 'plans'] as const,
    toolCalls: (id: string) => ['sessions', id, 'tool-calls'] as const,
    timeline: (id: string) => ['sessions', id, 'timeline'] as const,
  },
  analytics: {
    global: () => ['analytics', 'global'] as const,
    filtered: (params: Record<string, unknown>) => ['analytics', 'filtered', params] as const,
    agentUsage: (params: Record<string, unknown>) => ['analytics', 'agent-usage', params] as const,
    projects: (params?: Record<string, unknown>) => ['analytics', 'projects', params] as const,
  },
  // Rules (Sprint 25C)
  rules: {
    list: () => ['rules', 'list'] as const,
  },
  // Status line config (Sprint 23)
  statusLine: {
    config: (scope?: string) => ['status-line', 'config', scope] as const,
  },
  // Plugins + marketplaces (Sprint 22)
  plugins: {
    marketplaces: (scope?: string) => ['plugins', 'marketplaces', scope] as const,
    installed: (scope?: string) => ['plugins', 'installed', scope] as const,
  },
  // MCP servers (Sprint 21)
  mcpServers: {
    list: (scope?: string) => ['mcp', 'servers', 'list', scope] as const,
    detail: (scope: string, name: string) => ['mcp', 'servers', 'detail', scope, name] as const,
    status: (scope: string, name: string) => ['mcp', 'servers', 'status', scope, name] as const,
    allStatuses: () => ['mcp', 'servers', 'status'] as const,
  },
  // Skill files (Sprint 20)
  skills: {
    list: (scope?: string) => ['skills', 'list', scope] as const,
    detail: (scope: string, name: string) => ['skills', 'detail', scope, name] as const,
  },
  // Agent files (Sprint 19)
  agents: {
    list: (scope?: string) => ['agents', 'list', scope] as const,
    detail: (scope: string, name: string) => ['agents', 'detail', scope, name] as const,
  },
  // Project tasks (Sprint 17)
  projects: {
    tasks: (params?: Record<string, unknown>) => ['projects', 'tasks', params] as const,
    cwds: () => ['projects', 'cwds'] as const,
  },
  // Provider profiles (Sprint 13B)
  providers: {
    list: (scope?: string) => ['providers', 'list', scope] as const,
  },
  // Settings screens (Sprint 11)
  settings: {
    /** Settings payload by scope ('user'|'project'|'local') */
    scope: (scope: string) => ['settings', 'payload', scope] as const,
  },
  // Hook Manager (Sprint 9)
  hooks: {
    /** All definitions + instances. opts = { scope?: 'global'|'project' } */
    list: (opts?: Record<string, unknown>) => ['hooks', 'list', opts] as const,
    /** Drift check: DB instances vs settings.json. scope = 'global'|'project' */
    drift: (scope?: string) => ['hooks', 'drift', scope] as const,
    /** settings.json hooks section. scope = 'user'|'project' (SettingsScope) */
    viewer: (scope?: string) => ['hooks', 'viewer', scope] as const,
  },
  config: () => ['config'] as const,
  health: () => ['health'] as const,
} as const
