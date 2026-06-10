/**
 * Sprint 25B T25B-1 — Bash script generator for Rule Engine.
 *
 * Pure function: Rule → self-contained bash script string.
 *
 * SECURITY: Shell injection is the primary concern.
 *   - ALL user-supplied values (match values, regex patterns, reasons)
 *     flow through singleQuote() before embedding in generated bash.
 *   - singleQuote("O'Brien") → 'O'\''Brien' (standard bash single-quote escape)
 *   - This makes shell injection via values impossible:
 *     "'; rm -rf / #" → becomes the literal string, never executed.
 *   - jq field paths use dot-notation; field names come from rule schema
 *     (assumed safe — no sanitization layer for field names needed for MVP).
 *
 * Script structure:
 *   #!/bin/bash — each generated script is self-contained
 *   PAYLOAD=$(cat) — reads JSON from stdin
 *   eval_cond_N() functions — one per sub-condition node (recursive)
 *   if eval_cond_0 → action output → exit code
 *   block: exit 2, warn/allow: exit 0
 */

import type { Rule, Condition } from './evaluator.js'

// ─── Shell escaping ───────────────────────────────────────────────────────────

/**
 * Wrap a string in bash single-quotes with proper escaping.
 * Single-quote inside single-quoted string: end quote, escaped quote, open quote.
 * e.g. "O'Brien" → 'O'\''Brien'
 * This is the only safe way to embed arbitrary strings in bash.
 */
function singleQuote(value: string): string {
  return "'" + value.replace(/'/g, "'\\''") + "'"
}

/**
 * Convert a dot-notation field path to a jq accessor.
 * 'input.command' → '.input.command'
 * Note: this assumes field names are safe jq identifiers (alphanumeric + _ + -).
 * Complex names (spaces, special chars) are not supported in this MVP.
 */
function toJqPath(field: string): string {
  return '.' + field
}

// ─── Condition compilation ────────────────────────────────────────────────────

interface CodegenState {
  functions: string[]
  counter: number
}

/**
 * Recursively generate bash functions for each condition node.
 * Returns the name of the function that evaluates this condition.
 */
function genCondition(cond: Condition, state: CodegenState): string {
  const fnName = `eval_cond_${state.counter++}`
  const jqExtract = (field: string) =>
    `printf '%s' "$PAYLOAD" | jq -r ${singleQuote(toJqPath(field) + ' // empty')}`

  let body: string

  switch (cond.kind) {
    case 'eq': {
      body = [
        `  local f`,
        `  f=$(${jqExtract(cond.field)})`,
        `  [ "$f" = ${singleQuote(cond.value)} ]`,
      ].join('\n')
      break
    }
    case 'ne': {
      body = [
        `  local f`,
        `  f=$(${jqExtract(cond.field)})`,
        `  [ "$f" != ${singleQuote(cond.value)} ]`,
      ].join('\n')
      break
    }
    case 'regex': {
      body = [
        `  local f`,
        `  f=$(${jqExtract(cond.field)})`,
        `  printf '%s' "$f" | grep -qE ${singleQuote(cond.pattern)}`,
      ].join('\n')
      break
    }
    case 'in': {
      if (cond.values.length === 0) {
        // Empty in-list → always false
        body = `  return 1`
      } else {
        // Generate: [ "$f" = 'v1' ] || [ "$f" = 'v2' ] || ...
        // Using multiple [ ] tests (safer than case for arbitrary values with | chars)
        const tests = cond.values.map((v) => `[ "$f" = ${singleQuote(v)} ]`).join(' || ')
        body = [`  local f`, `  f=$(${jqExtract(cond.field)})`, `  ${tests}`].join('\n')
      }
      break
    }
    case 'contains': {
      body = [
        `  local f`,
        `  f=$(${jqExtract(cond.field)})`,
        `  case "$f" in`,
        `    *${singleQuote(cond.value)}*) return 0 ;;`,
        `    *) return 1 ;;`,
        `  esac`,
      ].join('\n')
      break
    }
    case 'and': {
      if (cond.clauses.length === 0) {
        // Empty AND → false (matches Sprint 25 evaluator semantics)
        body = `  return 1`
      } else {
        const childFns = cond.clauses.map((c) => genCondition(c, state))
        // All must succeed: fn1 && fn2 && ...
        body = `  ${childFns.join(' && ')}`
      }
      break
    }
    case 'or': {
      if (cond.clauses.length === 0) {
        // Empty OR → false
        body = `  return 1`
      } else {
        const childFns = cond.clauses.map((c) => genCondition(c, state))
        // Any must succeed: fn1 || fn2 || ...
        body = `  ${childFns.join(' || ')}`
      }
      break
    }
    case 'not': {
      const childFn = genCondition(cond.clause, state)
      body = `  ! ${childFn}`
      break
    }
    default: {
      // Unknown condition kind → always false
      body = `  return 1`
      break
    }
  }

  state.functions.push(`${fnName}() {\n${body}\n}`)
  return fnName
}

// ─── Action output ────────────────────────────────────────────────────────────

function genAction(rule: Rule): string {
  const reason = rule.reason ?? ''
  switch (rule.action) {
    case 'block':
      return [
        `  printf '%s\\n' ${singleQuote(`{"decision":"block","reason":"${reason.replace(/"/g, '\\"')}"}`)} >&2`,
        `  exit 2`,
      ].join('\n')
    case 'warn':
      return [`  printf '%s\\n' ${singleQuote(`WARN: ${reason}`)} >&2`, `  exit 0`].join('\n')
    case 'allow':
    default:
      return `  exit 0`
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Generate a self-contained bash script for a rule.
 *
 * The script:
 *   - Reads a JSON payload from stdin
 *   - Evaluates the rule's condition
 *   - Exits 2 (block), 0 (warn/allow)
 *   - Writes block/warn reason to stderr
 *
 * Shell injection safety: all user values are single-quoted via singleQuote().
 *
 * @param rule - The rule to generate. Should be validated via RuleZ before calling.
 * @returns A bash script string. Does NOT write to disk — caller handles that.
 */
export function generateBashScript(rule: Rule): string {
  const state: CodegenState = { functions: [], counter: 0 }
  const rootFn = genCondition(rule.condition, state)

  const header = [
    `#!/bin/bash`,
    `# Generated by CCM rule engine for rule: ${rule.id}`,
    `# Action: ${rule.action}`,
    `# SECURITY: all values are single-quoted to prevent shell injection`,
    ``,
    `# Note: set -e is intentionally omitted — grep/test return non-zero on no-match`,
    `# and set -e would incorrectly terminate the script on a legitimate non-match.`,
    ``,
    `PAYLOAD=$(cat)`,
    ``,
  ].join('\n')

  const functionDefs = state.functions.join('\n\n')

  const mainBlock = [
    ``,
    `if ${rootFn}; then`,
    genAction(rule),
    `fi`,
    `exit 0`,
    ``, // trailing newline
  ].join('\n')

  return header + functionDefs + mainBlock
}
