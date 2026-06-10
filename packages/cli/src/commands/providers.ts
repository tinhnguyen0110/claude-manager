/**
 * `ccm provider` subcommand group — Sprint 13B T13B-5.
 *
 * Subcommands:
 *   ccm provider list [--scope global|project]
 *   ccm provider use <name>   — activate by name, writes settings.json env
 *   ccm provider add          — interactive add wizard
 *   ccm provider remove <name> [--force]
 *
 * All commands are thin HTTP clients over /api/providers/* endpoints.
 * auth_value is entered via password-mode prompt (no echo, never logged).
 */

import { get, post, delete_ } from '../lib/server-client.js'
import type { PathOverrides } from '../lib/paths.js'

const DEFAULT_ORIGIN = process.env['CCM_SERVER_URL'] ?? 'http://127.0.0.1:3456'
const DEFAULT_TIMEOUT = 5000

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ProviderListOpts extends PathOverrides {
  scope?: 'global' | 'project'
  origin?: string
}

export interface ProviderUseOpts extends PathOverrides {
  origin?: string
}

export interface ProviderAddOpts extends PathOverrides {
  origin?: string
  yes?: boolean
}

export interface ProviderRemoveOpts extends PathOverrides {
  force?: boolean
  origin?: string
}

interface ProviderRow {
  id: string
  name: string
  providerType: string
  authType: string
  authValue?: string
  isActive: boolean
  scope: string
  baseUrl?: string
  modelMappings?: { sonnet: string; opus: string; haiku: string }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function notInitialized(): never {
  process.stderr.write('ccm: auth token missing — run `ccm init` first.\n')
  process.exit(1)
}

function unreachable(cause: string): never {
  process.stderr.write(`ccm provider: cannot reach server — is ccm serve running? (${cause})\n`)
  process.exit(1)
}

function serverError(status: number, body: unknown): never {
  process.stderr.write(`ccm provider: server returned ${status}: ${JSON.stringify(body)}\n`)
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

/**
 * Read a line from stdin without echoing (password-mode).
 * Returns the trimmed line.
 */
async function promptSecret(prompt: string): Promise<string> {
  process.stdout.write(prompt)
  // Use a raw stdin read without echo — simplest cross-platform approach:
  // Set stdin to raw mode, read bytes until \n, restore
  let value = ''
  if (process.stdin.isTTY) {
    process.stdin.setRawMode(true)
    process.stdin.resume()
    process.stdin.setEncoding('utf-8')
    await new Promise<void>((resolve) => {
      process.stdin.once('data', (chunk: string) => {
        value = chunk.replace(/[\r\n]/g, '')
        process.stdin.setRawMode(false)
        process.stdin.pause()
        process.stdout.write('\n') // newline after hidden input
        resolve()
      })
    })
    return value
  }
  // Non-TTY (pipes/tests): read from stdin normally (chunks must be in outer scope)
  const nonTtyChunks: Buffer[] = []
  await new Promise<void>((resolve) => {
    process.stdin.once('data', (d: Buffer) => {
      nonTtyChunks.push(d)
      resolve()
    })
    setTimeout(() => resolve(), 100)
  })
  return Buffer.concat(nonTtyChunks)
    .toString('utf-8')
    .replace(/[\r\n]/g, '')
    .trim()
}

async function promptLine(prompt: string, defaultVal = ''): Promise<string> {
  process.stdout.write(prompt)
  return new Promise<string>((res) => {
    const chunks: Buffer[] = []
    process.stdin.once('data', (d: Buffer) => {
      chunks.push(d)
      res(Buffer.concat(chunks).toString().trim() || defaultVal)
    })
    setTimeout(() => res(defaultVal), 30_000)
  })
}

// ─── ccm provider list ────────────────────────────────────────────────────────

export async function runProviderList(opts: ProviderListOpts = {}): Promise<void> {
  const clientOpts = buildClientOpts(opts)
  const query = opts.scope ? `?scope=${opts.scope}` : ''
  const res = await get(`/api/providers${query}`, clientOpts)
  if (res.kind === 'unauthenticated') notInitialized()
  if (res.kind === 'unreachable') unreachable(res.cause)
  if (res.kind === 'error') serverError(res.status, res.body)

  const providers = (res.body as { data: ProviderRow[] }).data
  if (providers.length === 0) {
    process.stdout.write('No provider profiles configured. Use `ccm provider add` to create one.\n')
    return
  }

  process.stdout.write('\nProvider profiles:\n')
  for (const p of providers) {
    const active = p.isActive ? ' [ACTIVE]' : ''
    // Sprint 50D: show last 4 chars of plain auth_value (no encryption); empty = legacy lost row.
    const tail =
      p.authValue && p.authValue.length > 4 ? `***${p.authValue.slice(-4)}` : (p.authValue ?? '')
    const mask = tail ? ` (${tail})` : ''
    process.stdout.write(
      `  ${p.isActive ? '●' : '○'} ${p.name}${active}  type=${p.providerType}  scope=${p.scope}  auth=${p.authType}${mask}  id=${p.id}\n`,
    )
  }
  process.stdout.write('\n')
}

// ─── ccm provider use ─────────────────────────────────────────────────────────

export async function runProviderUse(nameOrId: string, opts: ProviderUseOpts = {}): Promise<void> {
  const clientOpts = buildClientOpts(opts)

  // Find provider by name or id
  const listRes = await get('/api/providers', clientOpts)
  if (listRes.kind === 'unauthenticated') notInitialized()
  if (listRes.kind === 'unreachable') unreachable(listRes.cause)
  if (listRes.kind === 'error') serverError(listRes.status, listRes.body)

  const providers = (listRes.body as { data: ProviderRow[] }).data
  const target = providers.find((p) => p.name === nameOrId || p.id === nameOrId)
  if (!target) {
    process.stderr.write(`ccm provider use: no profile found matching '${nameOrId}'\n`)
    process.exit(1)
  }

  const activateRes = await post(`/api/providers/${target.id}/activate`, {}, clientOpts)
  if (activateRes.kind === 'unauthenticated') notInitialized()
  if (activateRes.kind === 'unreachable') unreachable(activateRes.cause)
  if (activateRes.kind === 'error') serverError(activateRes.status, activateRes.body)

  const data = (
    activateRes.body as {
      data: { profile: { name: string }; settingsPath: string | null; warning: string }
    }
  ).data
  process.stdout.write(`activated '${data.profile.name}'\n`)
  if (data.settingsPath) {
    process.stdout.write(`  settings.json updated: ${data.settingsPath}\n`)
  }
  process.stdout.write(`  ⚠️  ${data.warning}\n`)
}

// ─── ccm provider add ─────────────────────────────────────────────────────────

export async function runProviderAdd(opts: ProviderAddOpts = {}): Promise<void> {
  const clientOpts = buildClientOpts(opts)

  process.stdout.write('\nAdd provider profile (interactive)\n')
  process.stdout.write('──────────────────────────────────\n')

  const name = await promptLine('Name (e.g. "MiniMax Production"): ')
  if (!name) {
    process.stderr.write('Name required.\n')
    process.exit(1)
  }

  const providerTypeRaw = await promptLine(
    'Provider type [anthropic/bedrock/vertex/custom]: ',
    'anthropic',
  )
  const validTypes = ['anthropic', 'bedrock', 'vertex', 'foundry', 'custom']
  const providerType = validTypes.includes(providerTypeRaw) ? providerTypeRaw : 'anthropic'

  const authTypeRaw = await promptLine('Auth type [api_key/bearer/aws/gcp/none]: ', 'api_key')
  const validAuthTypes = ['api_key', 'bearer', 'aws', 'gcp', 'none']
  const authType = validAuthTypes.includes(authTypeRaw) ? authTypeRaw : 'api_key'

  const baseUrl = await promptLine('Base URL (leave blank for default): ', '')

  // Password-mode prompt for auth value — never echoed
  const authValue = await promptSecret(`Auth value (will not echo): `)
  if (!authValue.trim()) {
    process.stderr.write('Auth value required.\n')
    process.exit(1)
  }

  const sonnet = await promptLine('Sonnet model alias: ', 'claude-sonnet-4-6')
  const opus = await promptLine('Opus model alias: ', 'claude-opus-4-7')
  const haiku = await promptLine('Haiku model alias: ', 'claude-haiku-4-5')

  const scopeRaw = await promptLine('Scope [global/project]: ', 'global')
  const scope = scopeRaw === 'project' ? 'project' : 'global'

  const activateRaw = await promptLine('Activate immediately? [y/N]: ', 'n')
  const activateNow = activateRaw.toLowerCase() === 'y'

  const body: Record<string, unknown> = {
    name,
    providerType,
    authType,
    modelMappings: { sonnet, opus, haiku },
    scope,
  }
  if (baseUrl) body['baseUrl'] = baseUrl
  if (authValue) body['authValue'] = authValue

  const res = await post('/api/providers', body, clientOpts)
  if (res.kind === 'unauthenticated') notInitialized()
  if (res.kind === 'unreachable') unreachable(res.cause)
  if (res.kind === 'error') serverError(res.status, res.body)

  const created = (res.body as { data: ProviderRow }).data
  process.stdout.write(`\ncreated provider profile '${created.name}' (id: ${created.id})\n`)

  if (activateNow) {
    await runProviderUse(created.id, opts)
  }
}

// ─── ccm provider remove ─────────────────────────────────────────────────────

export async function runProviderRemove(
  nameOrId: string,
  opts: ProviderRemoveOpts = {},
): Promise<void> {
  const clientOpts = buildClientOpts(opts)

  const listRes = await get('/api/providers', clientOpts)
  if (listRes.kind === 'unauthenticated') notInitialized()
  if (listRes.kind === 'unreachable') unreachable(listRes.cause)
  if (listRes.kind === 'error') serverError(listRes.status, listRes.body)

  const providers = (listRes.body as { data: ProviderRow[] }).data
  const target = providers.find((p) => p.name === nameOrId || p.id === nameOrId)
  if (!target) {
    process.stderr.write(`ccm provider remove: no profile found matching '${nameOrId}'\n`)
    process.exit(1)
  }

  if (!opts.force) {
    const confirm = await promptLine(`Remove provider profile '${target.name}'? [y/N]: `, 'n')
    if (confirm.toLowerCase() !== 'y') {
      process.stdout.write('cancelled\n')
      return
    }
  }

  const res = await delete_(`/api/providers/${target.id}`, clientOpts)
  if (res.kind === 'unauthenticated') notInitialized()
  if (res.kind === 'unreachable') unreachable(res.cause)
  if (res.kind === 'error') serverError(res.status, res.body)
  process.stdout.write(`removed provider profile '${target.name}'\n`)
}
