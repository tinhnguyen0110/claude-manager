/**
 * ProviderListItem — single profile row in the left column (Sprint 66 T66-2).
 * T66-7: active profile has distinct left border + bold name.
 * Preserves: profile-card-{id}, active-{id} testids.
 */
import type { ProviderProfile } from '../../api/client'
import { getProviderTypeColor } from './provider-format'

function Pill({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <span
      style={{
        padding: '1px 6px',
        fontSize: '10px',
        fontFamily: 'var(--font-mono)',
        background: 'var(--bg-3)',
        border: '1px solid var(--border)',
        color: 'var(--ink-2)',
        borderRadius: 'var(--r-2)',
        ...style,
      }}
    >
      {children}
    </span>
  )
}

export interface ProviderListItemProps {
  profile: ProviderProfile
  first: boolean
  selected: boolean
  onClick: () => void
}

export function ProviderListItem({ profile, first, selected, onClick }: ProviderListItemProps) {
  const sonnetModel = profile.modelMappings?.['sonnet']
  const typeColor = getProviderTypeColor(profile.providerType)

  return (
    <div
      onClick={onClick}
      data-testid={`profile-card-${profile.id}`}
      style={{
        padding: '11px 12px',
        borderTop: first ? 'none' : '1px solid var(--border-soft)',
        background: selected ? 'var(--bg-3)' : 'transparent',
        // T66-7: active profile — accent left border
        borderLeft: profile.isActive
          ? '3px solid var(--accent)'
          : selected
            ? '3px solid var(--border-strong)'
            : '3px solid transparent',
        cursor: 'pointer',
        transition: 'background 80ms',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
        {/* T66-7: active profile bold name */}
        <span
          data-testid={profile.isActive ? `provider-active` : undefined}
          style={{
            fontWeight: profile.isActive ? 700 : 600,
            fontSize: '12.5px',
            color: profile.isActive ? 'var(--ink-0)' : 'var(--ink-1)',
          }}
        >
          {profile.name}
        </span>
        {profile.isActive && (
          <span
            data-testid={`active-${profile.id}`}
            style={{
              marginLeft: 'auto',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '1px 6px',
              fontSize: '10px',
              fontFamily: 'var(--font-mono)',
              background: 'var(--ok-soft)',
              border: '1px solid #2a4a2c',
              color: 'var(--ok)',
              borderRadius: '999px',
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: 'var(--ok)',
                display: 'inline-block',
              }}
            />
            active
          </span>
        )}
      </div>
      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
        <Pill style={{ color: typeColor, borderColor: `${typeColor}40` }}>
          {profile.providerType}
        </Pill>
        <Pill>{profile.scope}</Pill>
        {sonnetModel && <Pill style={{ marginLeft: 'auto' }}>{sonnetModel.slice(0, 18)}</Pill>}
      </div>
    </div>
  )
}
