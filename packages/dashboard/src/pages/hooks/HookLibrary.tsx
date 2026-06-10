/**
 * HookLibrary — card grid of built-in hook templates (Sprint 9 T9-2).
 *
 * 5 templates: 4 Block/Protect (Tier 1) + 1 SessionStart marker.
 * Each card shows: name, badge, event, matcher, 1-line description + Install button.
 * Clicking Install → opens InstallDialog for scope selection + confirm.
 *
 * All templates show "(Sprint 25 enforcement pending)" — honest signal that
 * block/protect decisions don't execute until Sprint 25 Rule Engine.
 */
import { useState } from 'react'
import { HOOK_TEMPLATES, type HookTemplate } from './HOOK_TEMPLATES'
import { InstallDialog } from './InstallDialog'

// ─── Copy command button (T56A-8) ─────────────────────────────────────────────

function CopyTemplateCommandButton({
  command,
  templateId,
}: {
  command?: string
  templateId: string
}) {
  const [copied, setCopied] = useState(false)
  const cmd = command ?? ''
  if (!cmd) return null
  function handleCopy() {
    const feedback = () => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
    if (navigator.clipboard) {
      navigator.clipboard.writeText(cmd).then(feedback).catch(feedback)
    } else {
      feedback()
    }
  }
  return (
    <button
      data-testid={`hook-copy-command-${templateId}`}
      onClick={handleCopy}
      title={copied ? 'Copied!' : `Copy: ${cmd}`}
      style={{
        padding: '2px 7px',
        fontSize: '10.5px',
        background: copied ? 'var(--ok-soft)' : 'transparent',
        color: copied ? 'var(--ok)' : 'var(--ink-3)',
        border: `1px solid ${copied ? '#2a4a2c' : 'transparent'}`,
        borderRadius: 'var(--r-1)',
        cursor: 'pointer',
        fontFamily: 'var(--font-mono)',
      }}
    >
      {copied ? '✓' : '⎘'}
    </button>
  )
}

// ─── Template card ────────────────────────────────────────────────────────────

function LibraryCard({ template, isInUse = false }: { template: HookTemplate; isInUse?: boolean }) {
  const [installing, setInstalling] = useState(false)

  const badgeColor =
    template.badge === 'Block/Protect'
      ? { bg: 'var(--err-soft)', border: '#4a262a', text: 'var(--err)' }
      : {
          bg: 'var(--info-soft, var(--bg-3))',
          border: 'var(--border-strong)',
          text: 'var(--info, var(--ink-2))',
        }

  return (
    <>
      <div
        data-testid={`hook-library-card-${template.id}`}
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-3)',
          padding: '14px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
        }}
      >
        {/* T56A-5: "In use" badge when this template is already installed */}
        {isInUse && (
          <span
            data-testid="hook-template-in-use"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '1px 7px',
              fontSize: '10.5px',
              background: 'var(--ok-soft)',
              border: '1px solid #2a4a2c',
              borderRadius: '999px',
              color: 'var(--ok)',
              fontWeight: 500,
              alignSelf: 'flex-start',
            }}
          >
            ✓ In use
          </span>
        )}

        {/* Badge */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span
            style={{
              padding: '1px 7px',
              fontSize: '10.5px',
              fontWeight: 500,
              background: badgeColor.bg,
              border: `1px solid ${badgeColor.border}`,
              borderRadius: '999px',
              color: badgeColor.text,
            }}
          >
            {template.badge}
          </span>
          <span
            style={{
              padding: '1px 7px',
              fontSize: '10px',
              background: 'var(--bg-3)',
              border: '1px solid var(--border)',
              borderRadius: '999px',
              color: 'var(--ink-3)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            {template.triggerEvent}
          </span>
        </div>

        {/* Name + description */}
        <div>
          <div
            style={{
              fontWeight: 600,
              fontSize: '13px',
              color: 'var(--ink-0)',
              marginBottom: '2px',
            }}
          >
            {template.name}
          </div>
          <div style={{ fontSize: '12px', color: 'var(--ink-2)', lineHeight: 1.4 }}>
            {template.description}
          </div>
        </div>

        {/* Matcher */}
        <div
          style={{
            fontSize: '11px',
            fontFamily: 'var(--font-mono)',
            color: 'var(--ink-3)',
          }}
        >
          matcher: <span style={{ color: 'var(--ink-2)' }}>{template.triggerMatcher}</span>
        </div>

        {/* Sprint 25 notice */}
        <div style={{ fontSize: '10.5px', color: 'var(--ink-3)', fontStyle: 'italic' }}>
          Sprint 25 enforcement pending
        </div>

        {/* Install button + copy command */}
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center', marginTop: '2px' }}>
          <button
            data-testid={`hook-library-install-${template.id}`}
            onClick={() => setInstalling(true)}
            style={{
              flex: 1,
              padding: '5px 0',
              fontSize: '12px',
              background: 'var(--bg-3)',
              color: 'var(--ink-1)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
              fontWeight: 500,
              transition: 'background 120ms',
            }}
            onMouseEnter={(e) => {
              ;(e.currentTarget as HTMLButtonElement).style.background = 'var(--bg-4)'
            }}
            onMouseLeave={(e) => {
              ;(e.currentTarget as HTMLButtonElement).style.background = 'var(--bg-3)'
            }}
          >
            + Install
          </button>
          {/* T56A-8: Copy command if template has a command */}
          {'command' in template.definitionCreate &&
            typeof (template.definitionCreate as Record<string, unknown>)['command'] ===
              'string' && (
              <CopyTemplateCommandButton
                command={
                  (template.definitionCreate as Record<string, unknown>)['command'] as string
                }
                templateId={template.id}
              />
            )}
        </div>
      </div>

      {installing && <InstallDialog template={template} onClose={() => setInstalling(false)} />}
    </>
  )
}

// ─── Library section ──────────────────────────────────────────────────────────

export interface HookLibraryProps {
  'data-testid'?: string
  /** Set of installed hook definition names — for T56A-5 "In use" badge */
  installedNames?: Set<string>
}

export function HookLibrary({ 'data-testid': testId, installedNames }: HookLibraryProps) {
  return (
    <section data-testid={testId ?? 'hook-library'} aria-label="Hook library">
      {/* Section header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          marginBottom: '10px',
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: '13px', fontWeight: 600, color: 'var(--ink-0)' }}>
            Hook library
          </h2>
          <p style={{ margin: '2px 0 0', fontSize: '11.5px', color: 'var(--ink-3)' }}>
            1-click install from built-in templates. Tier 1 block/protect enforcement active Sprint
            25.
          </p>
        </div>
      </div>

      {/* Card grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
          gap: '10px',
        }}
      >
        {HOOK_TEMPLATES.map((t: HookTemplate) => (
          <LibraryCard
            key={t.id}
            template={t}
            isInUse={installedNames?.has(t.definitionCreate.name) ?? false}
          />
        ))}
      </div>
    </section>
  )
}
