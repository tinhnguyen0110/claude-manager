/**
 * Sprint 25B T25B-2 — Bash generator tests.
 *
 * Tests execute generated scripts via `bash` with payloads on stdin.
 * Requires: bash + jq installed on the test system.
 *
 * Verifies:
 *   - 5 spec rules round-trip (same results as evaluateRule)
 *   - Shell-escape safety: values with ', ", $, backslash don't break scripts
 *   - Performance: 100 generations <500ms
 */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateBashScript } from '../../src/rules/bash-generator.js'
import type { Rule } from '../../src/rules/evaluator.js'

// ─── Spec rules (same as Sprint 25 evaluator tests) ───────────────────────────

const blockRmRf: Rule = {
  id: 'block-rm-rf',
  condition: {
    kind: 'and',
    clauses: [
      { kind: 'eq', field: 'tool_name', value: 'Bash' },
      { kind: 'regex', field: 'input.command', pattern: 'rm\\s+-rf' },
    ],
  },
  action: 'block',
  reason: 'rm -rf is dangerous',
}

const warnNetworkRead: Rule = {
  id: 'warn-network-read',
  condition: {
    kind: 'and',
    clauses: [
      { kind: 'eq', field: 'tool_name', value: 'Bash' },
      { kind: 'regex', field: 'input.command', pattern: 'curl|wget|nc ' },
    ],
  },
  action: 'warn',
  reason: 'network access detected',
}

const allowReadOnly: Rule = {
  id: 'allow-read-only',
  condition: { kind: 'in', field: 'tool_name', values: ['Read', 'Glob', 'Grep'] },
  action: 'allow',
}

const blockSecretFile: Rule = {
  id: 'block-secret-file',
  condition: {
    kind: 'or',
    clauses: [
      { kind: 'contains', field: 'input.file_path', value: '.env' },
      { kind: 'contains', field: 'input.file_path', value: 'id_rsa' },
    ],
  },
  action: 'block',
  reason: 'access to secret file blocked',
}

const nestedLogic: Rule = {
  id: 'nested-logic',
  condition: {
    kind: 'and',
    clauses: [
      { kind: 'eq', field: 'tool_name', value: 'Bash' },
      {
        kind: 'not',
        clause: {
          kind: 'or',
          clauses: [
            { kind: 'eq', field: 'input.command', value: 'echo hello' },
            { kind: 'eq', field: 'input.command', value: 'ls' },
          ],
        },
      },
    ],
  },
  action: 'warn',
  reason: 'bash command not in allowlist',
}

// ─── Test helpers ─────────────────────────────────────────────────────────────

let tmp: string

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'ccm-bash-'))
})

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true })
})

/** Check if bash and jq are available on this system */
function hasBashAndJq(): boolean {
  const b = spawnSync('bash', ['--version'], { encoding: 'utf-8' })
  const j = spawnSync('jq', ['--version'], { encoding: 'utf-8' })
  return b.status === 0 && j.status === 0
}

const HAS_BASH_JQ = hasBashAndJq()
const SKIP_MSG = !HAS_BASH_JQ ? '(bash or jq not available — skipping execution tests)' : null

/**
 * Execute a generated bash script with a JSON payload as stdin.
 * Returns {exitCode, stderr}. Uses spawnSync so stderr is always captured.
 */
function execScript(
  rule: Rule,
  payload: Record<string, unknown>,
): { exitCode: number; stderr: string } {
  const script = generateBashScript(rule)
  const scriptPath = join(tmp, `${rule.id}.sh`)
  writeFileSync(scriptPath, script, 'utf-8')
  chmodSync(scriptPath, 0o755)

  const input = JSON.stringify(payload)
  const result = spawnSync('bash', [scriptPath], {
    input,
    encoding: 'utf-8',
  })
  return {
    exitCode: result.status ?? 1,
    stderr: result.stderr ?? '',
  }
}

// ─── Script generation (pure, no bash needed) ────────────────────────────────

describe('generateBashScript — structure', () => {
  it('generates a bash script with shebang', () => {
    const script = generateBashScript(blockRmRf)
    expect(script).toContain('#!/bin/bash')
  })

  it('includes rule id in script header comment', () => {
    const script = generateBashScript(blockRmRf)
    expect(script).toContain('block-rm-rf')
  })

  it('includes action in header', () => {
    expect(generateBashScript(blockRmRf)).toContain('Action: block')
    expect(generateBashScript(warnNetworkRead)).toContain('Action: warn')
    expect(generateBashScript(allowReadOnly)).toContain('Action: allow')
  })

  it('contains PAYLOAD=$(cat) for stdin reading', () => {
    expect(generateBashScript(blockRmRf)).toContain('PAYLOAD=$(cat)')
  })

  it('block script exits with 2 keyword', () => {
    expect(generateBashScript(blockRmRf)).toContain('exit 2')
  })
})

// ─── Shell escape safety (pure check — no execution needed) ──────────────────

describe('generateBashScript — shell escape safety', () => {
  it("value with single quote doesn't break script syntax", () => {
    const rule: Rule = {
      id: 'single-quote-test',
      condition: { kind: 'eq', field: 'tool_name', value: "O'Brien" },
      action: 'block',
    }
    const script = generateBashScript(rule)
    // Should contain properly escaped single-quote
    expect(script).toContain("'O'\\''Brien'")
    // Should NOT contain unescaped single quote inside single-quoted string
    expect(script).not.toContain("= 'O'Brien'")
  })

  it('value with $ does not allow variable expansion in bash (single-quoted)', () => {
    const rule: Rule = {
      id: 'dollar-test',
      condition: { kind: 'contains', field: 'input.command', value: '$HOME' },
      action: 'block',
    }
    const script = generateBashScript(rule)
    // $HOME should be inside single-quotes, not expandable
    expect(script).toContain("'$HOME'")
  })

  it('shell injection attempt in value is single-quoted (not executable)', () => {
    const rule: Rule = {
      id: 'injection-test',
      condition: { kind: 'eq', field: 'tool_name', value: "'; rm -rf / #" },
      action: 'block',
    }
    const script = generateBashScript(rule)
    // The injection string MAY appear in the script as a literal (that's correct — it's the VALUE).
    // What matters is it's single-quoted: ' escapes keep it as a comparison string, not a command.
    // The single-quote escape '\'' should appear (standard bash trick).
    expect(script).toContain("'\\''")
    // Verify the value isn't unquoted — if $ was NOT in single-quotes it would have "$" prefix risk
    // The key safety: the value is wrapped in singleQuote() at generation time.
    if (HAS_BASH_JQ) {
      // Syntax check: bash -n should return 0 for valid script
      const check = spawnSync('bash', ['-n'], { input: script, encoding: 'utf-8' })
      expect(check.status).toBe(0)
    }
  })

  it('regex pattern with backslash is single-quoted', () => {
    const rule: Rule = {
      id: 'backslash-regex',
      condition: { kind: 'regex', field: 'input.file_path', pattern: '\\.env$' },
      action: 'block',
    }
    const script = generateBashScript(rule)
    // Pattern should be single-quoted
    expect(script).toContain("'\\.env$'")
  })
})

// ─── Execution tests (require bash + jq) ─────────────────────────────────────

describe('bash execution — blockRmRf', () => {
  it('rm -rf command → exit 2 (block)', () => {
    if (SKIP_MSG) {
      console.log(SKIP_MSG)
      return
    }
    const r = execScript(blockRmRf, { tool_name: 'Bash', input: { command: 'rm -rf /tmp/foo' } })
    expect(r.exitCode).toBe(2)
    expect(r.stderr).toContain('block')
  })

  it('non-Bash tool → exit 0 (no match)', () => {
    if (SKIP_MSG) {
      console.log(SKIP_MSG)
      return
    }
    const r = execScript(blockRmRf, { tool_name: 'Read' })
    expect(r.exitCode).toBe(0)
  })

  it('Bash + safe command → exit 0 (no match)', () => {
    if (SKIP_MSG) {
      console.log(SKIP_MSG)
      return
    }
    const r = execScript(blockRmRf, { tool_name: 'Bash', input: { command: 'ls -la' } })
    expect(r.exitCode).toBe(0)
  })
})

describe('bash execution — warnNetworkRead', () => {
  it('curl command → exit 0 + warn in stderr', () => {
    if (SKIP_MSG) {
      console.log(SKIP_MSG)
      return
    }
    const r = execScript(warnNetworkRead, {
      tool_name: 'Bash',
      input: { command: 'curl https://example.com' },
    })
    expect(r.exitCode).toBe(0)
    expect(r.stderr).toContain('WARN')
  })
})

describe('bash execution — allowReadOnly', () => {
  it('Read tool → exit 0 (allow match)', () => {
    if (SKIP_MSG) {
      console.log(SKIP_MSG)
      return
    }
    const r = execScript(allowReadOnly, { tool_name: 'Read' })
    expect(r.exitCode).toBe(0)
  })

  it('Edit tool → exit 0 (no match → allow default)', () => {
    if (SKIP_MSG) {
      console.log(SKIP_MSG)
      return
    }
    const r = execScript(allowReadOnly, { tool_name: 'Edit' })
    expect(r.exitCode).toBe(0)
  })
})

describe('bash execution — blockSecretFile', () => {
  it('.env file → exit 2 (block)', () => {
    if (SKIP_MSG) {
      console.log(SKIP_MSG)
      return
    }
    const r = execScript(blockSecretFile, { input: { file_path: '/home/user/.env' } })
    expect(r.exitCode).toBe(2)
  })

  it('normal file → exit 0', () => {
    if (SKIP_MSG) {
      console.log(SKIP_MSG)
      return
    }
    const r = execScript(blockSecretFile, { input: { file_path: '/home/user/main.ts' } })
    expect(r.exitCode).toBe(0)
  })
})

describe('bash execution — nestedLogic (AND + NOT + OR)', () => {
  it('Bash + non-allowlisted → exit 0 + warn', () => {
    if (SKIP_MSG) {
      console.log(SKIP_MSG)
      return
    }
    const r = execScript(nestedLogic, { tool_name: 'Bash', input: { command: 'curl example.com' } })
    expect(r.exitCode).toBe(0)
    expect(r.stderr).toContain('WARN')
  })

  it('Bash + allowlisted (ls) → exit 0 (no match)', () => {
    if (SKIP_MSG) {
      console.log(SKIP_MSG)
      return
    }
    const r = execScript(nestedLogic, { tool_name: 'Bash', input: { command: 'ls' } })
    expect(r.exitCode).toBe(0)
    // no stderr for warn (didn't match)
  })
})

// ─── Performance ──────────────────────────────────────────────────────────────

describe('generateBashScript — performance', () => {
  it('100 generations <500ms', () => {
    const t0 = performance.now()
    for (let i = 0; i < 100; i++) {
      generateBashScript(blockRmRf)
      generateBashScript(nestedLogic)
    }
    const elapsed = performance.now() - t0
    console.log(`  [T25B perf] 200 generations: ${elapsed.toFixed(2)}ms`)
    expect(elapsed).toBeLessThan(500)
  })
})
