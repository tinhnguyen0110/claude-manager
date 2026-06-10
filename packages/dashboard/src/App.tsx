import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { Shell } from './Shell'
import { Placeholder } from './pages/Placeholder'
import { Dashboard } from './pages/Dashboard'
import { Sessions } from './pages/Sessions'
import { SessionLive } from './pages/SessionLive'
import { Settings } from './pages/Settings'
import { Timeline } from './pages/Timeline'
import { Hooks } from './pages/Hooks'
import { TaskBoard } from './pages/TaskBoard'
import { Plans } from './pages/Plans'
import { Conversations } from './pages/Conversations'
import { AgentManager } from './pages/AgentManager'
import { SkillManager } from './pages/SkillManager'
import { McpServerManager } from './pages/McpServerManager'
import { PluginsManager } from './pages/PluginsManager'
import { ProvidersManager } from './pages/ProvidersManager'
import { CommandRegistryProvider } from './context/CommandRegistryContext'
import { queryClient } from './lib/queryClient'

// HookBuilder lazy-loaded — Monaco is ~3MB, only loaded on /hooks/builder
const HookBuilder = lazy(() =>
  import('./pages/HookBuilder').then((m) => ({ default: m.HookBuilder })),
)

// Sprint 11 settings screens — lazy-loaded
// SettingsApiAuth removed in Sprint 65 (merged into Providers tab)
const SettingsModel = lazy(() =>
  import('./pages/SettingsModel').then((m) => ({ default: m.SettingsModel })),
)

// Sprint 12 settings screens — lazy-loaded
const SettingsFeatureFlags = lazy(() =>
  import('./pages/SettingsFeatureFlags').then((m) => ({ default: m.SettingsFeatureFlags })),
)

// Sprint 13B provider profiles — lazy-loaded
const ProvidersPage = lazy(() =>
  import('./pages/ProvidersPage').then((m) => ({ default: m.ProvidersPage })),
)

// Sprint 23 status line config — lazy-loaded
const StatusLineConfig = lazy(() =>
  import('./pages/StatusLineConfig').then((m) => ({ default: m.StatusLineConfig })),
)

// Sprint 24 analytics — lazy-loaded
const Analytics = lazy(() => import('./pages/Analytics').then((m) => ({ default: m.Analytics })))

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <CommandRegistryProvider>
        <Shell>
          <Routes>
            {/* S01 — Dashboard (real) */}
            <Route path="/" element={<Dashboard />} />

            {/* S02 — Sessions list + Session Live (T37) */}
            <Route path="/sessions" element={<Sessions />} />
            <Route path="/sessions/:id" element={<SessionLive />} />

            {/* S03 — Session Timeline (Sprint 8 / T_40) */}
            <Route path="/timeline" element={<Timeline />} />
            <Route path="/timeline/:id" element={<Timeline />} />

            {/* S04 — Task Board (Sprint 17) */}
            <Route path="/tasks" element={<TaskBoard />} />

            {/* S05 — Plans (Sprint 18 T18-3) */}
            <Route path="/plans" element={<Plans />} />
            <Route path="/conversations" element={<Conversations />} />
            <Route path="/plans/:id" element={<Plans />} />

            {/* S06 — Hook Manager (Sprint 9) + Hook Builder (Sprint 10) */}
            <Route path="/hooks" element={<Hooks />} />
            <Route
              path="/hooks/builder"
              element={
                <Suspense
                  fallback={
                    <div style={{ padding: '18px 22px', color: 'var(--ink-3)', fontSize: '12px' }}>
                      Loading builder…
                    </div>
                  }
                >
                  <HookBuilder />
                </Suspense>
              }
            />

            {/* S07 — Agent Manager (Sprint 19 T19-3) */}
            <Route path="/agents" element={<AgentManager />} />

            {/* S08 — Skill Manager (Sprint 20 T20-3) */}
            <Route path="/skills" element={<SkillManager />} />

            {/* S09 — MCP Manager (Sprint 21 T21-3) */}
            <Route path="/mcp" element={<McpServerManager />} />

            {/* S10 — Claude Settings (placeholder) */}
            <Route
              path="/cc-settings"
              element={<Placeholder title="Claude Settings" screenId="S10" />}
            />

            {/* S10a — API & Auth retired in Sprint 65; redirect to Providers tab */}
            <Route path="/settings/api-auth" element={<Navigate to="/providers" replace />} />

            {/* S10c — Feature Flags (Sprint 12 T12-1, lazy-loaded) */}
            <Route
              path="/settings/feature-flags"
              element={
                <Suspense
                  fallback={
                    <div style={{ padding: '18px 22px', color: 'var(--ink-3)', fontSize: '12px' }}>
                      Loading…
                    </div>
                  }
                >
                  <SettingsFeatureFlags />
                </Suspense>
              }
            />

            {/* S10b — Model Configuration (Sprint 11 T11-2, lazy-loaded) */}
            <Route
              path="/settings/model"
              element={
                <Suspense
                  fallback={
                    <div style={{ padding: '18px 22px', color: 'var(--ink-3)', fontSize: '12px' }}>
                      Loading…
                    </div>
                  }
                >
                  <SettingsModel />
                </Suspense>
              }
            />

            {/* S11 — Analytics (Sprint 24 T24-2+T24-3) */}
            <Route
              path="/analytics"
              element={
                <Suspense
                  fallback={
                    <div style={{ padding: '18px 22px', color: 'var(--ink-3)', fontSize: '12px' }}>
                      Loading…
                    </div>
                  }
                >
                  <Analytics />
                </Suspense>
              }
            />

            {/* S13 — CCM Settings (Sprint 8 / T_41) */}
            <Route path="/ccm-config" element={<Settings />} />

            {/* S17 — Plugin Manager (Sprint 22 T22-3) */}
            <Route path="/plugins" element={<PluginsManager />} />

            {/* S18 — Status Line Config (Sprint 23 T23-3) */}
            <Route
              path="/status-line"
              element={
                <Suspense
                  fallback={
                    <div style={{ padding: '18px 22px', color: 'var(--ink-3)', fontSize: '12px' }}>
                      Loading…
                    </div>
                  }
                >
                  <StatusLineConfig />
                </Suspense>
              }
            />

            {/* S19 — Provider Config (Sprint 13B, lazy-loaded) */}
            <Route
              path="/settings/providers"
              element={
                <Suspense
                  fallback={
                    <div style={{ padding: '18px 22px', color: 'var(--ink-3)', fontSize: '12px' }}>
                      Loading…
                    </div>
                  }
                >
                  <ProvidersPage />
                </Suspense>
              }
            />
            <Route path="/providers" element={<ProvidersManager />} />

            {/* Catch-all */}
            <Route path="*" element={<Placeholder title="Not Found" screenId="404" />} />
          </Routes>
        </Shell>
      </CommandRegistryProvider>
      {/* React Query DevTools — dev only, tree-shaken in production */}
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
  )
}
