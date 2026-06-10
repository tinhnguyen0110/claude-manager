/**
 * ScriptEditor — Step 5: Monaco script editor + validate button (Sprint 56B T56B-2 extraction).
 * Monaco is lazy-loaded (must be module-scope per React.lazy rules).
 */
import { lazy, Suspense } from 'react'
import { ValidateButton } from './ValidateButton'
import type { ExecType, HookEvent } from './buildHookConfig'

// Module-scope lazy import — do NOT move inside a function
const MonacoEditor = lazy(() =>
  import('@monaco-editor/react').then((m) => ({ default: m.default })),
)

export interface ScriptEditorProps {
  script: string
  execType: ExecType
  event: HookEvent
  matcher: string
  onChange: (v: string) => void
}

// Both 'command' and 'script' use the shell script editor
const USES_SHELL_EDITOR: Readonly<Set<ExecType>> = new Set<ExecType>(['command', 'script'])

export function ScriptEditor({ script, execType, event, matcher, onChange }: ScriptEditorProps) {
  if (!USES_SHELL_EDITOR.has(execType)) {
    return (
      <section data-testid="step-script">
        <div data-testid="step-script-noeditor">
          <h2 style={{ margin: '0 0 8px', fontSize: '14px', fontWeight: 600 }}>Script</h2>
          <p style={{ fontSize: '12px', color: 'var(--ink-2)' }}>
            Execution type <code style={{ fontFamily: 'var(--font-mono)' }}>{execType}</code> does
            not use a shell script. The hook will be registered in settings.json. Continue to
            Preview.
          </p>
        </div>
      </section>
    )
  }

  return (
    <section data-testid="step-script">
      <div style={{ marginBottom: '10px' }}>
        <h2 style={{ margin: '0 0 4px', fontSize: '14px', fontWeight: 600 }}>Script editor</h2>
        <p style={{ margin: 0, fontSize: '12px', color: 'var(--ink-2)' }}>
          Written to{' '}
          <code style={{ fontFamily: 'var(--font-mono)', fontSize: '11px' }}>
            ~/.ccm/hooks/{event}.sh
          </code>{' '}
          on save.
        </p>
      </div>

      <Suspense
        fallback={
          <div
            data-testid="monaco-loading"
            style={{
              height: '400px',
              background: 'var(--bg-1)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--ink-3)',
              fontSize: '12px',
              fontFamily: 'var(--font-mono)',
            }}
          >
            Loading editor…
          </div>
        }
      >
        <div
          data-testid="monaco-editor-container"
          tabIndex={0}
          style={{
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            overflow: 'hidden',
          }}
        >
          <MonacoEditor
            height="400px"
            language="shell"
            value={script}
            onChange={(val) => onChange(val ?? '')}
            theme="vs-dark"
            options={{
              minimap: { enabled: false },
              fontSize: 13,
              lineNumbers: 'on',
              scrollBeyondLastLine: false,
              automaticLayout: true,
              tabSize: 2,
            }}
          />
        </div>
      </Suspense>

      <div style={{ marginTop: '10px' }}>
        <ValidateButton script={script} matcher={matcher} execType={execType} />
      </div>
    </section>
  )
}
