/**
 * SectionCard — renders a single flag section card (Sprint 84 T84-FE-2).
 * Extracted from SettingsFeatureFlags.tsx.
 * Preserves: section-{id} data-testid.
 */
import { getFieldValue } from './flag-helpers'
import { FlagToggleRow } from './FlagToggleRow'
import { FlagSliderRow } from './FlagSliderRow'
import { FlagNumberRow } from './FlagNumberRow'
import { FlagTextRow } from './FlagTextRow'
import { FlagSegmentedRow } from './FlagSegmentedRow'
import type { Section, FlagField } from './flag-config'

export interface SectionCardProps {
  section: Section
  searchQ: string
  envState: Record<string, string>
  knownState: Record<string, unknown>
  unknownState: Record<string, unknown>
  onToggle: (field: FlagField, newValue: boolean) => void
  onChange: (field: FlagField, value: string | number) => void
  getNumberError: (field: FlagField) => string | null
}

export function SectionCard({
  section,
  searchQ,
  envState,
  knownState,
  unknownState,
  onToggle,
  onChange,
  getNumberError,
}: SectionCardProps) {
  const toggleCount = section.fields
    .filter((f) => f.type === 'toggle')
    .filter((f) => getFieldValue(f, envState, knownState, unknownState)).length
  const toggleTotal = section.fields.filter((f) => f.type === 'toggle').length

  const filteredFields = section.fields.filter((field) => {
    if (!searchQ) return true
    const q = searchQ.toLowerCase()
    return field.key.toLowerCase().includes(q) || field.label.toLowerCase().includes(q)
  })

  return (
    <div
      id={`section-${section.id}`}
      data-testid={`section-${section.id}`}
      style={{
        background: 'var(--bg-2)',
        border: `1px solid ${section.dangerZone ? '#4a3a1f' : 'var(--border)'}`,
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
          background: section.dangerZone ? 'var(--warn-soft)' : 'transparent',
        }}
      >
        <h2
          style={{
            margin: 0,
            fontSize: '13px',
            fontWeight: 600,
            color: section.dangerZone ? 'var(--warn)' : 'var(--ink-0)',
          }}
        >
          {section.title}
          {section.dangerZone && (
            <span
              style={{
                marginLeft: '8px',
                padding: '1px 7px',
                fontSize: '10px',
                background: 'var(--warn-soft)',
                border: '1px solid #4a3a1f',
                borderRadius: '999px',
                color: 'var(--warn)',
                fontWeight: 500,
              }}
            >
              danger zone
            </span>
          )}
        </h2>
        <span style={{ fontSize: '10.5px', color: 'var(--ink-3)', fontFamily: 'var(--font-mono)' }}>
          {toggleCount} / {toggleTotal} on
        </span>
      </div>

      {/* Fields */}
      {filteredFields.map((field) => {
        const value = getFieldValue(field, envState, knownState, unknownState)

        if (field.type === 'toggle') {
          return (
            <FlagToggleRow
              key={field.key}
              field={field}
              value={value as boolean}
              onToggle={onToggle}
            />
          )
        }
        if (field.type === 'slider') {
          return (
            <FlagSliderRow
              key={field.key}
              field={field}
              value={value as number}
              onChange={(f, v) => onChange(f, v)}
            />
          )
        }
        if (field.type === 'number') {
          return (
            <FlagNumberRow
              key={field.key}
              field={field}
              value={value}
              error={getNumberError(field)}
              onChange={(f, v) => onChange(f, v)}
            />
          )
        }
        if (field.type === 'text') {
          return (
            <FlagTextRow
              key={field.key}
              field={field}
              value={value}
              onChange={(f, v) => onChange(f, v)}
            />
          )
        }
        if (field.type === 'segmented') {
          return (
            <FlagSegmentedRow
              key={field.key}
              field={field}
              value={value}
              onChange={(f, v) => onChange(f, v)}
            />
          )
        }
        return null
      })}
    </div>
  )
}
