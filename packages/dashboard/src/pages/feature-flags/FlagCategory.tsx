/**
 * FlagCategory — category card with "X of Y on" subtitle (Sprint 62 T62-3).
 * Renders a section with its flags. Shows count badge + optional Reset button.
 */
import type { Section, FlagField } from './flag-config'
import { FlagCard } from './FlagCard'

export interface FlagCategoryProps {
  section: Section
  values: Record<string, string | boolean | number | undefined>
  onChange: (key: string, value: string | boolean | number) => void
  onDangerousToggle?: (field: FlagField, newValue: boolean) => void
  onResetCategory?: (sectionId: string) => void
  /** If provided, only fields matching this search are shown */
  searchQ?: string
}

function isFlagEnabled(value: string | boolean | number | undefined, field: FlagField): boolean {
  if (field.type !== 'toggle') return false
  return value === true || value === 'true' || value === '1'
}

function matchesSearch(field: FlagField, q: string): boolean {
  if (!q) return true
  const lower = q.toLowerCase()
  return field.key.toLowerCase().includes(lower) || field.label.toLowerCase().includes(lower)
}

export function FlagCategory({
  section,
  values,
  onChange,
  onDangerousToggle,
  onResetCategory,
  searchQ,
}: FlagCategoryProps) {
  const toggleFields = section.fields.filter((f) => f.type === 'toggle')
  const enabledCount = toggleFields.filter((f) => isFlagEnabled(values[f.key], f)).length
  const totalToggles = toggleFields.length

  const visibleFields = searchQ
    ? section.fields.filter((f) => matchesSearch(f, searchQ))
    : section.fields

  if (visibleFields.length === 0) return null

  return (
    <section
      id={section.id}
      data-testid={`section-${section.id}`}
      style={{
        background: 'var(--bg-2)',
        border: section.dangerZone ? '1px solid #4a262a' : '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
        overflow: 'hidden',
      }}
    >
      {/* Section header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 14px',
          borderBottom: '1px solid var(--border)',
          background: section.dangerZone ? 'var(--err-soft)' : 'var(--bg-2)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <h2
            style={{
              margin: 0,
              fontSize: '12.5px',
              fontWeight: 700,
              color: section.dangerZone ? 'var(--err)' : 'var(--ink-1)',
            }}
          >
            {section.title}
          </h2>
          {totalToggles > 0 && (
            <span
              data-testid={`section-count-${section.id}`}
              style={{
                padding: '1px 6px',
                fontSize: '10px',
                background: enabledCount > 0 ? 'var(--ok-soft)' : 'var(--bg-3)',
                border: `1px solid ${enabledCount > 0 ? '#2a4a2c' : 'var(--border)'}`,
                borderRadius: '999px',
                color: enabledCount > 0 ? 'var(--ok)' : 'var(--ink-3)',
                fontFamily: 'var(--font-mono)',
              }}
            >
              {enabledCount} of {totalToggles} on
            </span>
          )}
        </div>
        {/* T62-5: Per-category Reset */}
        {onResetCategory && (
          <button
            data-testid={`reset-category-${section.id}`}
            onClick={() => onResetCategory(section.id)}
            style={{
              padding: '2px 8px',
              fontSize: '10.5px',
              background: 'transparent',
              color: 'var(--ink-3)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
            }}
          >
            Reset to defaults
          </button>
        )}
      </div>

      {/* Flags */}
      <div
        style={{
          padding: '10px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
        }}
      >
        {visibleFields.map((field) => (
          <FlagCard
            key={field.key}
            field={field}
            value={values[field.key]}
            onChange={onChange}
            {...(onDangerousToggle != null ? { onDangerousToggle } : {})}
          />
        ))}
      </div>
    </section>
  )
}
