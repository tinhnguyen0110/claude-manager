/**
 * RuleBuilder — Sprint 25C T25C-1.
 * Sprint 56B T56B-10: refactored from 953 LOC to thin orchestrator.
 *
 * Rendered as a sub-section within the /hooks page.
 * Sub-components: pages/hooks/builder/rule/
 *   RuleBuilderForm.tsx, ConditionEditor.tsx, RootConditionTypeSelector.tsx,
 *   rule-types.ts, rule-format.ts
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { client, type Rule, type RuleCondition, type RuleAction } from '../api/client'
import { qk } from '../lib/queryClient'
import { newRule, newLeaf, ACTIONS } from './hooks/builder/rule/rule-types'
import { conditionSummary, actionColor, actionBg } from './hooks/builder/rule/rule-format'
import { RuleBuilderForm } from './hooks/builder/rule/RuleBuilderForm'

export function RuleBuilder() {
  const qc = useQueryClient()
  const [editRule, setEditRule] = useState<Rule | null>(null)
  const [testPayload, setTestPayload] = useState(
    '{"tool_name":"Bash","input":{"command":"rm -rf /"}}',
  )
  const [testPayloadError, setTestPayloadError] = useState<string | null>(null)
  const [testResult, setTestResult] = useState<{
    matched: boolean
    action: string
    reason?: string
  } | null>(null)
  const [previewScript, setPreviewScript] = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)
  const [saveBanner, setSaveBanner] = useState<{ kind: 'success' | 'error'; msg: string } | null>(
    null,
  )
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const { data: rulesData, isLoading: rulesLoading } = useQuery({
    queryKey: qk.rules.list(),
    queryFn: async () => {
      try {
        return (await client.rules.list()).data.items
      } catch {
        return []
      }
    },
  })
  const rules = rulesData ?? []

  const triggerPreview = useCallback((rule: Rule) => {
    if (previewTimer.current) clearTimeout(previewTimer.current)
    previewTimer.current = setTimeout(async () => {
      setPreviewLoading(true)
      try {
        const res = await client.rules.preview(rule)
        setPreviewScript(res.data.bashScript)
      } catch {
        setPreviewScript(
          '# Preview unavailable — BE not yet landed\n# Rule: ' +
            JSON.stringify(rule.condition, null, 2),
        )
      } finally {
        setPreviewLoading(false)
      }
    }, 500)
  }, [])

  useEffect(() => {
    if (editRule) triggerPreview(editRule)
    return () => {
      if (previewTimer.current) clearTimeout(previewTimer.current)
    }
  }, [editRule, triggerPreview])

  const saveMutation = useMutation({
    mutationFn: async (rule: Rule) => {
      await client.rules.save(rule.id, rule)
    },
    onSuccess: () => {
      setSaveBanner({ kind: 'success', msg: 'Rule saved.' })
      void qc.invalidateQueries({ queryKey: qk.rules.list() })
      setTimeout(() => setSaveBanner(null), 3000)
    },
    onError: (err) => {
      setSaveBanner({ kind: 'error', msg: err instanceof Error ? err.message : 'Save failed.' })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await client.rules.delete(id)
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.rules.list() }),
  })

  const handleEvaluate = useCallback(async () => {
    setTestPayloadError(null)
    setTestResult(null)
    if (!editRule) return
    let payload: unknown
    try {
      payload = JSON.parse(testPayload) as unknown
    } catch {
      setTestPayloadError('Invalid JSON payload')
      return
    }
    try {
      setTestResult((await client.rules.test(editRule, payload)).data)
    } catch {
      setTestResult({
        matched: false,
        action: 'allow',
        reason: 'Test unavailable — BE not yet landed',
      })
    }
  }, [editRule, testPayload])

  const isEmptyCondition = useMemo(() => {
    if (!editRule) return false
    const c = editRule.condition
    if ((c.kind === 'eq' || c.kind === 'ne' || c.kind === 'contains') && !c.value) return true
    if (c.kind === 'regex' && !c.pattern) return true
    if (c.kind === 'in' && (!c.values || c.values.length === 0)) return true
    return false
  }, [editRule])

  return (
    <div data-testid="rule-builder" style={{ marginTop: '20px' }}>
      {/* Section header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '12px',
        }}
      >
        <h2 style={{ fontSize: '14px', fontWeight: 600, margin: 0, color: 'var(--ink-0)' }}>
          Rules
          <span
            style={{
              fontSize: '10.5px',
              color: 'var(--ink-3)',
              fontWeight: 400,
              fontFamily: 'var(--font-mono)',
              marginLeft: '8px',
            }}
          >
            {rules.length}
          </span>
        </h2>
        <button
          data-testid="new-rule-btn"
          onClick={() => {
            setEditRule(newRule())
            setSaveBanner(null)
            setTestResult(null)
          }}
          style={{
            padding: '4px 12px',
            fontSize: '11.5px',
            fontWeight: 500,
            background: 'var(--accent)',
            color: '#1a0d07',
            border: '1px solid var(--accent-deep)',
            borderRadius: 'var(--r-2)',
            cursor: 'pointer',
          }}
        >
          + New Rule
        </button>
      </div>

      {/* Rules list */}
      <div
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-3)',
          overflow: 'hidden',
          marginBottom: editRule ? '14px' : 0,
        }}
      >
        {rulesLoading ? (
          <div style={{ padding: '16px', color: 'var(--ink-3)', fontSize: '12px' }}>
            Loading rules…
          </div>
        ) : rules.length === 0 ? (
          <div
            data-testid="rules-empty"
            style={{
              padding: '20px',
              textAlign: 'center',
              color: 'var(--ink-3)',
              fontSize: '12px',
            }}
          >
            No rules yet — click "+ New Rule" to create one.
          </div>
        ) : (
          rules.map((rule, i) => (
            <div
              key={rule.id}
              data-testid={`rule-row-${rule.id}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '10px 14px',
                borderTop: i > 0 ? '1px solid var(--border-soft)' : 'none',
                background: editRule?.id === rule.id ? 'var(--bg-3)' : 'transparent',
              }}
            >
              <span
                style={{
                  padding: '1px 8px',
                  borderRadius: '999px',
                  fontSize: '10.5px',
                  fontFamily: 'var(--font-mono)',
                  background: actionBg(rule.action),
                  color: actionColor(rule.action),
                  fontWeight: 600,
                  minWidth: '44px',
                  textAlign: 'center',
                }}
              >
                {rule.action}
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '11px',
                  color: 'var(--ink-2)',
                  flex: 1,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {conditionSummary(rule.condition)}
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '10.5px',
                  color: 'var(--ink-3)',
                }}
              >
                {rule.id}
              </span>
              <button
                onClick={() => {
                  setEditRule({ ...rule })
                  setSaveBanner(null)
                  setTestResult(null)
                }}
                style={{
                  padding: '3px 8px',
                  fontSize: '11px',
                  background: 'var(--bg-3)',
                  color: 'var(--ink-2)',
                  border: '1px solid var(--border-strong)',
                  borderRadius: 'var(--r-2)',
                  cursor: 'pointer',
                }}
              >
                Edit
              </button>
              <button
                onClick={() => {
                  if (confirm(`Delete rule ${rule.id}?`)) deleteMutation.mutate(rule.id)
                }}
                style={{
                  padding: '3px 8px',
                  fontSize: '11px',
                  background: 'transparent',
                  color: 'var(--err)',
                  border: '1px solid transparent',
                  borderRadius: 'var(--r-2)',
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>
          ))
        )}
      </div>

      {/* Edit form */}
      {editRule && (
        <RuleBuilderForm
          editRule={editRule}
          saveBanner={saveBanner}
          previewScript={previewScript}
          previewLoading={previewLoading}
          testPayload={testPayload}
          testPayloadError={testPayloadError}
          testResult={testResult}
          isSaving={saveMutation.isPending}
          isEmptyCondition={isEmptyCondition}
          onClose={() => setEditRule(null)}
          onConditionChange={(c: RuleCondition) =>
            setEditRule((prev) => (prev ? { ...prev, condition: c } : null))
          }
          onIdChange={(id) => setEditRule((prev) => (prev ? { ...prev, id } : null))}
          onActionChange={(a: RuleAction) =>
            setEditRule((prev) => (prev ? { ...prev, action: a } : null))
          }
          onReasonChange={(r) =>
            setEditRule((prev) =>
              prev
                ? r
                  ? { ...prev, reason: r }
                  : { id: prev.id, condition: prev.condition, action: prev.action }
                : null,
            )
          }
          onSave={() => editRule && saveMutation.mutate(editRule)}
          onTestPayloadChange={(v) => {
            setTestPayload(v)
            setTestPayloadError(null)
            setTestResult(null)
          }}
          onEvaluate={() => void handleEvaluate()}
        />
      )}
    </div>
  )
}
