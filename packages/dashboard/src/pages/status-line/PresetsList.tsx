/**
 * PresetsList — preset buttons for status line commands (Sprint 64 T64-4).
 * Clicking a preset populates the command field.
 * Confirms before overwriting if existing command differs.
 */
import { STATUSLINE_PRESETS } from './statusline-presets'

export interface PresetsListProps {
  currentCommand: string
  onSelect: (command: string) => void
}

export function PresetsList({ currentCommand, onSelect }: PresetsListProps) {
  function handlePreset(preset: (typeof STATUSLINE_PRESETS)[number]) {
    if (!preset.command) return
    if (currentCommand && currentCommand !== preset.command) {
      // Confirm before overwriting
      const confirmed = window.confirm(
        `Replace current command with "${preset.label}" preset?\n\nCurrent: ${currentCommand}`,
      )
      if (!confirmed) return
    }
    onSelect(preset.command)
  }

  return (
    <div
      data-testid="statusline-presets-list"
      style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}
    >
      <div
        style={{
          fontSize: '11px',
          fontWeight: 600,
          color: 'var(--ink-3)',
          textTransform: 'uppercase',
          letterSpacing: '.06em',
          marginBottom: '2px',
        }}
      >
        Presets
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        {STATUSLINE_PRESETS.map((preset) => (
          <button
            key={preset.name}
            data-testid={`statusline-preset-${preset.name}`}
            onClick={() => handlePreset(preset)}
            title={preset.description}
            style={{
              padding: '4px 10px',
              fontSize: '10.5px',
              background: currentCommand === preset.command ? 'var(--accent-soft)' : 'var(--bg-3)',
              color: currentCommand === preset.command ? 'var(--accent)' : 'var(--ink-2)',
              border: `1px solid ${currentCommand === preset.command ? 'var(--accent-line)' : 'var(--border-strong)'}`,
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
              fontFamily: 'var(--font-mono)',
              transition: 'background 120ms',
            }}
          >
            {preset.label}
          </button>
        ))}
      </div>
    </div>
  )
}
