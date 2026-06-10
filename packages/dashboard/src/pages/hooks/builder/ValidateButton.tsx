/**
 * ValidateButton — script lint/regex validate button (Sprint 56B T56B-2 extraction).
 * Extracted verbatim from HookBuilder.tsx. All testids preserved.
 */
import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { client, CcmOfflineError, type ValidateIssue } from '../../../api/client'
import type { ExecType } from './buildHookConfig'

export interface ValidateButtonProps {
  script: string
  matcher: string
  execType: ExecType
}

export function ValidateButton({ script, matcher, execType }: ValidateButtonProps) {
  const [result, setResult] = useState<{ ok: boolean; issues: ValidateIssue[] } | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Map UI ExecType to API-accepted types (command maps to script for validation purposes)
  const apiExecType: 'script' | 'prompt' | 'agent' | undefined =
    execType === 'command' || execType === 'script'
      ? 'script'
      : execType === 'prompt' || execType === 'agent'
        ? execType
        : undefined

  const mutation = useMutation({
    mutationFn: async () => {
      setError(null)
      const res = await client.hooks.validate({
        ...(execType === 'script' || execType === 'command' ? { script } : {}),
        ...(matcher ? { matcher } : {}),
        ...(apiExecType != null ? { execType: apiExecType } : {}),
      })
      return res.data
    },
    onSuccess: (data) => setResult(data),
    onError: (err) => {
      if (err instanceof CcmOfflineError) {
        setError('CCM server unreachable.')
      } else {
        setError(err instanceof Error ? err.message : 'Validate failed.')
      }
    },
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <button
          data-testid="validate-btn"
          onClick={() => mutation.mutate()}
          disabled={mutation.isPending}
          style={{
            padding: '5px 14px',
            fontSize: '12px',
            background: 'var(--bg-3)',
            color: 'var(--ink-1)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            cursor: mutation.isPending ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          {mutation.isPending ? 'Validating…' : '✓ Validate (lint only)'}
        </button>
        {result != null && (
          <span
            data-testid="validate-result"
            style={{
              fontSize: '12px',
              color: result.ok ? 'var(--ok)' : 'var(--err)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            {result.ok
              ? '✓ Valid'
              : `✗ ${result.issues.filter((i) => i.severity === 'error').length} error(s)`}
          </span>
        )}
      </div>

      {/* Sandbox notice (REQUIRED per Sprint 10 kickoff) */}
      <div
        style={{
          fontSize: '11px',
          color: 'var(--ink-3)',
          fontStyle: 'italic',
          padding: '6px 10px',
          background: 'var(--bg-1)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-2)',
        }}
      >
        ⚠ Sandboxed exec coming Sprint 14 (Distribution). Test scripts in your shell to verify
        behavior.
      </div>

      {result != null && result.issues.length > 0 && (
        <div
          data-testid="validate-issues"
          style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}
        >
          {result.issues.map((issue, i) => (
            <div
              key={i}
              data-testid={`validate-issue-${i}`}
              style={{
                padding: '5px 10px',
                background: issue.severity === 'error' ? 'var(--err-soft)' : 'var(--warn-soft)',
                border: `1px solid ${issue.severity === 'error' ? '#4a262a' : '#4a3a1f'}`,
                borderRadius: 'var(--r-2)',
                fontSize: '11.5px',
                fontFamily: 'var(--font-mono)',
                color: issue.severity === 'error' ? 'var(--err)' : 'var(--warn)',
              }}
            >
              {issue.line != null ? `L${issue.line}: ` : ''}
              {issue.kind === 'security' ? '⚠ ' : ''}
              {issue.message}
            </div>
          ))}
        </div>
      )}

      {error != null && (
        <div
          data-testid="validate-error"
          style={{ fontSize: '12px', color: 'var(--err)', fontFamily: 'var(--font-mono)' }}
        >
          {error}
        </div>
      )}
    </div>
  )
}
