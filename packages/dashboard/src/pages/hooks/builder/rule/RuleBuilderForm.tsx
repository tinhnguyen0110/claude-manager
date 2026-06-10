/**
 * RuleBuilderForm — edit form + bash preview panel (Sprint 56B T56B-9 extraction).
 * Extracted from RuleBuilder.tsx. Handles one rule's edit UI.
 */
import type { Rule, RuleCondition, RuleAction } from '../../../../api/client'
import { ACTIONS, newLeaf } from './rule-types'
import { actionColor, actionBg } from './rule-format'
import { ConditionEditor } from './ConditionEditor'
import { RootConditionTypeSelector } from './RootConditionTypeSelector'

export interface RuleBuilderFormProps {
  editRule: Rule
  saveBanner: { kind: 'success' | 'error'; msg: string } | null
  previewScript: string
  previewLoading: boolean
  testPayload: string
  testPayloadError: string | null
  testResult: { matched: boolean; action: string; reason?: string } | null
  isSaving: boolean
  isEmptyCondition: boolean
  onClose: () => void
  onConditionChange: (c: RuleCondition) => void
  onIdChange: (id: string) => void
  onActionChange: (a: RuleAction) => void
  onReasonChange: (r: string) => void
  onSave: () => void
  onTestPayloadChange: (v: string) => void
  onEvaluate: () => void
}

export function RuleBuilderForm({
  editRule,
  saveBanner,
  previewScript,
  previewLoading,
  testPayload,
  testPayloadError,
  testResult,
  isSaving,
  isEmptyCondition,
  onClose,
  onConditionChange,
  onIdChange,
  onActionChange,
  onReasonChange,
  onSave,
  onTestPayloadChange,
  onEvaluate,
}: RuleBuilderFormProps) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '1fr 340px',
        gap: '14px',
        alignItems: 'start',
      }}
    >
      {/* Left: form */}
      <div
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-3)',
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0, fontSize: '13px', fontWeight: 600 }}>
            {editRule.id.startsWith('rule-') ? 'New rule' : `Edit: ${editRule.id}`}
          </h3>
          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--ink-3)',
              cursor: 'pointer',
              fontSize: '16px',
            }}
          >
            ✕
          </button>
        </div>

        {saveBanner && (
          <div
            style={{
              padding: '8px 10px',
              background: saveBanner.kind === 'success' ? 'var(--ok-soft)' : 'var(--err-soft)',
              border: `1px solid ${saveBanner.kind === 'success' ? '#2a4a2c' : 'var(--err)'}`,
              borderRadius: 'var(--r-2)',
              fontSize: '12px',
              color: saveBanner.kind === 'success' ? 'var(--ok)' : 'var(--err)',
            }}
          >
            {saveBanner.kind === 'success' ? '✓' : '✕'} {saveBanner.msg}
          </div>
        )}

        {/* ID */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}>ID</label>
          <input
            data-testid="rule-id-input"
            type="text"
            value={editRule.id}
            onChange={(e) => onIdChange(e.target.value)}
            style={{
              padding: '6px 10px',
              fontSize: '12px',
              fontFamily: 'var(--font-mono)',
              background: 'var(--bg-1)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              color: 'var(--ink-0)',
            }}
          />
        </div>

        {/* Action */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}>
            Action
          </label>
          <div style={{ display: 'flex', gap: '10px' }} role="radiogroup" aria-label="Rule action">
            {ACTIONS.map((a) => (
              <label
                key={a}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  cursor: 'pointer',
                  fontSize: '12.5px',
                }}
              >
                <input
                  type="radio"
                  name="rule-action"
                  data-testid={`action-radio-${a}`}
                  value={a}
                  checked={editRule.action === a}
                  onChange={() => onActionChange(a)}
                  style={{ accentColor: actionColor(a) }}
                />
                <span style={{ color: actionColor(a), fontWeight: 500 }}>{a}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Reason */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}>
            Reason <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(optional)</span>
          </label>
          <textarea
            data-testid="rule-reason-input"
            value={editRule.reason ?? ''}
            onChange={(e) => onReasonChange(e.target.value)}
            rows={2}
            placeholder="Why this rule exists…"
            style={{
              padding: '6px 10px',
              fontSize: '12px',
              background: 'var(--bg-1)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              color: 'var(--ink-0)',
              resize: 'vertical',
              fontFamily: 'inherit',
            }}
          />
        </div>

        {/* Condition builder */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <label style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}>
            Condition
          </label>
          {isEmptyCondition && (
            <div
              style={{
                padding: '6px 10px',
                background: 'var(--warn-soft)',
                border: '1px solid #4a3a1f',
                borderRadius: 'var(--r-2)',
                fontSize: '11px',
                color: 'var(--warn)',
              }}
            >
              ⚠ Empty condition — rule will always {editRule.action}
            </div>
          )}
          <RootConditionTypeSelector condition={editRule.condition} onChange={onConditionChange} />
          <ConditionEditor condition={editRule.condition} onChange={onConditionChange} />
        </div>

        {/* Save */}
        <button
          data-testid="save-rule-btn"
          onClick={onSave}
          disabled={isSaving}
          style={{
            padding: '7px 18px',
            fontSize: '12.5px',
            fontWeight: 600,
            background: 'var(--accent)',
            color: '#1a0d07',
            border: '1px solid var(--accent-deep)',
            borderRadius: 'var(--r-2)',
            cursor: isSaving ? 'not-allowed' : 'pointer',
            alignSelf: 'flex-start',
          }}
        >
          {isSaving ? 'Saving…' : 'Save rule'}
        </button>

        {/* Test panel */}
        <div
          style={{
            borderTop: '1px solid var(--border)',
            paddingTop: '12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ink-0)' }}>Test panel</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <label style={{ fontSize: '11px', color: 'var(--ink-3)' }}>Sample payload (JSON)</label>
            <textarea
              data-testid="test-payload-input"
              value={testPayload}
              onChange={(e) => onTestPayloadChange(e.target.value)}
              rows={3}
              style={{
                padding: '6px 10px',
                fontSize: '11.5px',
                fontFamily: 'var(--font-mono)',
                background: 'var(--bg-1)',
                border: `1px solid ${testPayloadError ? 'var(--err)' : 'var(--border-strong)'}`,
                borderRadius: 'var(--r-2)',
                color: 'var(--ink-0)',
                resize: 'vertical',
              }}
            />
            {testPayloadError && (
              <span style={{ fontSize: '11px', color: 'var(--err)' }}>{testPayloadError}</span>
            )}
          </div>
          <button
            data-testid="evaluate-btn"
            onClick={onEvaluate}
            style={{
              padding: '5px 14px',
              fontSize: '12px',
              background: 'var(--bg-3)',
              color: 'var(--ink-1)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
              alignSelf: 'flex-start',
            }}
          >
            Evaluate
          </button>
          {testResult && (
            <div
              data-testid="test-result"
              style={{
                padding: '10px 12px',
                background: testResult.matched
                  ? actionBg(testResult.action as RuleAction)
                  : 'var(--bg-3)',
                border: `1px solid ${testResult.matched ? actionColor(testResult.action as RuleAction) : 'var(--border)'}`,
                borderRadius: 'var(--r-2)',
                fontSize: '12px',
                fontFamily: 'var(--font-mono)',
              }}
            >
              <div>
                <span style={{ color: 'var(--ink-3)' }}>matched:</span>{' '}
                <strong style={{ color: testResult.matched ? 'var(--ok)' : 'var(--ink-2)' }}>
                  {String(testResult.matched)}
                </strong>
              </div>
              <div>
                <span style={{ color: 'var(--ink-3)' }}>action:</span>{' '}
                <strong style={{ color: actionColor(testResult.action as RuleAction) }}>
                  {testResult.action}
                </strong>
              </div>
              {testResult.reason && (
                <div>
                  <span style={{ color: 'var(--ink-3)' }}>reason:</span> {testResult.reason}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right: bash preview */}
      <div
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-3)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            padding: '10px 14px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ink-0)' }}>
            Bash preview
          </span>
          {previewLoading && (
            <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>updating…</span>
          )}
        </div>
        <pre
          data-testid="bash-preview"
          style={{
            margin: 0,
            padding: '12px 14px',
            fontFamily: 'var(--font-mono)',
            fontSize: '11.5px',
            color: 'var(--ink-2)',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-all',
            minHeight: '120px',
            background: 'var(--bg-1)',
          }}
        >
          {previewScript || '# Bash preview will appear here as you edit the rule…'}
        </pre>
      </div>
    </div>
  )
}
