/**
 * `ccm hooks` subcommand group — Sprint 9 T9-5.
 *
 * Subcommands:
 *   ccm hooks list   [--scope global|project|all]
 *   ccm hooks remove <id|name> [--scope global|project] [--yes]
 *   ccm hooks enable  <id|name>
 *   ccm hooks disable <id|name>
 *   ccm hooks sync   [--direction db-to-file|file-to-db] [--scope global|project]
 *
 * All commands are thin HTTP clients over the /api/hooks/* endpoints.
 * Authentication via ~/.ccm/data/auth-token.
 *
 * "ccm not initialized" message when auth-token missing (unauthenticated).
 */

import { get, post, delete_ } from '../lib/server-client.js'
import type { PathOverrides } from '../lib/paths.js'

const DEFAULT_ORIGIN = process.env['CCM_SERVER_URL'] ?? 'http://127.0.0.1:3456'
const DEFAULT_TIMEOUT = 5000

// ─── Types ────────────────────────────────────────────────────────────────────

export interface HooksListOpts extends PathOverrides {
  scope?: 'global' | 'project' | 'all'
  origin?: string
}

export interface HooksRemoveOpts extends PathOverrides {
  scope?: 'global' | 'project'
  yes?: boolean
  origin?: string
}

export interface HooksToggleOpts extends PathOverrides {
  origin?: string
}

export interface HooksSyncOpts extends PathOverrides {
  direction?: 'db-to-file' | 'file-to-db'
  scope?: 'global' | 'project'
  origin?: string
}

// ─── helpers ──────────────────────────────────────────────────────────────────

function notInitialized(): never {
  process.stderr.write('ccm: auth token missing — run `ccm init` first to initialize CCM.\n')
  process.exit(1)
}

function unreachable(cause: string): never {
  process.stderr.write(
    `ccm hooks: cannot reach server at ${DEFAULT_ORIGIN} — is ccm serve running? (${cause})\n`,
  )
  process.exit(1)
}

function serverError(status: number, body: unknown): never {
  process.stderr.write(`ccm hooks: server returned ${status}: ${JSON.stringify(body)}\n`)
  process.exit(1)
}

function buildClientOpts(opts: PathOverrides & { origin?: string }) {
  return {
    origin: opts.origin ?? DEFAULT_ORIGIN,
    timeoutMs: DEFAULT_TIMEOUT,
    ...(opts.home !== undefined ? { home: opts.home } : {}),
    ...(opts.dataDir !== undefined ? { dataDir: opts.dataDir } : {}),
  }
}

// ─── hooks list ──────────────────────────────────────────────────────────────

export async function runHooksList(opts: HooksListOpts = {}): Promise<void> {
  const scopes: Array<'global' | 'project'> =
    opts.scope === 'all'
      ? ['global', 'project']
      : opts.scope === 'project'
        ? ['project']
        : ['global']

  const clientOpts = buildClientOpts(opts)

  for (const scope of scopes) {
    const res = await get(`/api/hooks?scope=${scope}`, clientOpts)
    if (res.kind === 'unauthenticated') notInitialized()
    if (res.kind === 'unreachable') unreachable(res.cause)
    if (res.kind === 'error') serverError(res.status, res.body)

    const data = (res.body as { data: { definitions: unknown[]; instances: unknown[] } }).data
    process.stdout.write(`\n[${scope}] ${data.instances.length} hook instance(s):\n`)
    for (const inst of data.instances) {
      const i = inst as { id: string; definitionId: string; enabled: boolean; scope: string }
      const def = data.definitions.find((d: unknown) => (d as { id: string }).id === i.definitionId)
      const name = def ? (def as { name: string }).name : i.definitionId
      process.stdout.write(`  ${i.enabled ? '✓' : '○'} ${i.id}  ${name}  (${i.scope})\n`)
    }
    if (data.instances.length === 0) {
      process.stdout.write(`  (no hooks)\n`)
    }
  }
}

// ─── hooks remove ────────────────────────────────────────────────────────────

export async function runHooksRemove(idOrName: string, opts: HooksRemoveOpts = {}): Promise<void> {
  const clientOpts = buildClientOpts(opts)
  const scope = opts.scope ?? 'global'

  // Find the instance id matching idOrName
  const listRes = await get(`/api/hooks?scope=${scope}`, clientOpts)
  if (listRes.kind === 'unauthenticated') notInitialized()
  if (listRes.kind === 'unreachable') unreachable(listRes.cause)
  if (listRes.kind === 'error') serverError(listRes.status, listRes.body)

  const data = (listRes.body as { data: { definitions: unknown[]; instances: unknown[] } }).data
  const inst = data.instances.find((i: unknown) => {
    const row = i as { id: string; definitionId: string }
    const def = data.definitions.find((d: unknown) => (d as { id: string }).id === row.definitionId)
    return row.id === idOrName || (def && (def as { name: string }).name === idOrName)
  }) as { id: string } | undefined

  if (!inst) {
    process.stderr.write(
      `ccm hooks remove: no hook found matching '${idOrName}' in scope '${scope}'\n`,
    )
    process.exit(1)
  }

  if (!opts.yes) {
    process.stdout.write(`Remove hook instance '${inst.id}'? [y/N] `)
    // In non-interactive mode (tests/CI), treat as confirmed if --yes
    const line = await new Promise<string>((res) => {
      const chunks: Buffer[] = []
      process.stdin.once('data', (d) => {
        chunks.push(d)
        res(Buffer.concat(chunks).toString().trim())
      })
      setTimeout(() => res(''), 100) // timeout → treated as 'n'
    })
    if (line.toLowerCase() !== 'y') {
      process.stdout.write('cancelled\n')
      return
    }
  }

  // Use delete_ helper (loads auth-token via loadAuthToken, never raw env var)
  const deleteRes = await delete_(`/api/hooks/${inst.id}?kind=instance`, clientOpts)
  if (deleteRes.kind === 'unauthenticated') notInitialized()
  if (deleteRes.kind === 'unreachable') unreachable(deleteRes.cause)
  if (deleteRes.kind === 'error') serverError(deleteRes.status, deleteRes.body)
  process.stdout.write(`removed hook instance '${inst.id}'\n`)
}

// ─── hooks toggle (enable/disable) ───────────────────────────────────────────

export async function runHooksToggle(
  idOrName: string,
  enabled: boolean,
  opts: HooksToggleOpts = {},
): Promise<void> {
  const clientOpts = buildClientOpts(opts)

  // Find instance across all scopes
  const listRes = await get('/api/hooks', clientOpts)
  if (listRes.kind === 'unauthenticated') notInitialized()
  if (listRes.kind === 'unreachable') unreachable(listRes.cause)
  if (listRes.kind === 'error') serverError(listRes.status, listRes.body)

  const data = (listRes.body as { data: { definitions: unknown[]; instances: unknown[] } }).data
  const inst = data.instances.find((i: unknown) => {
    const row = i as { id: string; definitionId: string }
    const def = data.definitions.find((d: unknown) => (d as { id: string }).id === row.definitionId)
    return row.id === idOrName || (def && (def as { name: string }).name === idOrName)
  }) as { id: string; enabled: boolean } | undefined

  if (!inst) {
    process.stderr.write(`ccm hooks toggle: no hook found matching '${idOrName}'\n`)
    process.exit(1)
  }

  const updateRes = await post(`/api/hooks/${inst.id}`, { kind: 'instance', enabled }, clientOpts)
  if (updateRes.kind === 'unauthenticated') notInitialized()
  if (updateRes.kind === 'unreachable') unreachable(updateRes.cause)
  if (updateRes.kind === 'error') serverError(updateRes.status, updateRes.body)

  process.stdout.write(`hook '${inst.id}' ${enabled ? 'enabled' : 'disabled'}\n`)
}

// ─── hooks sync ──────────────────────────────────────────────────────────────

export async function runHooksSync(opts: HooksSyncOpts = {}): Promise<void> {
  const clientOpts = buildClientOpts(opts)
  const direction = opts.direction ?? 'db-to-file'
  const scope = opts.scope ?? 'global'

  const res = await post('/api/hooks/sync', { direction, scope }, clientOpts)
  if (res.kind === 'unauthenticated') notInitialized()
  if (res.kind === 'unreachable') unreachable(res.cause)
  if (res.kind === 'error') serverError(res.status, res.body)

  const data = (
    res.body as {
      data: {
        direction: string
        scope: string
        updated: number
        deleted: number
        settingsJsonPath: string
      }
    }
  ).data
  process.stdout.write(
    [
      `hooks sync complete:`,
      `  direction:   ${data.direction}`,
      `  scope:       ${data.scope}`,
      `  updated:     ${data.updated}`,
      `  deleted:     ${data.deleted}`,
      `  settings:    ${data.settingsJsonPath}`,
      '',
    ].join('\n'),
  )
}
