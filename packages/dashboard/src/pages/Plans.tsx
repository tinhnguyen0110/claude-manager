/**
 * Plans — PlanPicker + PlanViewer (Sprint 18 T18-3).
 * Sprint 55 T55-1..3: refactored from 695 LOC into thin orchestrator.
 *
 * Routes:
 *   /plans → PlanPicker: list sessions that have ≥1 plan
 *   /plans/:sessionId → PlanViewer: show all plans for that session
 *
 * XSS SECURITY: see plans/markdown-renderer.tsx — NEVER dangerouslySetInnerHTML.
 *
 * Sub-components: packages/dashboard/src/pages/plans/
 *   PlanPicker.tsx, PlanViewer.tsx, PlanCard.tsx,
 *   markdown-renderer.tsx, plan-format.ts
 */
import { useParams } from 'react-router-dom'

// ─── Sub-component imports ────────────────────────────────────────────────────
export { PlanPicker } from './plans/PlanPicker'
export { PlanViewer } from './plans/PlanViewer'
export { MarkdownRenderer } from './plans/markdown-renderer'

// ─── Route entry ──────────────────────────────────────────────────────────────

import { PlanPicker } from './plans/PlanPicker'
import { PlanViewer } from './plans/PlanViewer'

export function Plans() {
  const { id } = useParams<{ id?: string }>()
  if (id == null || id.length === 0) return <PlanPicker />
  return <PlanViewer />
}
