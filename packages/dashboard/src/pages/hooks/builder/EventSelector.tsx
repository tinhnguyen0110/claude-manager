/**
 * EventSelector — Step 1: which event triggers this hook (Sprint 56B T56B-2 extraction).
 * Sprint 61A T61A-2: Group 28 events by category.
 */
import { HOOK_EVENTS, HOOK_EVENT_CATEGORIES, type HookEvent } from './buildHookConfig'

export interface EventSelectorProps {
  event: HookEvent
  onChange: (e: HookEvent) => void
}

const CATEGORY_LABELS: Record<string, string> = {
  Lifecycle: '⏺ Lifecycle',
  UserInput: '✏ User Input',
  Tool: '🔧 Tool',
  Permission: '🔒 Permission',
  Subagent: '🤖 Subagent',
  Notification: '🔔 Notification',
  Config: '⚙ Config',
  Filesystem: '📁 Filesystem',
  Compact: '🗜 Compact',
  MCP: '🔌 MCP',
}

export function EventSelector({ event, onChange }: EventSelectorProps) {
  return (
    <section data-testid="step-event">
      <h2 style={{ margin: '0 0 12px', fontSize: '14px', fontWeight: 600 }}>
        Which event triggers this hook?
      </h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {HOOK_EVENT_CATEGORIES.map((category) => {
          const categoryEvents = HOOK_EVENTS.filter((e) => e.category === category)
          if (categoryEvents.length === 0) return null
          return (
            <div key={category} data-testid={`event-category-${category.toLowerCase()}`}>
              <div
                style={{
                  fontSize: '10.5px',
                  fontWeight: 700,
                  color: 'var(--ink-3)',
                  textTransform: 'uppercase',
                  letterSpacing: '.07em',
                  marginBottom: '6px',
                  paddingLeft: '2px',
                }}
              >
                {CATEGORY_LABELS[category] ?? category}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {categoryEvents.map((e) => (
                  <label
                    key={e.value}
                    data-testid={`event-option-${e.value.toLowerCase()}`}
                    style={{
                      display: 'flex',
                      gap: '10px',
                      padding: '8px 12px',
                      background: event === e.value ? 'var(--bg-3)' : 'var(--bg-1)',
                      border: `1px solid ${event === e.value ? 'var(--accent-line, var(--border-strong))' : 'var(--border)'}`,
                      borderRadius: 'var(--r-2)',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="radio"
                      name="event"
                      value={e.value}
                      checked={event === e.value}
                      onChange={() => onChange(e.value)}
                      style={{ marginTop: '2px', flexShrink: 0 }}
                    />
                    <div>
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: '12px',
                          fontFamily: 'var(--font-mono)',
                        }}
                      >
                        {e.label}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--ink-2)', marginTop: '1px' }}>
                        {e.description}
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
