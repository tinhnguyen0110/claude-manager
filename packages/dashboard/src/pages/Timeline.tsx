/**
 * Timeline — Screen 3 (S03). Routes: /timeline + /timeline/:id
 *
 * Sprint 8 / T_40. Retrospective replay of a single session.
 * Sprint 53A T53A-1..3: refactored from 859 LOC monolith into thin orchestrator.
 *
 * Without :id  → TimelinePicker (session list)
 * With :id     → TimelineView (chart + tool bars + scrubber + feed + sidebar)
 *
 * Sub-components: packages/dashboard/src/pages/timeline/
 *   TimelinePicker.tsx, TimelineView.tsx, TimelineChart.tsx,
 *   TimelineScrubber.tsx, TimelineFeed.tsx, TimelineToolBreakdown.tsx,
 *   TimelineToolBars.tsx, timeline-format.ts, useTimelineState.ts
 */
import { useParams } from 'react-router-dom'
import { TimelinePicker } from './timeline/TimelinePicker'
import { TimelineView } from './timeline/TimelineView'

export function Timeline() {
  const { id } = useParams<{ id?: string }>()
  if (id == null || id.length === 0) return <TimelinePicker />
  return <TimelineView sessionId={id} />
}
